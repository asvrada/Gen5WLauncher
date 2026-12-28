import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'

export const sdk = resolve(
  process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '.build-tools/android-sdk',
)
export const adb = join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb')
const java = (tool: string) => (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', tool) : tool)
function latest(group: string, file: string) {
  const dir = join(sdk, group)
  const found =
    existsSync(dir) &&
    readdirSync(dir)
      .filter((name) => group !== 'platforms' || (/^android-\d+$/.test(name) && Number(name.slice(8)) >= 28))
      .filter((name) => existsSync(join(dir, name, file)))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .at(-1)
  if (!found) {
    const missing = group === 'platforms' ? 'Platform 28 or later' : 'Build Tools with D8'
    throw Error('Install Android SDK ' + missing + ' and set ANDROID_HOME (checked ' + sdk + ').')
  }
  return join(dir, found)
}

function run(tool: string, ...args: string[]) {
  execFileSync(tool, args, { stdio: 'inherit' })
}

export function buildPreview() {
  const android = join(latest('platforms', 'android.jar'), 'android.jar')
  const tools = latest('build-tools', 'lib/d8.jar')
  const output = 'build/preview'
  const key = 'keys/development/gen5w-preview.p12'
  const apk = join(output, 'Gen5WPreview.apk')
  mkdirSync(output, { recursive: true })
  const dir = mkdtempSync(join(output, 'tmp-'))
  try {
    const classes = join(dir, 'classes')
    const jar = join(dir, 'preview.jar')
    const base = join(dir, 'base.apk')
    const aligned = join(dir, 'aligned.apk')
    // Compile only classes reachable from the preview entry point. No OEM resources or service build.
    const paths = ['android/preview/java', 'android/app/java', 'android/shared/java']
    run(
      java('javac'),
      '--release',
      '8',
      '-Xlint:-options',
      '-encoding',
      'UTF-8',
      '-cp',
      android,
      '-sourcepath',
      paths.join(delimiter),
      '-d',
      classes,
      join(paths[0], 'com/gen5w/preview/PreviewActivity.java'),
    )
    run(java('jar'), 'cf', jar, '-C', classes, '.')
    run(
      java('java'),
      '-cp',
      join(tools, 'lib/d8.jar'),
      'com.android.tools.r8.D8',
      '--min-api',
      '28',
      '--lib',
      android,
      '--output',
      dir,
      jar,
    )
    run(
      join(tools, 'aapt2'),
      'link',
      '-I',
      android,
      '--manifest',
      'android/preview/AndroidManifest.xml',
      '-A',
      'android/app/assets',
      '-o',
      base,
    )
    run(java('jar'), 'uf', base, '-C', dir, 'classes.dex')
    run(join(tools, 'zipalign'), '-f', '4', base, aligned)
    if (!existsSync(key)) {
      mkdirSync('keys/development', { recursive: true })
      run(
        java('keytool'),
        '-genkeypair',
        '-keystore',
        key,
        '-storetype',
        'PKCS12',
        '-storepass',
        'android',
        '-alias',
        'preview',
        '-keyalg',
        'RSA',
        '-validity',
        '10000',
        '-dname',
        'CN=Gen5W Preview Debug',
      )
    }
    run(
      java('java'),
      '-jar',
      join(tools, 'lib/apksigner.jar'),
      'sign',
      '--ks',
      key,
      '--ks-pass',
      'pass:android',
      '--out',
      apk,
      aligned,
    )
    return apk
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
