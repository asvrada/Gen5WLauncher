import childProcess from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync } from 'fflate'

function validateLibrary(path: string, bytes: Buffer) {
  if (bytes.length < 52 || bytes.toString('hex', 0, 7) !== '7f454c46010101')
    throw Error('Expected an ELF32 little-endian libaamap.so')
  let elf: string
  try {
    elf = childProcess.execFileSync(
      process.env.GEN5W_READELF || 'llvm-readelf',
      ['--wide', '--file-header', '--dynamic', '--program-headers', '--dyn-syms', path],
      { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, windowsHide: true },
    )
  } catch (cause) {
    throw Error('Cannot inspect libaamap.so. Set GEN5W_READELF to the NDK llvm-readelf executable.', {
      cause,
    })
  }
  const needed = Array.from(elf.matchAll(/\(NEEDED\)[^\n]*\[([^\]]+)\]/g), (m) => m[1]).sort()
  if (
    !/Class:\s+ELF32\b/.test(elf) ||
    !/Machine:\s+ARM\b/.test(elf) ||
    !/Type:\s+DYN\b/.test(elf) ||
    !/\(HASH\)/.test(elf) ||
    /\(GNU_HASH\)|GNU_RELRO/.test(elf) ||
    !/\(SONAME\)[^\n]*\[libaamap\.so\]/.test(elf) ||
    needed.join(',') !== 'libc.so,libdl.so'
  )
    throw Error('Incompatible libaamap.so. Expected the Gen5W ARM KitKat shared library.')
  const allowed = new Set(['malloc', 'free', 'memcpy', 'mprotect', 'dlopen', 'dlsym'])
  const exported = []
  for (const line of elf.split('\n')) {
    const fields = line.trim().split(/\s+/)
    if (!/^\d+:$/.test(fields[0]) || fields.length < 8) continue
    const [, , , , bind, visibility, index, symbol] = fields
    if (index === 'UND') {
      if (!allowed.has(symbol)) throw Error('Unsupported libaamap.so import: ' + symbol)
    } else if (bind === 'GLOBAL' && visibility === 'DEFAULT') exported.push(symbol)
  }
  const prefix = 'Java_com_google_android_projection_protocol_HomeMap_'
  if (exported.sort().join(',') !== prefix + 'announce,' + prefix + 'look')
    throw Error('Unexpected libaamap.so exports')
}

export function mapDistribution(dir: string) {
  const extras: Record<string, Buffer> = {}
  for (const name of [
    'libaamap.so',
    'porter/fp/HKMC_GPM.zip',
    'porter/fp/HKMC_GPM.ids',
    'porter/delta/HKMC_GPM.delta',
    'porter/ref/HKMC_GPM.res',
  ]) {
    const path = join(dir, name)
    const bytes = readFileSync(path)
    if (!bytes.length) throw Error('Empty map file: ' + name)
    if (name === 'libaamap.so') validateLibrary(path, bytes)
    if (name.endsWith('.zip')) {
      try {
        const entries = Object.values(unzipSync(bytes))
        if (!entries.some((entry) => entry.length)) throw Error('Empty fingerprint archive')
        const opcode =
          /^\s+(?:invoke-|iget|iput|sget|sput|const-string|move-result|return-|if-(?:eq|ne|lt|ge|gt|le)|goto\b)/m
        if (entries.some((entry) => opcode.test(new TextDecoder().decode(entry))))
          throw Error('Fingerprint archive contains OEM bytecode')
      } catch (cause) {
        throw Error('Invalid HKMC_GPM.zip fingerprint archive', { cause })
      }
    }
    extras['files/' + name] = bytes
  }
  return extras
}
