import { createServer } from 'node:http'
import { createAuthHandler } from './auth.js'
import type { AuthStore } from './auth.js'
import { createCatalogHandler } from './catalog.js'
import { maxCatalogBodyBytes } from './catalog-input.js'
import { createLocalCatalog } from './local-catalog.js'
import { createLocalMedia } from './local-media.js'

const sessions = new Map<string, number>()
const attempts = new Map<string, { count: number; expiresAt: number }>()
const origin = new URL(process.env.DTP_MIX_ORIGIN ?? 'http://localhost:5173').origin
const port = Number(process.env.DTP_MIX_API_PORT ?? 4180)

const store: AuthStore = {
  async recordLoginAttempt(key, windowEnd) {
    const recordKey = `${key}:${windowEnd}`
    const count = (attempts.get(recordKey)?.count ?? 0) + 1
    attempts.set(recordKey, { count, expiresAt: windowEnd })
    return count
  },
  async createSession(tokenHash, expiresAt) { sessions.set(tokenHash, expiresAt) },
  async getSessionExpiration(tokenHash) { return sessions.get(tokenHash) },
  async deleteSession(tokenHash) { sessions.delete(tokenHash) },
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
const media = await createLocalMedia()
const catalog = createCatalogHandler({
  store: createLocalCatalog(), media: media.store, origin, isAdmin: auth.isAdmin,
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
