import { readFileSync } from 'node:fs'
import { mapDistribution } from './map-files.ts'
import { unzipSync, zipSync } from 'fflate'

export function sourceText(path: string) {
  return readFileSync(path, 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
}

export const packageName = (version: string) => `gen5w-launcher-${version}-nemesis-package.zip`
export const installerName = (version: string) => `gen5w-launcher-${version}-nemesis.zip`

const forbidden =
  /(?:^|[|;&\s(])(printf|od|toybox|awk|sed|head|tail|tr|cut|sort|uniq|wc|find|xargs|md5sum|sha1sum|sha256sum|killall|pkill|stat|dirname|basename|seq|expr|tee|busybox|umount\s+-l)(?=\s|$|[|;&)])/i

export function shellScript(path: string) {
  const script = sourceText(path)
  if (!script.startsWith('#!/system/bin/sh\n')) throw new Error(`Missing KitKat shebang in ${path}`)
  for (const [i, line] of script.split('\n').entries()) {
    if (/^\s*#/.test(line)) continue
    const code = line.replace(/(?<!["'$])\s#.*$/, '')
    if (/(?:^|[;&|(])\s*mv\s+-[a-z]|remount\s+rw|(?:cp|mv|rm|dd)\b.*\s\/system\//i.test(code))
      throw new Error(`${path}:${i + 1} uses an unsupported KitKat move or system write`)
    const cmd = code.match(forbidden)?.[1]
    if (cmd) throw new Error(`${path}:${i + 1} uses ${cmd}, unavailable on Gen5W KitKat`)
  }
  return Buffer.from(script)
}

export function launcherArchives(version: string, apk: Buffer, service: Buffer, mapDirectory?: string) {
  if (!unzipSync(service)['classes.dex']) throw new Error('Missing classes.dex in HomeSwitcher')
  let meta = sourceText('android/nemesis/NEMESIS.data.in').replaceAll('@PACKAGE_VERSION@', version)
  const extras = mapDirectory ? mapDistribution(mapDirectory) : {}
  if (mapDirectory) {
    if (!meta.includes('[patch.1]') || !meta.includes('pack=files/porter'))
      throw new Error('Missing Android Auto map descriptor')
  } else {
    meta = meta
      .replace('OEM + Android Auto live maps', 'OEM live maps')
      .replace(/^type=application,service,patch$/m, 'type=application,service')
      .replace(/\n\[patch\.1\][^]*?(?=\n\[|$)/, '')
    if (/^\[patch\./im.test(meta)) throw new Error('Unexpected patch descriptor in standalone package')
  }
  for (const field of [
    'version=1.3',
    'id=gen5w.launcher',
    mapDirectory ? 'type=application,service,patch' : 'type=application,service',
    `package-version=${version}`,
    'name=Gen5W Theme Launcher',
    'short-desc="Themed Homescreen Replacement"',
    'favicon=icon.png',
    'postuninstall=scripts/postuninstall.sh',
  ]) {
    if (!meta.split('\n').includes(field)) throw new Error(`NEMESIS.data missing ${field}`)
  }
  if (/^depends=|hmgapi/im.test(meta)) throw new Error('Launcher must remain standalone')
  const inner = zipSync({
    ...extras,
    'app/Gen5WLauncher.apk': apk,
    'NEMESIS.data': Buffer.from(meta),
    'icon.png': readFileSync('android/nemesis/icon.png'),
    'scripts/postinstall.sh': shellScript('android/nemesis/scripts/postinstall.sh'),
    'scripts/postuninstall.sh': shellScript('android/nemesis/scripts/postuninstall.sh'),
    'scripts/preinstall.sh': shellScript('android/nemesis/scripts/preinstall.sh'),
    'scripts/preuninstall.sh': shellScript('android/nemesis/scripts/preuninstall.sh'),
    'svc/home-switcher.jar': service,
    'svc/home-switcher.sh': shellScript('android/nemesis/svc/home-switcher.sh'),
  })
  const readme = sourceText('android/nemesis/README.txt')
    .replace(
      '@MAP_NOTE@',
      mapDirectory
        ? 'Reboot when prompted by NEMESIS to activate the optional Android Auto Home Map on supported units.'
        : 'This package supports the built-in car map. Android Auto Home Map settings require the optional LivePatch, which this package omits.',
    )
    .replaceAll('@NAME@', 'Gen5W Theme Launcher')
    .replaceAll('@VERSION@', version)
    .replaceAll('@PACKAGE_ID@', 'gen5w.launcher')
  const usb = zipSync({
    'NEMESIS.data': Buffer.from('[nemesis]\nversion=1.0\ntype=install\npath=packages/gen5w.launcher.zip\n'),
    'packages/gen5w.launcher.zip': inner,
    'README.txt': Buffer.from(readme),
  })
  return { inner, usb }
}
