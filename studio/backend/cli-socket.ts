import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Socket } from 'node:net'
import { join } from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'

const cliRoutes = new Set([
  'GET /api/packs',
  'POST /api/packs',
  'GET /api/packs/:key',
  'PUT /api/packs/:key',
  'POST /api/packs/:key/asset',
  'POST /api/packs/import',
  'POST /api/packs/validate',
  'POST /api/packs/usb',
])

// Treat new non-GET routes as writes until explicitly allowed in read-only mode.
const readOnlyRoutes = new Set([
  'PUT /api/settings/cli',
  'PUT /api/settings/android',
  'POST /api/android-preview',
  'POST /api/packs/open',
  'POST /api/packs/:key/open-folder',
  'POST /api/packs/:key/export',
  'POST /api/packs/usb',
  'POST /api/packs/validate',
  'POST /api/store/auth/:action',
])

function socketPath(token: string) {
  const id = createHash('sha256').update(token).digest('hex')
  return process.platform === 'win32' ? '\\\\.\\pipe\\gen5w-' + id : '/tmp/gen5w-' + id + '.sock'
}

export function cliConnection(profile: string) {
  const token = readFileSync(join(profile, 'cli.token'), 'utf8')
  return { socketPath: socketPath(token), token }
}

export async function registerCli(
  studio: FastifyInstance,
  profile: string,
  projectChanged?: (key: string) => void,
) {
  const file = join(profile, 'cli.token')
  const server = studio.server
  let token: string | undefined
  let changing = false

  const writes = new Set<FastifyRequest>()
  studio.addHook('onRequest', async (req, reply) => {
    const route = req.method + ' ' + req.routeOptions.url
    const cli = req.raw.socket instanceof Socket
    if (cli && (!token || req.headers['x-studio-token'] !== token || !cliRoutes.has(route)))
      return reply.code(403).send({ error: 'Forbidden' })
    if (req.method === 'GET' || req.method === 'HEAD' || readOnlyRoutes.has(route)) return
    if (!cli && (token || changing))
      return reply
        .code(403)
        .send({ error: 'Studio is read-only while CLI access is enabled. Turn it off in Settings to edit.' })
    writes.add(req)
  })

  // A folder prompt or media conversion can keep a write pending across a settings change.
  studio.addHook('onSend', async (req, _reply, payload) => {
    writes.delete(req)
    return payload
  })
  studio.addHook('onRequestAbort', async (req) => {
    writes.delete(req)
  })

  studio.addHook('preSerialization', async (req, reply, payload) => {
    if (req.raw.socket instanceof Socket && reply.statusCode === 200) {
      const route = req.method + ' ' + req.routeOptions.url
      if (route === 'PUT /api/packs/:key' || route === 'POST /api/packs/:key/asset')
        projectChanged?.((req.params as { key: string }).key)
    }
    return payload
  })

  function stop() {
    token = undefined
    if (server.listening) {
      server.close()
      server.closeAllConnections()
    }
    rmSync(file, { force: true })
  }

  async function start() {
    const next = randomUUID()
    server.listen(socketPath(next))
    await once(server, 'listening')
    writeFileSync(file, next, { mode: 0o600, flag: 'wx' })
    token = next
  }

  studio.addHook('onClose', async () => stop())
  const status = () => ({ enabled: !!token })
  studio.get('/api/settings/cli', async () => status())
  studio.put<{ Body: { enabled: boolean } }>('/api/settings/cli', async (req, reply) => {
    const enabled = req.body?.enabled
    if (typeof enabled !== 'boolean') throw Error('Expected a CLI access setting.')
    if (changing) return reply.code(409).send({ error: 'CLI access is changing. Try again.' })
    if (writes.size)
      return reply
        .code(409)
        .send({ error: 'Wait for the current project operation to finish before changing CLI access.' })
    changing = true
    try {
      if (!enabled) stop()
      else if (!token) await start()
      return status()
    } catch (error) {
      if (enabled) stop()
      throw error
    } finally {
      changing = false
    }
  })

  await studio.ready()
  rmSync(file, { force: true })
}
