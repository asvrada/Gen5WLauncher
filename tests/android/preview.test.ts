import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { unzipSync } from 'fflate'
import { createStudio } from '../../studio/backend/app.ts'
import { emulatorSerial, previewSession } from '../../scripts/android/preview-session.ts'
import type { AndroidPreview } from '../../studio/shared/android-preview.ts'
import { androidTelemetry } from '../../studio/frontend/preview/android.tsx'
import { sensors } from '../../studio/frontend/preview/telemetry.ts'
import type { Pack } from '../../studio/frontend/api.ts'

test('preview targets only an explicitly selected or sole online emulator', () => {
  const devices = 'List of devices attached\r\n123456\tdevice\r\nemulator-5554\toffline\r\n'
  assert.throws(() => emulatorSerial(devices), /Start an Android emulator/)
  const one = devices + 'emulator-5556\tdevice\r\n'
  assert.equal(emulatorSerial(one), 'emulator-5556')
  assert.throws(() => emulatorSerial(one, '123456'), /ANDROID_SERIAL/)
  const two = one + 'emulator-5558\tdevice\r\n'
  assert.throws(() => emulatorSerial(two), /ANDROID_SERIAL/)
  assert.equal(emulatorSerial(two, 'emulator-5558'), 'emulator-5558')
})

function fixture(t: TestContext, publish?: Parameters<typeof previewSession>[0]) {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-'))
  const app = createStudio(
    join(root, 'library'),
    {
      starter: resolve('android/app/assets/packs/default'),
      openFolder: async () => assert.fail('Preview must not launch the file manager'),
      chooseFolder: async () => mkdtempSync(join(root, 'project-')),
    },
    publish && previewSession(publish),
  )
  t.after(async () => {
    await app.close()
    rmSync(root, { recursive: true, force: true })
  })
  const post = (payload: AndroidPreview) =>
    app.inject({ method: 'POST', url: '/api/android-preview', payload })
  async function pack(): Promise<AndroidPreview> {
    const reply = await app.inject({ method: 'POST', url: '/api/packs', payload: { starter: true } })
    const { key, layout } = reply.json<Pack>()
    return { key, layout, assetVersion: 'first', telemetry: { 'hv.soc': '58' }, pages: {} }
  }
  return { app, post, pack }
}

test('preview sends display units for climate, media and fuel economy without mutating Studio', async (t) => {
  const { pack } = fixture(t)
  const { layout } = await pack()
  const sim = sensors({ ...layout.tokens, speedUnit: 'kmh' }, { 'climate.temp_unit': 'F' })
  const playing = androidTelemetry(sim)
  assert.equal(playing['media.state'], 'PLAYING')
  assert.equal(playing['climate.driver_temp'], '72')
  assert.equal(playing['hev.average'], '18.1 km/L')
  assert.equal(sim.values['climate.driver_temp'], '22.22')
  const paused = androidTelemetry(sensors(layout.tokens, { 'media.playing': '0', 'climate.temp_unit': 'C' }))
  assert.equal(paused['media.state'], 'PAUSED')
  assert.equal(paused['climate.driver_temp'], '22')
})

test('preview is unavailable in normal Studio', async (t) => {
  const { post, pack } = fixture(t)
  assert.equal((await post(await pack())).statusCode, 404)
})

test('preview mirrors unsaved edits and pages, refreshing assets only on upload or pack switch', async (t) => {
  const files: { name: string; bytes: Buffer }[] = []
  const { app, post, pack } = fixture(t, async (name, bytes) => {
    files.push({ name, bytes })
  })
  const state = await pack()
  assert.equal((await post({ ...state, key: '../../' })).statusCode, 400)
  state.layout.name = 'Draft'
  state.layout.root = {
    id: 'pager',
    layout: 'pager',
    children: [
      { id: 'first', kind: 'text' },
      { id: 'second', kind: 'text' },
    ],
  }
  state.pages = { pager: 2 } // Last page was deleted, clamp to the second.
  assert.equal((await post(state)).statusCode, 200)
  assert.ok(unzipSync(files[0].bytes)['icons/home.svg'])
  const data = JSON.parse(files[1].bytes.toString())
  assert.equal(data.layout.name, 'Draft')
  assert.deepEqual(data.pages, { second: true })
  assert.deepEqual(data.telemetry, state.telemetry)
  assert.notEqual((await app.inject('/api/packs/' + state.key)).json().layout.name, 'Draft')
  await post({ ...state, telemetry: { speed: '13' } })
  await post({ ...state, assetVersion: 'second' })
  await post(await pack())
  assert.deepEqual(
    files.map((f) => f.name),
    ['pack.zip', 'state.json', 'state.json', 'pack.zip', 'state.json', 'pack.zip', 'state.json'],
  )
})

test('preview coalesces updates while an asset transfer is in flight', async (t) => {
  let release!: () => void
  const transfer = new Promise<void>((resolve) => {
    release = resolve
  })
  const revisions: string[] = []
  const { app, post, pack } = fixture(t, async (name, bytes) => {
    if (name === 'pack.zip') await transfer
    else revisions.push(JSON.parse(bytes.toString()).telemetry.speed)
  })
  app.addHook('preHandler', async (req) => {
    if ((req.body as AndroidPreview).telemetry?.speed === '30') setImmediate(release)
  })
  const state = await pack()
  const requests = ['10', '20', '30'].map((speed) =>
    post({ ...state, telemetry: { speed } }).then((r) => r.statusCode),
  )
  assert.deepEqual(await Promise.all(requests), [200, 200, 200])
  assert.deepEqual(revisions, ['30'])
})
