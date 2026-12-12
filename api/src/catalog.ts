import { randomUUID } from 'node:crypto'
import { defaultProfile, defaultSettings } from '@dtp-mix/shared'
import type { AdminTrack, ArtistProfile, NewUpload, PublicSiteSettings, PublishedTrack, UploadGrant, UploadProgress } from '@dtp-mix/shared'
import { json } from './auth.js'
import { CatalogInputError, parseProfile, parseSettings, parseUpload, readFields } from './catalog-input.js'
import { publicAudioPath, stagingKey } from './media.js'
import type { MediaStore } from './media.js'
import { inspectMp3 } from './mp3.js'

export interface PreparedAudio {
  version: string
  durationSeconds: number
  bitrate: number
}

export interface TrackRecord extends AdminTrack {
  bitrate: number
  originalKey: string
}

export interface UploadRecord {
  id: string
  trackId: string
  artist: string
  metadata: NewUpload
  expiresAt: number
  prepared?: PreparedAudio
  completed?: AdminTrack
}

export interface CatalogStore {
  getProfile(): Promise<ArtistProfile | undefined>
  saveProfile(profile: ArtistProfile): Promise<void>
  getSettings(): Promise<PublicSiteSettings | undefined>
  saveSettings(settings: PublicSiteSettings): Promise<void>
  listTracks(): Promise<TrackRecord[]>
  getTrack(slug: string): Promise<TrackRecord | undefined>
  createUpload(upload: UploadRecord): Promise<void>
  getUpload(id: string): Promise<UploadRecord | undefined>
  prepareUpload(id: string, prepared: PreparedAudio): Promise<boolean>
  commitUpload(id: string, track: TrackRecord, summary: AdminTrack): Promise<boolean>
  cancelUpload(id: string): Promise<boolean>
}

function trackSummary(track: TrackRecord): AdminTrack {
  const { id, slug, artist, title, genre, description, type, status, allowDownload,
    createdAt, publishedAt, fileSizeBytes, durationSeconds } = track
  return { id, slug, artist, title, genre, description, type, status, allowDownload,
    createdAt, publishedAt, fileSizeBytes, durationSeconds }
}

function publicTrack(track: TrackRecord): PublishedTrack | undefined {
  if (track.status !== 'published' || !track.publishedAt) return
  const { id, slug, title, artist, description, genre, type, durationSeconds, publishedAt } = track
  const audioUrl = publicAudioPath(id)
  return { id, slug, title, artist, description, genre, type, durationSeconds, publishedAt, audioUrl,
    downloadUrl: track.allowDownload ? audioUrl : undefined }
}

function trackSlug(title: string, id: string) {
  const name = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 64).replace(/^-+|-+$/g, '')
  return `${name || 'track'}-${id.replace(/-/g, '').slice(0, 12)}`
}

interface CatalogOptions {
  store: CatalogStore
  media: MediaStore
  origin: string
  isAdmin(request: Request): Promise<boolean>
  enqueueUpload(id: string): Promise<void>
}

export function createCatalogHandler({ store, media, origin, isAdmin, enqueueUpload }: CatalogOptions) {
  const getProfile = async () => await store.getProfile() ?? defaultProfile
  const getSettings = async () => await store.getSettings() ?? defaultSettings
  const nowSeconds = () => Math.floor(Date.now() / 1000)

  async function startUpload(request: Request) {
    const metadata = parseUpload(await readFields(request))
    const upload: UploadRecord = {
      id: randomUUID(),
      trackId: randomUUID(),
      artist: (await getProfile()).artistName,
      metadata,
      expiresAt: nowSeconds() + 86400,
    }
    const target = await media.grant(upload.id, metadata.fileSizeBytes)
    await store.createUpload(upload)
    return json({ id: upload.id, target } satisfies UploadGrant, 201)
  }

  function completion(track: AdminTrack) {
    return json({ state: 'complete', track } satisfies UploadProgress)
  }

  async function requestCompletion(id: string) {
    let upload = await store.getUpload(id)
    if (upload?.completed) return completion(upload.completed)
    if (!upload || upload.expiresAt <= nowSeconds()) throw new CatalogInputError('This upload has expired.', 404)
    const source = stagingKey(id)
    if (!upload.prepared) {
      const object = await media.head(source)
      if (!object) throw new CatalogInputError('Audio has not reached storage. Retry the upload.', 409)
      if (object.size !== upload.metadata.fileSizeBytes) throw new CatalogInputError('The uploaded audio size does not match.', 422)
      const info = await inspectMp3(media, source, object)
      if (!info) throw new CatalogInputError('The uploaded file is not a readable MP3.', 422)
      const prepared: PreparedAudio = {
        version: object.version,
        bitrate: info.bitrate,
        durationSeconds: upload.metadata.durationSeconds ?? info.duration ?? info.estimatedDuration,
      }
      if (await store.prepareUpload(id, prepared)) upload.prepared = prepared
      else upload = await store.getUpload(id)
    }
    if (upload?.completed) return completion(upload.completed)
    if (!upload?.prepared) throw new CatalogInputError('This upload is no longer pending.', 409)
    await enqueueUpload(id)
    return json({ state: 'processing' } satisfies UploadProgress, 202)
  }

  async function finalize(id: string) {
    const upload = await store.getUpload(id)
    if (!upload?.prepared || upload.completed || upload.expiresAt <= nowSeconds()) return
    const source = stagingKey(id)
    const { metadata, trackId, artist, prepared } = upload
    const track: TrackRecord = {
      ...metadata,
      id: trackId,
      artist,
      slug: trackSlug(metadata.title, trackId),
      createdAt: new Date().toISOString(),
      durationSeconds: prepared.durationSeconds,
      bitrate: prepared.bitrate,
      originalKey: `private/tracks/${trackId}/audio-v1.mp3`,
    }
    await media.copy(source, prepared.version, track.originalKey)
    if (track.status === 'published') {
      await media.copy(source, prepared.version, `public${publicAudioPath(trackId)}`)
      track.publishedAt = new Date().toISOString()
    }
    if (!await store.commitUpload(id, track, trackSummary(track)) && !(await store.getUpload(id))?.completed) {
      throw new Error(`Unable to commit upload ${id}`)
    }
  }

  async function handle(request: Request) {
    try {
      const path = new URL(request.url).pathname
      const { method } = request
      if (method === 'GET') {
        if (path === '/api/profile') return json(await getProfile())
        if (path === '/api/settings/public') return json(await getSettings())
        if (path === '/api/tracks') {
          const tracks = (await store.listTracks()).flatMap((track) => publicTrack(track) ?? [])
          return json(tracks)
        }
        const slug = /^\/api\/tracks\/([a-zA-Z0-9_-]+)$/.exec(path)?.[1]
        if (slug) {
          const track = await store.getTrack(slug)
          const published = track && publicTrack(track)
          return published ? json(published) : json({ message: 'Track not found.' }, 404)
        }
      }
      if (!path.startsWith('/api/admin/')) return json({ message: 'Not found.' }, 404)
      if (method !== 'GET' && request.headers.get('Origin') !== origin) {
        return json({ message: 'Request origin is not allowed.' }, 403)
      }
      if (!await isAdmin(request)) return json({ message: 'Sign in to manage DTP Mix.' }, 401)

      if (method === 'GET' && path === '/api/admin/profile') return json(await getProfile())
      if (method === 'GET' && path === '/api/admin/settings') return json(await getSettings())
      if (method === 'PUT' && path === '/api/admin/profile') {
        const profile = parseProfile(await readFields(request))
        await store.saveProfile(profile)
        return json(profile)
      }
      if (method === 'PUT' && path === '/api/admin/settings') {
        const settings = parseSettings(await readFields(request))
        await store.saveSettings(settings)
        return json(settings)
      }
      if (method === 'GET' && path === '/api/admin/tracks') return json((await store.listTracks()).map(trackSummary))
      if (method === 'POST' && path === '/api/admin/uploads') return await startUpload(request)
      const statusId = /^\/api\/admin\/uploads\/([a-f0-9-]{36})$/.exec(path)?.[1]
      if (method === 'GET' && statusId) {
        const pending = await store.getUpload(statusId)
        if (pending?.completed) return completion(pending.completed)
        if (!pending || pending.expiresAt <= nowSeconds()) throw new CatalogInputError('This upload has expired.', 404)
        if (!pending.prepared) throw new CatalogInputError('This upload is not ready to be saved.', 409)
        return json({ state: 'processing' } satisfies UploadProgress, 202)
      }
      const upload = /^\/api\/admin\/uploads\/([a-f0-9-]{36})\/(complete|cancel)$/.exec(path)
      if (method === 'POST' && upload) {
        if (upload[2] === 'complete') return await requestCompletion(upload[1])
        if (!await store.cancelUpload(upload[1])) throw new CatalogInputError('This upload is already being finalized.', 409)
        return json({ cancelled: true })
      }
      return json({ message: 'Not found.' }, 404)
    } catch (error) {
      if (error instanceof CatalogInputError) return json({ message: error.message }, error.status)
      throw error
    }
  }

  return { handle, finalize }
}
