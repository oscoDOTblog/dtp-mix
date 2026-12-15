import { randomUUID } from 'node:crypto'
import { defaultProfile, defaultSettings } from '@dtp-mix/shared'
import type { AdminTrack, ArtistProfile, NewUpload, PublicSiteSettings, PublishedTrack, TrackMetadata, UploadGrant, UploadProgress } from '@dtp-mix/shared'
import { json } from './auth.js'
import { CatalogInputError, parseImageGrant, parseImagePurpose, parseOrder, parseProfile, parseSettings, parseTrackMetadata, parseUpload, readFields } from './catalog-input.js'
import { mediaUrl, publicAudioPath, publishedKey, stagingKey } from './media.js'
import type { MediaStore } from './media.js'
import { detectImage } from './images.js'
import { extractEmbeddedArt } from './id3.js'
import { inspectMp3 } from './mp3.js'
import { waveformPeaks } from './waveform.js'

export interface PreparedAudio {
  version: string
  durationSeconds: number
  bitrate: number
  sizeBytes: number
}

export interface ArtworkUpload {
  stagedVersion: string
  path: string
}

export interface TrackRecord extends AdminTrack {
  bitrate: number
  originalKey: string
  artworkKey?: string
  waveformKey?: string
  sortOrder?: number
}

export interface UploadRecord {
  id: string
  trackId: string
  artist: string
  metadata: NewUpload
  expiresAt: number
  prepared?: PreparedAudio
  artwork?: ArtworkUpload
  completed?: AdminTrack
}

export interface CatalogStore {
  getProfile(): Promise<ArtistProfile | undefined>
  saveProfile(profile: ArtistProfile): Promise<void>
  getSettings(): Promise<PublicSiteSettings | undefined>
  saveSettings(settings: PublicSiteSettings): Promise<void>
  listTracks(): Promise<TrackRecord[]>
  getTrack(slug: string): Promise<TrackRecord | undefined>
  getTrackById(id: string): Promise<TrackRecord | undefined>
  saveTrack(track: TrackRecord): Promise<void>
  deleteTrack(id: string, slug: string): Promise<boolean>
  setTrackOrder(ids: string[]): Promise<void>
  nextImageVersion(): Promise<number>
  saveArtwork(id: string, artwork: ArtworkUpload): Promise<boolean>
  saveWaveform(trackId: string, waveformKey: string): Promise<void>
  createUpload(upload: UploadRecord): Promise<void>
  getUpload(id: string): Promise<UploadRecord | undefined>
  prepareUpload(id: string, prepared: PreparedAudio): Promise<boolean>
  commitUpload(id: string, track: TrackRecord, summary: AdminTrack): Promise<boolean>
  cancelUpload(id: string): Promise<boolean>
}

function trackSummary(track: TrackRecord): AdminTrack {
  const { id, slug, artist, title, genre, description, type, status, allowDownload, featuredArtists,
    createdAt, publishedAt, fileSizeBytes, durationSeconds } = track
  return { id, slug, artist, title, genre, description, type, status, allowDownload, featuredArtists,
    createdAt, publishedAt, fileSizeBytes, durationSeconds,
    artworkUrl: track.artworkKey?.startsWith('public/') ? mediaUrl(track.artworkKey) : undefined }
}

function publicTrack(track: TrackRecord): PublishedTrack | undefined {
  if (track.status !== 'published' || !track.publishedAt) return
  const { id, slug, title, artist, description, genre, type, durationSeconds, publishedAt, featuredArtists } = track
  const audioUrl = publicAudioPath(id)
  return { id, slug, title, artist, description, genre, type, durationSeconds, publishedAt, audioUrl,
    featuredArtists: featuredArtists || undefined,
    artworkUrl: track.artworkKey?.startsWith('public/') ? mediaUrl(track.artworkKey) : undefined,
    waveformUrl: track.waveformKey?.startsWith('public/') ? mediaUrl(track.waveformKey) : undefined,
    downloadUrl: track.allowDownload ? audioUrl : undefined }
}

function trackSlug(title: string, id: string) {
  const name = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 64).replace(/^-+|-+$/g, '')
  return `${name || 'track'}-${id.replace(/-/g, '').slice(0, 12)}`
}

// Admin-defined order first; tracks without a sort position fall back to newest first.
export function trackOrder(a: TrackRecord, b: TrackRecord) {
  const aOrder = a.sortOrder ?? Number.MAX_SAFE_INTEGER
  const bOrder = b.sortOrder ?? Number.MAX_SAFE_INTEGER
  return aOrder === bOrder ? b.createdAt.localeCompare(a.createdAt) : aOrder - bOrder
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
  const mediaSummaryUrl = (key: string) => mediaUrl(key)

  async function startUpload(request: Request) {
    const metadata = parseUpload(await readFields(request))
    const upload: UploadRecord = {
      id: randomUUID(),
      trackId: randomUUID(),
      artist: (await getProfile()).artistName,
      metadata,
      expiresAt: nowSeconds() + 86400,
    }
    const target = await media.grant(stagingKey(upload.id), metadata.fileSizeBytes, 'audio/mpeg')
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
        sizeBytes: object.size,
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
    await media.copy(source, prepared.version, track.originalKey, 'audio/mpeg')
    if (upload.artwork) {
      await media.copy(`staging/${id}/artwork`, upload.artwork.stagedVersion, upload.artwork.path, contentTypeFor(upload.artwork.path))
      track.artworkKey = upload.artwork.path
    } else {
      // No explicit artwork: fall back to cover art embedded in the MP3's ID3 tag.
      try {
        const embedded = await extractEmbeddedArt(media, source, { version: prepared.version, size: prepared.sizeBytes })
        if (embedded) {
          const version = await store.nextImageVersion()
          const prefix = track.status === 'published' ? 'public' : 'private'
          track.artworkKey = `${prefix}/media/tracks/${trackId}/artwork-v${version}.${embedded.ext}`
          await media.put(track.artworkKey, embedded.bytes, embedded.contentType)
        }
      } catch (error) {
        console.error(`Embedded artwork extraction for ${trackId} failed`, error)
      }
    }
    if (track.status === 'published') {
      await media.copy(source, prepared.version, `public${publicAudioPath(trackId)}`, 'audio/mpeg')
      track.publishedAt = new Date().toISOString()
    }
    if (!await store.commitUpload(id, track, trackSummary(track)) && !(await store.getUpload(id))?.completed) {
      throw new Error(`Unable to commit upload ${id}`)
    }
    // Waveforms arrive after the track is committed so publishing is never delayed.
    try {
      const waveformKey = track.status === 'published'
        ? `public/media/tracks/${trackId}/waveform-v1.json`
        : `private/tracks/${trackId}/waveform-v1.json`
      const peaks = await waveformPeaks(media, source, { version: prepared.version, size: prepared.sizeBytes })
      await media.put(waveformKey, new TextEncoder().encode(JSON.stringify(peaks)), 'application/json')
      await store.saveWaveform(trackId, waveformKey)
    } catch (error) {
      // The track stays usable; the player shows a plain timeline without peaks.
      console.error(`Waveform generation for ${trackId} failed`, error)
    }
  }

  function contentTypeFor(key: string) {
    if (key.endsWith('.png')) return 'image/png'
    if (key.endsWith('.webp')) return 'image/webp'
    if (key.endsWith('.json')) return 'application/json'
    return 'image/jpeg'
  }

  async function stagedImage(key: string) {
    const object = await media.head(key)
    if (!object) throw new CatalogInputError('Image has not reached storage. Retry the upload.', 409)
    if (object.size > 10_000_000) throw new CatalogInputError('Choose an image up to 10 MB.', 422)
    const image = detectImage(await media.read(key, object.version, 0, Math.min(16, object.size)))
    if (!image) throw new CatalogInputError('Images must be JPEG, PNG, or WebP.', 422)
    return { ...image, version: object.version }
  }

  async function saveTrackStatus(current: TrackRecord, metadata: TrackMetadata, artworkUploadId?: string) {
    const track = { ...current }
    const wasPublished = track.status === 'published'
    const becomesPublished = metadata.status === 'published'
    if (artworkUploadId) {
      const source = `staging/images/${artworkUploadId}/original`
      const image = await stagedImage(source)
      const version = await store.nextImageVersion()
      const prefix = becomesPublished ? 'public' : 'private'
      track.artworkKey = `${prefix}/media/tracks/${track.id}/artwork-v${version}.${image.ext}`
      await media.copy(source, image.version, track.artworkKey, image.contentType)
    }
    if (becomesPublished && !wasPublished) {
      await media.copy(track.originalKey, '', `public${publicAudioPath(track.id)}`, 'audio/mpeg')
      if (track.artworkKey && track.artworkKey.startsWith('private/')) {
        const publishedArtwork = publishedKey(track.artworkKey, track.id)
        await media.copy(track.artworkKey, '', publishedArtwork, contentTypeFor(publishedArtwork))
        track.artworkKey = publishedArtwork
      }
      if (track.waveformKey && track.waveformKey.startsWith('private/')) {
        const publishedWaveform = publishedKey(track.waveformKey, track.id)
        await media.copy(track.waveformKey, '', publishedWaveform, 'application/json')
        track.waveformKey = publishedWaveform
      }
      track.publishedAt = new Date().toISOString()
    } else if (!becomesPublished && wasPublished) {
      // Keep private copies of published-only media before removing public delivery.
      for (const field of ['artworkKey', 'waveformKey'] as const) {
        const key = track[field]
        if (key?.startsWith('public/')) {
          const privateKey = `private/media/tracks/${track.id}/${key.split('/').pop()!}`
          await media.copy(key, '', privateKey, contentTypeFor(privateKey))
          track[field] = privateKey
        }
      }
      await media.remove(`public${publicAudioPath(track.id)}`)
      await media.invalidate([`/media/tracks/${track.id}*`])
      track.publishedAt = undefined
    }
    Object.assign(track, { ...metadata, durationSeconds: track.durationSeconds })
    await store.saveTrack(track)
    return trackSummary(track)
  }

  async function deleteTrack(track: TrackRecord) {
    if (!await store.deleteTrack(track.id, track.slug)) {
      throw new CatalogInputError('Track not found.', 404)
    }
    await media.remove(track.originalKey)
    await media.remove(`public${publicAudioPath(track.id)}`)
    for (const key of [track.artworkKey, track.waveformKey]) if (key) await media.remove(key)
    await media.invalidate([`/media/tracks/${track.id}*`])
  }

  return {
    finalize,
    async handle(request: Request) {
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
        const uploadId = /^\/api\/admin\/uploads\/([a-f0-9-]{36})\/(artwork|artwork\/complete|complete|cancel)$/.exec(path)
        if (method === 'POST' && uploadId) {
          const [id, action] = [uploadId[1], uploadId[2]]
          if (action === 'complete') return await requestCompletion(id)
          if (action === 'cancel') {
            const pending = await store.getUpload(id)
            if (!await store.cancelUpload(id)) throw new CatalogInputError('This upload is already being finalized.', 409)
            await media.remove(`staging/${id}/artwork`).catch(() => undefined)
            if (pending?.artwork) await media.remove(pending.artwork.path).catch(() => undefined)
            return json({ cancelled: true })
          }
          // Artwork: grant, then verify the staged image and reserve its public name.
          const upload = await store.getUpload(id)
          if (!upload || upload.completed) throw new CatalogInputError('This upload is no longer pending.', 404)
          if (upload.prepared) throw new CatalogInputError('Save this track before uploading artwork.', 409)
          if (action === 'artwork') {
            const { fileSizeBytes, contentType } = parseImageGrant(await readFields(request))
            const target = await media.grant(`staging/${id}/artwork`, fileSizeBytes, contentType)
            return json({ target }, 201)
          }
          const object = await media.head(`staging/${id}/artwork`)
          if (!object) throw new CatalogInputError('Artwork has not reached storage. Retry the upload.', 409)
          if (object.size > 10_000_000) throw new CatalogInputError('Choose an image up to 10 MB.', 422)
          const bytes = await media.read(`staging/${id}/artwork`, object.version, 0, Math.min(16, object.size))
          const image = detectImage(bytes)
          if (!image) throw new CatalogInputError('Images must be JPEG, PNG, or WebP.', 422)
          const version = await store.nextImageVersion()
          const statusPrefix = upload.metadata.status === 'published' ? 'public' : 'private'
          const artwork: ArtworkUpload = {
            stagedVersion: object.version,
            path: `${statusPrefix}/media/tracks/${upload.trackId}/artwork-v${version}.${image.ext}`,
          }
          if (!await store.saveArtwork(id, artwork)) throw new CatalogInputError('Artwork already uploaded.', 409)
          return json({ url: artwork.path.startsWith('public/') ? mediaSummaryUrl(artwork.path) : undefined })
        }
        const trackId = /^\/api\/admin\/tracks\/([a-f0-9-]{36})$/.exec(path)?.[1]
        if (trackId && method === 'PATCH') {
          const track = await store.getTrackById(trackId)
          if (!track) throw new CatalogInputError('Track not found.', 404)
          const fields = await readFields(request)
          const { artworkUploadId } = fields
          if (artworkUploadId !== undefined &&
              (typeof artworkUploadId !== 'string' || !/^[a-f0-9-]{36}$/.test(artworkUploadId))) {
            throw new CatalogInputError('Invalid artwork upload.')
          }
          return json(await saveTrackStatus(track, parseTrackMetadata(fields), artworkUploadId))
        }
        if (trackId && method === 'DELETE') {
          const track = await store.getTrackById(trackId)
          if (!track) throw new CatalogInputError('Track not found.', 404)
          await deleteTrack(track)
          return json({ deleted: true })
        }
        if (method === 'PUT' && path === '/api/admin/tracks/order') {
          const order = parseOrder(await readFields(request))
          const existing = await store.listTracks()
          const ids = new Set(existing.map(({ id }) => id))
          if (order.some((id) => !ids.has(id))) throw new CatalogInputError('Order includes unknown track IDs.')
          await store.setTrackOrder(order)
          return json({ ordered: order.length })
        }
        const imageId = /^\/api\/admin\/images\/([a-f0-9-]{36})\/complete$/.exec(path)?.[1]
        if (method === 'POST' && imageId) {
          const purpose = parseImagePurpose(await readFields(request))
          const source = `staging/images/${imageId}/original`
          const image = await stagedImage(source)
          const version = await store.nextImageVersion()
          const key = `public/media/profile/${purpose}-v${version}.${image.ext}`
          await media.copy(source, image.version, key, image.contentType)
          return json({ url: mediaSummaryUrl(key) })
        }
        if (method === 'POST' && path === '/api/admin/images') {
          const { fileSizeBytes, contentType } = parseImageGrant(await readFields(request))
          const id = randomUUID()
          const target = await media.grant(`staging/images/${id}/original`, fileSizeBytes, contentType)
          return json({ id, target } satisfies UploadGrant, 201)
        }
        return json({ message: 'Not found.' }, 404)
      } catch (error) {
        if (error instanceof CatalogInputError) return json({ message: error.message }, error.status)
        throw error
      }
    },
  }
}
