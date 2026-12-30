import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { get, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { text } from 'node:stream/consumers'
import { test } from 'node:test'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { createStudio } from '../../studio/backend/app.ts'
import { cliConnection, registerCli } from '../../studio/backend/cli-socket.ts'

test('Studio CLI inspects, edits, validates and exports a live workspace', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-cli-'))
  const library = join(dir, 'library')
  const choices: string[] = []
  const desktop = {
    starter: resolve('android/app/assets/packs/default'),
    chooseFolder: async () => choices.shift(),
    openFolder: async () => assert.fail('CLI must not launch the file manager'),
  }
  const app = createStudio(library, desktop)
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const changes: string[] = []
  await registerCli(app, dir, (key) => changes.push(key))
  const access = (enabled: boolean) =>
    app.inject({ method: 'PUT', url: '/api/settings/cli', payload: { enabled } })
  assert.deepEqual((await app.inject('/api/settings/cli')).json(), { enabled: false })
  assert.deepEqual((await access(true)).json(), { enabled: true })

  const { socketPath, token } = cliConnection(dir)
  for (const [path, value] of [
    ['/api/packs', 'wrong'],
    ['/api/workspace', token],
    ['/api/settings/cli', token],
  ]) {
    const req = get({ path, socketPath, headers: { 'x-studio-token': value } })
    const [response] = await once(req, 'response')
    response.resume()
    assert.equal(response.statusCode, 403)
  }
  assert.equal((await app.inject('/api/workspace')).statusCode, 200)

  async function run(args: string[], input = '', fail = false) {
    const child = spawn(process.execPath, [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      "import { runCli } from './studio/backend/cli.ts'; process.exitCode = await runCli(process.argv.slice(2), process.argv[1])",
      '--',
      dir,
      ...args,
    ])
    child.stdin.end(input)
    const [[code], stdout, stderr] = await Promise.all([
      once(child, 'close'),
      text(child.stdout),
      text(child.stderr),
    ])
    assert.equal(code, fail ? 1 : 0, stderr)
    assert.equal(fail ? stdout : stderr, '')
    const result = JSON.parse(fail ? stderr : stdout)
    if (fail) assert.ok(result.error)
    return result
  }

  assert.deepEqual(await run(['list']), [])
  assert.equal((await run(['create', 'Cancelled'], '', true)).error, 'Folder selection cancelled.')
  const folder = mkdtempSync(join(dir, 'My Theme-'))
  choices.push(folder)
  const { key, revision } = await run(['create', 'CLI Test'])
  const { layout, assets } = await run(['get', key])
  assert.ok(assets.includes('icons/navi.svg'))
  assert.deepEqual(await run(['list']), [
    { key, name: 'CLI Test', id: 'cli_test', folder: realpathSync.native(folder) },
  ])
  const index = await run(['layers', key])
  assert.equal(index.revision, revision)
  assert.deepEqual(
    index.layers.find((item: { id: string }) => item.id === 'rail_nav_ic'),
    {
      id: 'rail_nav_ic',
      parent: 'rail_nav',
      kind: 'icon',
    },
  )
  const first = await run(
    ['patch', key, revision],
    '{"tokens":{"speedUnit":"kmh"},"root":{"paddingPx":[1,2,3,4]}}',
  )
  const layerArgs = ['--layer', 'rail_nav_ic']
  const { layer } = await run(['get', key, ...layerArgs])
  const second = await run(['patch', key, first.revision, ...layerArgs], '{"style":{"iconSizePx":32}}')
  assert.deepEqual(await run(['get', key, ...layerArgs]), {
    key,
    revision: second.revision,
    layer: { ...layer, style: { ...layer.style, iconSizePx: 32 } },
  })
  const saved = await run(['get', key])
  assert.deepEqual(saved.layout.tokens, { ...layout.tokens, speedUnit: 'kmh' })
  assert.deepEqual(saved.layout.root.paddingPx, [1, 2, 3, 4])
  assert.deepEqual(await run(['validate', key]), { key, revision: second.revision, ok: true })
  assert.equal((await run(['validate'], '{"root":{"id":"home"}}')).layout.root.id, 'home')
  await run(['validate'], '{"root":{"children":"invalid"}}', true)

  const stale = await run(['patch', key, revision], '{"name":"Stale"}', true)
  assert.equal(stale.status, 409)
  const patch = ['patch', key, second.revision]
  await run(['patch', key], '{"name":"Missing revision"}', true)
  await run([...patch, '--layer', 'unknown'], '{"title":"Unknown"}', true)
  for (const bad of [
    '[]',
    '{',
    '{}',
    '{"referenceWidth":1e400}',
    '{"tokens":{"constructor":{"prototype":{}}}}',
    '{"root":{"children":[{"__proto__":{}}]}}',
    '{"referenceWidth":0}',
  ])
    await run(patch, bad, true)
  assert.deepEqual(await run(['get', key]), saved)

  assert.deepEqual(changes, [key, key], 'only successful CLI patches notify the editor')
  const project = '/api/packs/' + key
  const payload = { layout: { ...saved.layout, name: 'Renderer edit' }, revision: saved.revision }
  for (const [method, url, body] of [
    ['PUT', project, payload],
    ['DELETE', project, {}],
    ['POST', '/api/packs', { name: 'New' }],
    ['POST', '/api/packs', { clone: key }],
    ['POST', '/api/packs/import', {}],
    ['POST', project + '/asset', {}],
    ['POST', project + '/clean', { revision: saved.revision }],
    ['POST', '/api/store/download', { downloadUrl: 'https://example.com/' }],
    ['POST', '/api/store/publish', {}],
    ['DELETE', '/api/store/theme', {}],
  ] as const) {
    const denied = await app.inject({ method, url, payload: body, headers: { 'x-studio-token': token } })
    assert.equal(denied.statusCode, 403, method + ' ' + url)
    assert.match(denied.json().error, /read-only/i)
  }
  choices.push(folder)
  assert.deepEqual((await app.inject({ method: 'POST', url: '/api/packs/open' })).json(), saved)
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/packs/usb', payload: { keys: [key] } })).statusCode,
    200,
  )
  assert.deepEqual((await app.inject(project)).json(), saved)

  const output = join(dir, 'theme.zip')
  await run(['usb', key, output])
  const bytes = readFileSync(output)
  const files = unzipSync(bytes)
  const exported = JSON.parse(strFromU8(files['Gen5WLauncher/packs/cli_test/layout.json']))
  assert.equal(exported.root.children[0].children[0].children[1].style.iconSizePx, 32)
  assert.ok(files['Gen5WLauncher/packs/cli_test/icons/navi.svg'])
  await run(['usb', key, output], '', true)
  assert.deepEqual(readFileSync(output), bytes)

  const zip = join(dir, 'my-theme.zip')
  const theme = {
    id: 'simple',
    name: 'Simple',
    root: { id: 'root', children: [{ id: 'star', kind: 'icon', title: 'Old' }] },
  }
  writeFileSync(zip, zipSync({ 'layout.json': Buffer.from(JSON.stringify(theme)) }))
  choices.push(mkdtempSync(join(dir, 'Imported-')))
  const imported = await run(['import', zip])
  assert.notEqual(imported.key, key)
  const file = join(dir, 'Star Icon.svg')
  writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"><circle r="8"/></svg>')
  const asset = await run(['asset', imported.key, file])
  assert.equal(asset.path, 'icons/star_icon.svg')
  assert.deepEqual(changes, [key, key, imported.key])
  await run(
    ['patch', imported.key, imported.revision, '--layer', 'star'],
    JSON.stringify({ icon: asset.path, title: null }),
  )
  const updated = await run(['get', imported.key])
  assert.ok(updated.assets.includes(asset.path))
  assert.deepEqual(updated.layout.root.children, [{ id: 'star', kind: 'icon', icon: asset.path, style: {} }])

  assert.deepEqual((await access(false)).json(), { enabled: false })
  assert.throws(() => cliConnection(dir), { code: 'ENOENT' })
  assert.match((await run(['list'], '', true)).error, /Settings/)
  assert.deepEqual((await app.inject('/api/packs/' + imported.key)).json(), updated)
  const save = await app.inject({
    method: 'PUT',
    url: project,
    payload: { layout: saved.layout, revision: saved.revision },
  })
  assert.equal(save.statusCode, 200)
  assert.equal(save.json().revision, saved.revision)
  assert.deepEqual(changes, [key, key, imported.key, imported.key], 'renderer saves do not echo')
  assert.deepEqual((await access(true)).json(), { enabled: true })
  assert.notEqual(cliConnection(dir).token, token)
  assert.deepEqual(await run(['get', imported.key]), updated)
  await app.close()
  assert.match((await run(['list'], '', true)).error, /Settings/)

  const reopened = createStudio(library, desktop)
  t.after(() => reopened.close())
  writeFileSync(join(dir, 'cli.enabled'), '')
  await registerCli(reopened, dir)
  assert.deepEqual((await reopened.inject('/api/settings/cli')).json(), { enabled: false })
  assert.match((await run(['list'], '', true)).error, /Settings/)
  await reopened.inject({ method: 'PUT', url: '/api/settings/cli', payload: { enabled: true } })
  assert.deepEqual(await run(['get', key]), saved)
  assert.equal((await reopened.inject({ method: 'PUT', url: project, payload })).statusCode, 403)
  await reopened.inject({ method: 'PUT', url: '/api/settings/cli', payload: { enabled: false } })
  assert.deepEqual((await reopened.inject('/api/settings/cli')).json(), { enabled: false })
  assert.deepEqual((await reopened.inject('/api/packs/' + key)).json(), saved)
  assert.deepEqual((await reopened.inject('/api/packs/' + imported.key)).json(), updated)
})

test('CLI access cannot switch writers during an in-flight project operation', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-cli-switch-'))
  const attempts: number[] = []
  const app = createStudio(join(dir, 'library'), {
    starter: resolve('android/app/assets/packs/default'),
    chooseFolder: async () => {
      const enabled = (await app.inject('/api/settings/cli')).json().enabled
      attempts.push((await access(!enabled)).statusCode)
      return undefined
    },
    openFolder: async () => {},
  })
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await registerCli(app, dir)
  const access = (enabled: boolean) =>
    app.inject({ method: 'PUT', url: '/api/settings/cli', payload: { enabled } })

  const cancelled = await app.inject({ method: 'POST', url: '/api/packs', payload: {} })
  assert.equal(cancelled.statusCode, 204)
  assert.deepEqual(attempts, [409])
  assert.deepEqual((await access(true)).json(), { enabled: true })

  const { socketPath, token } = cliConnection(dir)
  const create = request({
    method: 'POST',
    path: '/api/packs',
    socketPath,
    headers: { 'x-studio-token': token, 'content-type': 'application/json' },
  })
  create.end('{}')
  const [response] = await once(create, 'response')
  response.resume()
  assert.equal(response.statusCode, 204)
  assert.deepEqual(attempts, [409, 409])
  assert.deepEqual((await access(false)).json(), { enabled: false })
})
