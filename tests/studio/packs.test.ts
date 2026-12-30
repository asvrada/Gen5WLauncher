import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import Fastify from 'fastify'
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate'
import sharp from 'sharp'
import { layoutFrom, layoutBytes } from '../../studio/backend/packs-layout.ts'
import { registerPacks, importPack, buildPack } from '../../studio/backend/packs.ts'

const json = (bytes: Uint8Array) => JSON.parse(strFromU8(bytes))
function fixture(t: import('node:test').TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'studio-pack-'))
  const app = Fastify()
  registerPacks(app, root)
  t.after(async () => {
    await app.close()
    rmSync(root, { recursive: true, force: true })
  })
  return { root, app }
}

test('Studio starter exports only live references with verifiable hashes and USB paths', async (t) => {
  const { app, root } = fixture(t)
  const create = await app.inject({ method: 'POST', url: '/api/packs', payload: { starter: true } })
  assert.equal(create.statusCode, 200, create.body)
  const { key, layout } = create.json()
  assert.equal(layout.name, 'Obsidian Circuit EV')
  const thumbnail = await sharp({ create: { width: 960, height: 360, channels: 3, background: '#345' } })
    .png()
    .toBuffer()
  const { zip, manifest } = await buildPack(root, key, thumbnail)
  const files = unzipSync(zip)
  assert.deepEqual(manifest, json(files['manifest.json']))
  assert.equal(manifest.theme.fileCount, Object.keys(files).length - 1)
  assert.equal(
    manifest.theme.totalBytes,
    manifest.files.reduce((n, f) => n + f.size, 0),
  )
  for (const f of manifest.files) {
    assert.equal(files[f.path].length, f.size)
    assert.equal(createHash('sha256').update(files[f.path]).digest('hex'), f.sha256)
  }
  assert.ok(files['anim/wave/f_0001.jpg'])
  assert.ok(files['icons/car.svg'])
  assert.equal(files['icons/seat.svg'], undefined)
  assert.equal(json(files['layout.json']).background.framesDir, undefined)
  assert.equal((await importPack(root, zip)).layout.name, layout.name)
  const usb = await app.inject({ method: 'POST', url: '/api/packs/usb', payload: { keys: [key] } })
  assert.equal(usb.statusCode, 200)
  const usbFiles = unzipSync(usb.rawPayload)
  assert.ok(usbFiles['Gen5WLauncher/packs/default/layout.json'])
  assert.deepEqual(usbFiles['Gen5WLauncher/packs/default/icons/car.svg'], files['icons/car.svg'])
  assert.equal(usbFiles['Gen5WLauncher/packs/default/manifest.json'], undefined)
})

test('rejects unsafe and ambiguous archives without creating a partial theme', async (t) => {
  const { app, root } = fixture(t)
  const base = { 'layout.json': readFileSync('android/app/assets/packs/default/layout.json') }
  for (const extra of [
    { 'img/../escape.jpg': 'x' },
    { 'icons/pwn.svg': '<svg><script/></svg>' },
    { 'icons/pwn.svg': '<svg onload="run()"/>' },
    { 'img/copied.jpg': 'MZ' },
    { 'layout.json': '{}' },
    { 'media/wrong.html': 'x' },
    { 'icons/a.svg': '<svg/>', 'icons/A.svg': '<svg/>' },
  ]) {
    const zip = zipSync({
      ...base,
      ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, strToU8(v!)])),
    })
    await assert.rejects(importPack(root, Buffer.from(zip)))
  }
  assert.deepEqual((await app.inject({ url: '/api/packs' })).json(), [])
})

test('editor copies folders, round-trips extension fields and prevents stale saves', async (t) => {
  const { app } = fixture(t)
  const layout = {
    formatVersion: 2,
    id: 'alpha',
    name: 'Example',
    extra: { next: true },
    pages: [{ id: 'one', layout: 'freeform', children: [{ id: 'label', kind: 'text', title: 'Text' }] }],
  }
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64')
  const imported = await app.inject({
    method: 'POST',
    url: '/api/packs/import',
    payload: {
      files: {
        'USB/Gen5WLauncher/packs/alpha/layout.json': encode(layout),
        'USB/Gen5WLauncher/packs/bravo/layout.json': encode({ ...layout, id: 'bravo' }),
      },
    },
  })
  assert.equal(imported.statusCode, 200, imported.body)
  const pack = imported.json()
  assert.equal(pack.layout.root.layout, 'pager')
  const entries = (await app.inject({ url: '/api/packs' })).json()
  assert.equal(entries.length, 2)
  const url = '/api/packs/' + pack.key
  const payload = { layout: { ...pack.layout, name: 'Changed' }, revision: pack.revision }
  const save = await app.inject({ method: 'PUT', url, payload })
  assert.equal(save.statusCode, 200)
  const stale = await app.inject({ method: 'PUT', url, payload: { ...payload, layout } })
  assert.equal(stale.statusCode, 409)
  assert.equal((await app.inject({ url })).json().revision, save.json().revision)
  const clone = await app.inject({
    method: 'POST',
    url: '/api/packs',
    payload: { clone: pack.key, name: 'Copy' },
  })
  assert.equal(clone.json().layout.id, 'copy')
  const raw = unzipSync((await app.inject({ url: url + '/folder' })).rawPayload)
  assert.ok(raw['icons/seat.svg'])
  assert.deepEqual(json(raw['layout.json']).extra, layout.extra)
  assert.equal(json(raw['layout.json']).name, 'Changed')
  const result = await app.inject({
    method: 'POST',
    url: '/api/packs/usb',
    payload: { keys: entries.map(({ key }: { key: string }) => key) },
  })
  const files = unzipSync(result.rawPayload)
  for (const id of ['alpha', 'bravo']) assert.ok(files['Gen5WLauncher/packs/' + id + '/layout.json'])
  const invalid = await app.inject({
    method: 'PUT',
    url,
    payload: { layout: { ...pack.layout, root: { id: 'bad', title: {} } } },
  })
  assert.equal(invalid.statusCode, 400)
  assert.equal((await app.inject({ url })).json().layout.name, 'Changed')
})

test('imports frame media, crops wallpapers and cleans only unused files', async (t) => {
  const { app } = fixture(t)
  const pack = (await app.inject({ method: 'POST', url: '/api/packs', payload: { name: 'Media' } })).json()
  const path = '/api/packs/' + pack.key
  const image = sharp({ create: { width: 320, height: 240, channels: 3, background: 'blue' } })
  const upload = async (payload: object) => {
    const result = await app.inject({ method: 'POST', url: path + '/asset', payload })
    assert.equal(result.statusCode, 200, result.body)
    return result.json().path
  }
  const wallpaper = await upload({
    name: 'test.png',
    mode: 'wallpaper',
    data: (await image.clone().png().toBuffer()).toString('base64'),
    width: 640,
    height: 240,
  })
  const frameDir = await upload({
    name: 'animated.gif',
    mode: 'frames',
    data: (await image.clone().gif().toBuffer()).toString('base64'),
    width: 160,
    height: 60,
    fps: 18,
  })
  const fetchAsset = (part: string) => app.inject({ url: path + '/asset?path=' + encodeURIComponent(part) })
  const frameList = (await fetchAsset(frameDir + '/frames.json')).json()
  assert.deepEqual(frameList, { fps: 18, loop: true, frames: ['f_0001.jpg'] })
  const frame = await sharp((await fetchAsset(frameDir + '/f_0001.jpg')).rawPayload).metadata()
  assert.deepEqual([frame.width, frame.height, frame.format], [160, 60, 'jpeg'])
  const background = await sharp((await fetchAsset(wallpaper)).rawPayload).metadata()
  assert.deepEqual([background.width, background.height, background.format], [640, 240, 'jpeg'])
  Object.assign(pack.layout.background, { type: 'animated_frames', framesDir: frameDir })
  await app.inject({ method: 'PUT', url: path, payload: { layout: pack.layout } })
  const cleaned = (await app.inject({ method: 'POST', url: path + '/clean', payload: {} })).json()
  assert.equal(cleaned.deleted, 1)
  assert.ok(!cleaned.assets.includes(wallpaper))
  assert.ok(cleaned.assets.includes(frameDir + '/frames.json'))
  assert.ok(cleaned.assets.includes('icons/apps.svg'))
  assert.equal((await fetchAsset('../layout.json')).statusCode, 400)
})

test('JSON validation normalizes legacy pages and rejects malformed widgets before they reach the preview', async (t) => {
  const { app } = fixture(t)
  const validate = (layout: unknown) =>
    app.inject({ method: 'POST', url: '/api/packs/validate', payload: { layout } })
  const good = await validate({ pages: [{ id: 'home', layout: 'freeform' }] })
  assert.equal(good.statusCode, 200)
  assert.equal(good.json().layout.root.layout, 'pager')
  const bad = await validate({ root: { children: [{ id: 'clock', kind: 'clock', title: {} }] } })
  assert.equal(bad.statusCode, 400)
  assert.match(bad.body, /title/)
  assert.deepEqual((await app.inject({ url: '/api/packs' })).json(), [])
})

test('store and USB exports retain both map looks, day-only frames and custom clock aliases', async (t) => {
  const { app, root } = fixture(t)
  const image = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#345' } })
    .png()
    .toBuffer()
  const files = [
    'img/night.png',
    'img/day.png',
    'img/map.png',
    'img/car.png',
    'img/day-car.png',
    'img/day-icon.png',
    'anim/day/001.png',
  ]
  const layout = {
    id: 'looks',
    background: { type: 'image', bitmapAsset: 'img/night.png', day: { bitmapAsset: 'img/day.png' } },
    root: {
      id: 'root',
      children: [
        {
          id: 'map',
          kind: 'live_map',
          mapSource: 'phone',
          bitmapAsset: 'img/map.png',
          style: { mapMaskCar: 'img/car.png' },
          day: { icon: 'img/day-icon.png', style: { mapMask: 'img/day-car.png', bgAnimAsset: 'anim/day' } },
        },
        { id: 'time', kind: 'clock', format: 'HH:mm:ss', uppercase: true },
      ],
    },
  }
  const { key } = await importPack(
    root,
    Buffer.from(
      zipSync({
        'layout.json': strToU8(JSON.stringify(layout)),
        ...Object.fromEntries([...files, 'img/unused.png'].map((path) => [path, image])),
      }),
    ),
  )
  const { zip } = await buildPack(root, key, image)
  const usb = await app.inject({ method: 'POST', url: '/api/packs/usb', payload: { keys: [key] } })
  assert.equal(usb.statusCode, 200)
  const pack = unzipSync(zip)
  const stick = unzipSync(usb.rawPayload)
  for (const name of files) {
    assert.deepEqual(Buffer.from(pack[name]), image, name)
    assert.deepEqual(stick['Gen5WLauncher/packs/looks/' + name], pack[name], name)
  }
  assert.equal(pack['img/unused.png'], undefined)
  const [map, clock] = json(pack['layout.json']).root.children
  assert.equal(map.mapSource, 'phone')
  assert.equal(clock.clockFormat, 'HH:mm:ss')
  assert.equal(clock.clockUppercase, true)
})

test('clock fallback and cleared day assets survive reopening a legacy theme', () => {
  const theme = layoutFrom({
    background: { type: 'animated_frames', day: { animAsset: 'anim/day', posterAsset: 'img/day.png' } },
    root: {
      id: 'root',
      day: { style: { animAsset: 'anim/card' } },
      children: [
        {
          id: 'time',
          kind: 'clock',
          clockFormat: '  ',
          format: 'HH:mm:ss',
          uppercase: true,
          clockUppercase: false,
        },
      ],
    },
  })
  assert.equal(theme.root.children![0].clockFormat, 'HH:mm:ss')
  assert.equal(theme.root.children![0].clockUppercase, false)
  assert.equal(theme.background.day?.framesDir, 'anim/day')
  assert.equal(theme.background.day?.bitmapAsset, 'img/day.png')
  assert.equal(theme.root.day?.style?.bgAnimAsset, 'anim/card')
  delete theme.background.day!.framesDir
  delete theme.background.day!.bitmapAsset
  delete theme.root.day!.style!.bgAnimAsset
  const reopened = layoutFrom(json(layoutBytes(theme)))
  assert.equal(reopened.background.day?.framesDir, undefined)
  assert.equal(reopened.background.day?.bitmapAsset, undefined)
  assert.equal(reopened.root.day?.style?.bgAnimAsset, undefined)
})

test('resetting imported style, action and background aliases survives a save and reopen', async (t) => {
  const { app } = fixture(t)
  const layout = {
    background: { type: 'animated_frames', animAsset: 'anim/test', posterAsset: 'img/poster.png' },
    root: {
      id: 'stack',
      style: { animAsset: 'anim/card', fontSizePx: 35, titleSizePx: 18, gradientEndColor: '#FFFF0000' },
      action: { type: 'goto_page', page: 'home' },
    },
  }
  const {
    key,
    revision,
    layout: draft,
  } = (await app.inject({ method: 'POST', url: '/api/packs', payload: { layout } })).json()
  assert.equal(draft.background.framesDir, 'anim/test')
  assert.equal(draft.root.style.titleSizePx, 18)
  assert.equal(draft.root.action.cmd, 'home')
  delete draft.background.framesDir
  delete draft.background.bitmapAsset
  delete draft.root.style.titleSizePx
  delete draft.root.style.bgAnimAsset
  delete draft.root.style.bgEndColor
  delete draft.root.action.cmd
  const url = '/api/packs/' + key
  const saved = await app.inject({ method: 'PUT', url, payload: { layout: draft, revision } })
  assert.equal(saved.statusCode, 200, saved.body)
  const reopened = (await app.inject({ url })).json().layout
  assert.equal(reopened.background.framesDir, undefined)
  assert.equal(reopened.background.bitmapAsset, undefined)
  assert.deepEqual(reopened.root.style, {})
  assert.deepEqual(reopened.root.action, { type: 'goto_page' })
})

test('clearing a migrated integer extra removes it permanently', () => {
  const theme = layoutFrom({
    root: { id: 'panel', action: { type: 'launch', extraIntKey: 'index', extraIntValue: 3 } },
  })
  const action = theme.root.action!
  assert.equal(action.extraKey, 'index')
  assert.equal(action.extraType, 'int')
  assert.equal(action.extraVal, '3')
  delete action.extraKey
  delete action.extraType
  delete action.extraVal
  assert.deepEqual(layoutFrom(json(layoutBytes(theme))).root.action, { type: 'launch' })
})
