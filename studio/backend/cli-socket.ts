import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Socket } from 'node:net'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'

const routes = new Set([
  'GET /api/packs',
  'POST /api/packs',
  'GET /api/packs/:key',
  'PUT /api/packs/:key',
  'POST /api/packs/:key/asset',
  'POST /api/packs/import',
  'POST /api/packs/validate',
  'POST /api/packs/usb',
])

function socketPath(token: string) {
  const id = createHash('sha256').update(token).digest('hex')
  return process.platform === 'win32' ? '\\\\.\\pipe\\gen5w-' + id : '/tmp/gen5w-' + id + '.sock'
}

export function cliConnection(profile: string) {
  const token = readFileSync(join(profile, 'cli.token'), 'utf8')
  return { socketPath: socketPath(token), token }
}

export async function listenForCli(studio: FastifyInstance, profile: string) {
  const token = randomUUID()
  const file = join(profile, 'cli.token')
  studio.addHook('onRequest', async (req, reply) => {
    if (!(req.raw.socket instanceof Socket)) return
    if (req.headers['x-studio-token'] !== token || !routes.has(req.method + ' ' + req.routeOptions.url))
      return reply.code(403).send({ error: 'Forbidden' })
  })
  studio.addHook('onClose', async () => rmSync(file, { force: true }))
  await studio.listen({ path: socketPath(token) })
  rmSync(file, { force: true })
  writeFileSync(file, token, { mode: 0o600, flag: 'wx' })
}
