import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs'
import { mkdtemp, open, unlink } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { jsonSnapshot } from './local-persist.js'
import { grantSeconds } from './media.js'
import type { MediaStore, StoredAudio } from './media.js'

interface LocalAudio extends StoredAudio { path: string; contentType: string }

function byteRange(header: string | undefined, size: number) {
  if (!header) return { start: 0, end: size - 1, partial: false }
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || (!match[1] && !match[2])) return
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (Number.isSafeInteger(start) && start >= 0 && start <= end) return { start, end, partial: true }
}

interface MediaIndex {
  versions: { version: string; size: number; contentType: string }[]
  objects: Record<string, string>
}

/**
 * Local stand-in for S3. With `persistDir`, files and the key index survive
 * restarts; without it, a temp folder is used and removed on exit (tests).
 */
export async function createLocalMedia(persistDir?: string) {
  let folder: string
  if (persistDir) {
    folder = join(persistDir, 'files')
    mkdirSync(folder, { recursive: true })
  } else {
    folder = await mkdtemp(join(tmpdir(), 'dtp-mix-media-'))
    process.once('exit', () => rmSync(folder, { recursive: true, force: true }))
  }
  const index = jsonSnapshot<MediaIndex>(persistDir && join(persistDir, 'index.json'), { versions: [], objects: {} })
  const grants = new Map<string, { key: string; bytes: number; until: number }>()
  const versions = new Map<string, LocalAudio>()
  const objects = new Map<string, LocalAudio>()
  for (const entry of index.initial.versions) {
    const path = join(folder, entry.version)
    if (existsSync(path)) versions.set(entry.version, { ...entry, path })
  }
  for (const [key, version] of Object.entries(index.initial.objects)) {
    const object = versions.get(version)
    if (object) objects.set(key, object)
  }
  const save = () => index.save({
    versions: [...versions.values()].map(({ version, size, contentType }) => ({ version, size, contentType })),
    objects: Object.fromEntries([...objects].map(([key, object]) => [key, object.version])),
  })

  const store: MediaStore = {
    async grant(key, bytes) {
      const token = randomUUID()
      grants.set(token, { key, bytes, until: Date.now() + grantSeconds * 1000 })
      return { method: 'PUT', url: `/__local/upload/${token}` }
    },
    async head(key) { return objects.get(key) },
    async read(_key, version, offset, bytes) {
      const object = versions.get(version)
      if (!object) throw new Error('Local media version is unavailable')
      const source = await open(object.path, 'r')
      try {
        const buffer = Buffer.alloc(bytes)
        const result = await source.read(buffer, 0, bytes, offset)
        return buffer.subarray(0, result.bytesRead)
      } finally {
        await source.close()
      }
    },
    async copy(source, version, destination, contentType) {
      const object = version ? versions.get(version) : objects.get(source)
      if (!object) throw new Error('Local media version is unavailable')
      objects.set(destination, object)
      object.contentType = contentType
      save()
    },
    async put(key, bytes, contentType) {
      const version = randomUUID()
      const path = join(folder, version)
      await writeFile(path, bytes)
      const object = { version, path, size: bytes.length, contentType }
      versions.set(version, object)
      objects.set(key, object)
      save()
    },
    async remove(key) {
      objects.delete(key)
      save()
    },
    async invalidate() {},
  }

  async function writeFile(path: string, bytes: Uint8Array) {
    const handle = await open(path, 'w')
    try { await handle.write(bytes) } finally { await handle.close() }
  }

  async function put(uploadToken: string, incoming: IncomingMessage, outgoing: ServerResponse) {
    const grant = grants.get(uploadToken)
    if (!grant || grant.until <= Date.now()) {
      incoming.resume()
      outgoing.writeHead(403).end('Upload authorization expired.')
      return
    }
    const version = randomUUID()
    const path = join(folder, version)
    let size = 0
    const count = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length
        if (size > grant.bytes) callback(new Error('Too many upload bytes'))
        else callback(null, chunk)
      },
    })
    try {
      await pipeline(incoming, count, createWriteStream(path))
      if (size !== grant.bytes) {
        await unlink(path)
        outgoing.writeHead(400).end('Uploaded size did not match.')
        return
      }
      const contentType = incoming.headers['content-type'] ?? 'application/octet-stream'
      const object = { version, path, size, contentType }
      versions.set(version, object)
      objects.set(grant.key, object)
      save()
      outgoing.writeHead(204).end()
    } catch (error) {
      await unlink(path).catch(() => undefined)
      if (!outgoing.destroyed) throw error
    }
  }

  async function serve(path: string, incoming: IncomingMessage, outgoing: ServerResponse) {
    const object = objects.get(`public${path}`)
    if (!object) {
      outgoing.writeHead(404).end()
      return
    }
    const range = byteRange(incoming.headers.range, object.size)
    if (!range) {
      outgoing.writeHead(416, { 'Content-Range': `bytes */${object.size}` }).end()
      return
    }
    const headers: Record<string, string | number> = {
      'Accept-Ranges': 'bytes', 'Content-Type': object.contentType, 'Content-Length': range.end - range.start + 1,
    }
    if (range.partial) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${object.size}`
    outgoing.writeHead(range.partial ? 206 : 200, headers)
    if (incoming.method === 'HEAD') outgoing.end()
    else await pipeline(createReadStream(object.path, { start: range.start, end: range.end }), outgoing)
  }

  return { store, put, serve }
}
