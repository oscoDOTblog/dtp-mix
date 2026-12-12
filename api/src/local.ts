import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuthHandler } from './auth.js'
import type { AuthStore } from './auth.js'
import { createCatalogHandler } from './catalog.js'
import { maxCatalogBodyBytes } from './catalog-input.js'
import { createLocalCatalog } from './local-catalog.js'
import { createLocalMedia } from './local-media.js'
import { jsonSnapshot } from './local-persist.js'

const origin = new URL(process.env.DTP_MIX_ORIGIN ?? 'http://localhost:5173').origin
const port = Number(process.env.DTP_MIX_API_PORT ?? 4180)
// Local data survives restarts in api/.local-data (git-ignored); delete it to reset.
// DTP_MIX_EPHEMERAL=1 keeps everything in memory/temp (used by the e2e tests).
const dataDir = process.env.DTP_MIX_EPHEMERAL === '1'
  ? undefined
  : resolve(process.env.DTP_MIX_DATA_DIR ?? fileURLToPath(new URL('../.local-data', import.meta.url)))

const sessionFile = jsonSnapshot<[string, number][]>(dataDir && join(dataDir, 'sessions.json'), [])
const sessions = new Map<string, number>(sessionFile.initial)
const saveSessions = () => sessionFile.save([...sessions])
const attempts = new Map<string, { count: number; expiresAt: number }>()

const store: AuthStore = {
  async recordLoginAttempt(key, windowEnd) {
    const recordKey = `${key}:${windowEnd}`
    const count = (attempts.get(recordKey)?.count ?? 0) + 1
    attempts.set(recordKey, { count, expiresAt: windowEnd })
    return count
  },
  async createSession(tokenHash, expiresAt) { sessions.set(tokenHash, expiresAt); saveSessions() },
  async getSessionExpiration(tokenHash) { return sessions.get(tokenHash) },
  async deleteSession(tokenHash) { sessions.delete(tokenHash); saveSessions() },
}

setInterval(() => {
  const now = Math.floor(Date.now() / 1000)
  for (const [key, expiresAt] of sessions) if (expiresAt <= now) sessions.delete(key)
  for (const [key, record] of attempts) if (record.expiresAt <= now) attempts.delete(key)
}, 60_000).unref()

const auth = createAuthHandler({
  store,
  origin,
  secure: false,
  async getPasswordHash() { return process.env.DTP_MIX_ADMIN_PASSWORD_HASH },
})
const media = await createLocalMedia(dataDir && join(dataDir, 'media'))
const catalog = createCatalogHandler({
  store: createLocalCatalog(dataDir && join(dataDir, 'catalog.json')), media: media.store, origin, isAdmin: auth.isAdmin,
  async enqueueUpload(id): Promise<void> {
    setImmediate(() => { void catalog.finalize(id).catch(console.error) })
  },
})

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url ?? '/', 'http://localhost')
    const upload = /^\/__local\/upload\/([a-f0-9-]+)$/.exec(url.pathname)
    if (incoming.method === 'PUT' && upload) return await media.put(upload[1], incoming, outgoing)
    if ((incoming.method === 'GET' || incoming.method === 'HEAD') && url.pathname.startsWith('/media/')) {
      return await media.serve(url.pathname, incoming, outgoing)
    }
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of incoming.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length
      if (bytes > maxCatalogBodyBytes) {
        incoming.resume()
        outgoing.writeHead(413, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        outgoing.end(JSON.stringify({ message: 'Request is too large.' }))
        return
      }
      chunks.push(chunk)
    }
    const headers = new Headers()
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    }
    const request = new Request(url, {
      method: incoming.method,
      headers,
      body: bytes ? Buffer.concat(chunks).toString('utf8') : undefined,
    })
    const response = url.pathname.startsWith('/api/auth/')
      ? await auth.handle(request, incoming.socket.remoteAddress ?? 'local')
      : await catalog.handle(request)
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    outgoing.end(await response.text())
  } catch (error) {
    if (outgoing.destroyed) return
    if (outgoing.headersSent) {
      outgoing.destroy()
      return
    }
    console.error(error)
    outgoing.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    outgoing.end(JSON.stringify({ message: 'DTP Mix API unavailable.' }))
  }
}).listen(port, '127.0.0.1', () => console.log(`Admin API listening at http://127.0.0.1:${port}`))
