import { createHash, randomBytes } from 'node:crypto'
import { verifyPassword } from './password.js'

export const maxAuthBodyBytes = 4096
const sessionLifetime = 60 * 60 * 24 * 7
const loginWindow = 60 * 15
const maxAttempts = 10

export interface AuthStore {
  recordLoginAttempt(key: string, windowEnd: number): Promise<number>
  createSession(tokenHash: string, expiresAt: number): Promise<void>
  getSessionExpiration(tokenHash: string): Promise<number | undefined>
  deleteSession(tokenHash: string): Promise<void>
}

interface AuthOptions {
  store: AuthStore
  origin: string
  secure: boolean
  getPasswordHash(): Promise<string | undefined>
}

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export function json(body: object, status = 200, headers?: HeadersInit) {
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Cache-Control', 'no-store')
  return Response.json(body, { status, headers: responseHeaders })
}

export function createAuthHandler({ store, origin, secure, getPasswordHash }: AuthOptions) {
  const cookieName = secure ? '__Host-dtp-mix-session' : 'dtp-mix-session'

  function cookie(token: string, maxAge: number) {
    return `${cookieName}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
  }

  function readSession(request: Request) {
    const cookies = request.headers.get('Cookie')?.split(';') ?? []
    const value = cookies.map((item) => item.trim()).find((item) => item.startsWith(`${cookieName}=`))
    const token = value?.slice(cookieName.length + 1)
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? hash(token) : undefined
  }

  async function isAdmin(request: Request) {
    const existing = readSession(request)
    const expiresAt = existing ? await store.getSessionExpiration(existing) : undefined
    return typeof expiresAt === 'number' && expiresAt > Math.floor(Date.now() / 1000)
  }

  async function handle(request: Request, sourceIp: string) {
    const route = `${request.method} ${new URL(request.url).pathname}`
    const now = Math.floor(Date.now() / 1000)
    if (route === 'GET /api/auth/session') {
      if (!await isAdmin(request)) return json({ authenticated: false }, 401)
      return json({ authenticated: true })
    }
    if (route !== 'POST /api/auth/login' && route !== 'POST /api/auth/logout') {
      return json({ message: 'Not found.' }, 404)
    }
    if (request.headers.get('Origin') !== origin) return json({ message: 'Request origin is not allowed.' }, 403)

    if (route === 'POST /api/auth/logout') {
      const existing = readSession(request)
      if (existing) await store.deleteSession(existing)
      return json({ authenticated: false }, 200, { 'Set-Cookie': cookie('', 0) })
    }

    if (request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      return json({ message: 'Expected a JSON request.' }, 415)
    }
    const text = await request.text()
    if (Buffer.byteLength(text) > maxAuthBodyBytes) return json({ message: 'Request is too large.' }, 413)
    let body: { password?: unknown } | null
    try {
      body = JSON.parse(text)
    } catch {
      return json({ message: 'Invalid JSON request.' }, 400)
    }
    if (typeof body?.password !== 'string' || body.password.length < 1 || body.password.length > 256) {
      return json({ message: 'Enter your admin password.' }, 400)
    }

    const encoded = await getPasswordHash()
    if (!encoded) return json({ message: 'Admin sign-in is not configured.' }, 503)
    const windowEnd = (Math.floor(now / loginWindow) + 1) * loginWindow
    const attempts = await store.recordLoginAttempt(hash(sourceIp), windowEnd)
    if (attempts > maxAttempts) {
      return json({ message: 'Too many sign-in attempts. Try again later.' }, 429, { 'Retry-After': String(windowEnd - now) })
    }
    if (!await verifyPassword(body.password, encoded)) return json({ message: 'Incorrect password.' }, 401)

    const token = randomBytes(32).toString('base64url')
    const previous = readSession(request)
    if (previous) await store.deleteSession(previous)
    await store.createSession(hash(token), now + sessionLifetime)
    return json({ authenticated: true }, 200, { 'Set-Cookie': cookie(token, sessionLifetime) })
  }

  return { handle, isAdmin }
}
