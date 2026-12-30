import childProcess from 'node:child_process'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { unzipSync, zipSync } from 'fflate'
import sharp from 'sharp'
import { launcherVersion } from '../../scripts/version.ts'
import {
  installerName,
  launcherArchives,
  packageName,
  shellScript,
} from '../../scripts/android/android-package.ts'

test('NEMESIS USB wrapper preserves the standalone launcher package and 1.3 settings', async () => {
  const version = launcherVersion()
  const apk = Buffer.from('signed APK')
  const service = Buffer.from(zipSync({ 'classes.dex': Buffer.from('classes') }))
  const { inner, usb } = launcherArchives(version, apk, service)
  const stick = unzipSync(usb)
  assert.equal(installerName(version), `gen5w-launcher-${version}-nemesis.zip`)
  assert.equal(packageName(version), `gen5w-launcher-${version}-nemesis-package.zip`)
  assert.deepEqual(Object.keys(stick).sort(), ['NEMESIS.data', 'README.txt', 'packages/gen5w.launcher.zip'])
  assert.equal(
    Buffer.from(stick['NEMESIS.data']).toString(),
    '[nemesis]\nversion=1.0\ntype=install\npath=packages/gen5w.launcher.zip\n',
  )
  assert.ok(Buffer.from(stick['README.txt']).toString().includes(`Gen5W Theme Launcher v${version}`))
  assert.deepEqual(stick['packages/gen5w.launcher.zip'], inner)
  const pkg = unzipSync(inner)
  assert.deepEqual(Object.keys(pkg).sort(), [
    'NEMESIS.data',
    'app/Gen5WLauncher.apk',
    'icon.png',
    'scripts/postinstall.sh',
    'scripts/postuninstall.sh',
    'scripts/preinstall.sh',
    'scripts/preuninstall.sh',
    'svc/home-switcher.jar',
    'svc/home-switcher.sh',
  ])
  assert.deepEqual(Buffer.from(pkg['app/Gen5WLauncher.apk']), apk)
  assert.deepEqual(Buffer.from(pkg['svc/home-switcher.jar']), service)
  const icon = sharp(pkg['icon.png'])
  const { format, width, height } = await icon.metadata()
  assert.equal(format, 'png')
  assert.ok(width === height && width >= 162 && pkg['icon.png'].length <= 262144)
  const alpha = await icon.ensureAlpha().extractChannel(3).raw().toBuffer()
  const edge = Math.floor(width * 0.06)
  const center = Math.round(width / 2)
  for (const x of [edge, width - 1 - edge])
    assert.ok(alpha[center * width + x] > 200 && alpha[x * width + center] > 200)
  const meta = Buffer.from(pkg['NEMESIS.data']).toString()
  assert.match(meta, /^version=1\.3$/m)
  assert.match(meta, /^type=application,service$/m)
  assert.match(meta, /^favicon=icon\.png$/m)
  assert.match(meta, /^postuninstall=scripts\/postuninstall\.sh$/m)
  assert.match(meta, /^\[setting\.0\]$/m)
  assert.match(meta, /^key=pagelook$/m)
  assert.match(meta, /^key=aarefit$/m)
  assert.match(meta, /^id=gen5w\.launcher$/m)
  assert.ok(meta.includes(`package-version=${version}\n`))
  assert.doesNotMatch(meta, /^depends=|hmgapi|@PACKAGE_VERSION@|^\[patch\.|^pack=|^target=/im)
  for (const [name, data] of Object.entries({ ...stick, ...pkg })) {
    if (/\.(sh|data|txt)$/.test(name)) assert.ok(!data.includes(13), name)
  }
})

test('service without classes.dex cannot ship', () => {
  assert.throws(
    () => launcherArchives(launcherVersion(), Buffer.alloc(0), Buffer.from(zipSync({}))),
    /classes.dex/,
  )
})

test('KitKat script packaging normalizes Windows text and rejects unsupported commands', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-script-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'test.sh')
  writeFileSync(file, '\uFEFF#!/system/bin/sh\r\n# sed is unavailable\r\necho test\r\n')
  assert.equal(shellScript(file).toString(), '#!/system/bin/sh\n# sed is unavailable\necho test\n')
  for (const cmd of [
    'echo hi | sed -e s/x/y/',
    'umount -l /missing',
    'busybox sh',
    'mv -f x y',
    'toybox sh',
    'cp x /system/app/',
  ]) {
    writeFileSync(file, '#!/system/bin/sh\n' + cmd + '\n')
    assert.throws(() => shellScript(file), /KitKat/)
  }
})

test('optional map packaging includes only complete distribution files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-map-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const service = Buffer.from(zipSync({ 'classes.dex': Buffer.from('classes') }))
  const build = () => launcherArchives(launcherVersion(), Buffer.from('apk'), service, dir)
  assert.throws(build, /libaamap/)
  const files = [
    'libaamap.so',
    'porter/fp/HKMC_GPM.zip',
    'porter/fp/HKMC_GPM.ids',
    'porter/delta/HKMC_GPM.delta',
    'porter/ref/HKMC_GPM.res',
  ]
  for (const file of [...files, 'porter/ref/private.zip']) {
    const path = join(dir, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, file)
  }
  const elf = `Class: ELF32
  Machine: ARM
  Type: DYN (Shared object file)
  0x00000004 (HASH) 0x123
  0x0000000e (SONAME) Library soname: [libaamap.so]
  0x00000001 (NEEDED) Shared library: [libdl.so]
  0x00000001 (NEEDED) Shared library: [libc.so]
  1: 00000000 0 FUNC GLOBAL DEFAULT UND malloc
  2: 00000001 6 FUNC GLOBAL DEFAULT 8 Java_com_google_android_projection_protocol_HomeMap_look
  3: 00000002 6 FUNC GLOBAL DEFAULT 8 Java_com_google_android_projection_protocol_HomeMap_announce`
  let output = elf
  t.mock.method(childProcess, 'execFileSync', () => output)
  assert.throws(build, /libaamap.so/)
  const lib = Buffer.alloc(52)
  lib.set([0x7f, 69, 76, 70, 1, 1, 1])
  writeFileSync(join(dir, files[0]), lib)
  assert.throws(build, /HKMC_GPM.zip/)
  writeFileSync(join(dir, files[1]), zipSync({ hashes: Buffer.from('metadata\n    return-void') }))
  assert.throws(build, /HKMC_GPM.zip/)
  writeFileSync(join(dir, files[1]), zipSync({ hashes: Buffer.from('abc') }))
  for (const invalid of ['ELF32', 'ARM', 'DYN', '(HASH)', 'libc.so', 'HomeMap_look', 'malloc']) {
    output = elf.replace(invalid, 'wrong')
    assert.throws(build, /libaamap.so/, invalid)
  }
  output = elf
  const { inner, usb } = build()
  const pkg = unzipSync(inner)
  assert.deepEqual(
    Object.keys(pkg)
      .filter((path) => path.startsWith('files/'))
      .sort(),
    files.map((path) => 'files/' + path).sort(),
  )
  assert.match(Buffer.from(pkg['NEMESIS.data']).toString(), /^\[patch\.1\]$/m)
  assert.match(Buffer.from(unzipSync(usb)['README.txt']).toString(), /Reboot when prompted/)
})
