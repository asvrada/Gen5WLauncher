import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve, join } from 'node:path'
import { existsSync } from 'node:fs'
import { app as electron } from 'electron'
import { adb, buildPreview, sdk } from './build-preview.ts'
import { emulatorSerial, previewSession } from './preview-session.ts'

const app = 'com.gen5w.preview'

function command(args: string[], input?: Buffer) {
  return new Promise<string>((resolve, reject) => {
    const child = execFile(adb, args, { timeout: 120_000 }, (error, stdout, stderr) => {
      if (error) reject(Error(stderr.trim() || stdout.trim() || error.message))
      else resolve(stdout.trim())
    })
    child.stdin!.on('error', reject).end(input)
  })
}

// Only auto-start an AVD explicitly named for this project. Never guess among personal AVDs.
async function selectEmulator(requested?: string) {
  const devices = await command(['devices'])
  if (requested || /^emulator-\d+\s/m.test(devices)) return emulatorSerial(devices, requested)

  const emulator = join(sdk, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator')
  const env: NodeJS.ProcessEnv = { ...process.env, ANDROID_HOME: sdk }
  const avds = resolve('.build-tools/avd')
  if (!env.ANDROID_AVD_HOME && existsSync(join(avds, 'Gen5W.ini'))) env.ANDROID_AVD_HOME = avds
  if (
    !existsSync(emulator) ||
    !/^Gen5W\r?$/m.test(execFileSync(emulator, ['-list-avds'], { env, encoding: 'utf8' }))
  )
    throw Error('Start an Android 9+ emulator, or create a virtual device named Gen5W for automatic startup.')

  console.log('Starting the Gen5W emulator…')
  const child = spawn(emulator, ['-avd', 'Gen5W', '-noaudio'], { env, detached: true, stdio: 'ignore' })
  await once(child, 'spawn')
  child.unref()
  const deadline = Date.now() + 180_000
  while (Date.now() < deadline) {
    await delay(1000)
    const list = await command(['devices'])
    if (!/^emulator-\d+\s+device\b/m.test(list)) continue
    const serial = emulatorSerial(list)
    const property = (key: string) => command(['-s', serial, 'shell', 'getprop', key])
    if (
      (await property('sys.boot_completed')) === '1' &&
      (await command(['-s', serial, 'emu', 'avd', 'name'])).split(/\r?\n/)[0] === 'Gen5W'
    )
      return serial
  }
  throw Error('Gen5W did not finish booting. Start the emulator in Android Studio and retry.')
}

export async function startPreview() {
  if (!existsSync(adb))
    throw Error('Install Android SDK Platform Tools and set ANDROID_HOME (checked ' + adb + ').')
  const flag = process.argv.indexOf('--android-preview')
  if (flag < 0 || process.argv.length > flag + 2)
    throw Error('Usage: npm run preview:android [-- emulator-5554]')
  const serial = await selectEmulator(process.argv[flag + 1] ?? process.env.ANDROID_SERIAL)
  const device = (...args: string[]) => command(['-s', serial, ...args])
  if (
    (await device('shell', 'getprop', 'ro.kernel.qemu')) !== '1' &&
    (await device('shell', 'getprop', 'ro.boot.qemu')) !== '1'
  )
    throw Error('Refusing to install on an unverified emulator: ' + serial)
  if ((await device('shell', 'getprop', 'sys.boot_completed')) !== '1')
    throw Error('Wait until ' + serial + ' has finished booting, then retry.')
  if (!(Number(await device('shell', 'getprop', 'ro.build.version.sdk')) >= 28))
    throw Error('Use an Android 9 (API 28) or newer emulator.')
  console.log('Building Gen5W Studio preview for ' + serial)
  const apk = buildPreview()
  const installed = await device('install', '-r', apk)
  if (!installed.includes('Success')) throw Error(installed || 'Preview installation failed.')
  await device('shell', 'run-as', app, 'rm', '-f', 'files/state.json')
  const result = await device('shell', 'am', 'start', '-S', '-W', '-n', app + '/.PreviewActivity')
  if (!result.includes('Status: ok')) throw Error(result || 'Could not start the preview activity.')

  electron.once('will-quit', () => {
    spawnSync(adb, ['-s', serial, 'shell', 'am', 'force-stop', app], { timeout: 5000 })
  })
  console.log('Mirroring Studio edits to ' + serial)
  return previewSession(async (name, bytes) => {
    const write = 'mkdir -p files && cat > files/incoming && mv files/incoming files/' + name
    await command(['-s', serial, 'shell', '-T', 'run-as', app, 'sh', '-c', "'" + write + "'"], bytes)
  })
}
