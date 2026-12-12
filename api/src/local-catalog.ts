import type { ArtistProfile, PublicSiteSettings } from '@dtp-mix/shared'
import { trackOrder } from './catalog.js'
import type { CatalogStore, TrackRecord, UploadRecord } from './catalog.js'
import { jsonSnapshot } from './local-persist.js'

interface Snapshot {
  profile?: ArtistProfile
  settings?: PublicSiteSettings
  tracks: TrackRecord[]
  uploads: UploadRecord[]
  imageVersion: number
}

/** In-memory catalog, optionally persisted to a JSON file between restarts. */
export function createLocalCatalog(file?: string): CatalogStore {
  const snapshot = jsonSnapshot<Snapshot>(file, { tracks: [], uploads: [], imageVersion: 0 })
  let profile = snapshot.initial.profile
  let settings = snapshot.initial.settings
  const tracks = new Map(snapshot.initial.tracks.map((track) => [track.slug, track]))
  const tracksById = new Map(snapshot.initial.tracks.map((track) => [track.id, track]))
  const uploads = new Map(snapshot.initial.uploads.map((upload) => [upload.id, upload]))
  let imageVersion = snapshot.initial.imageVersion

  const save = () => snapshot.save({ profile, settings, tracks: [...tracksById.values()], uploads: [...uploads.values()], imageVersion })
  const store: CatalogStore = {
    async getProfile() { return profile },
    async saveProfile(value) { profile = value },
    async getSettings() { return settings },
    async saveSettings(value) { settings = value },
    async listTracks() { return [...tracks.values()].sort(trackOrder) },
    async getTrack(slug) { return tracks.get(slug) },
    async getTrackById(id) { return tracksById.get(id) },
    async saveTrack(track) {
      tracks.set(track.slug, track)
      tracksById.set(track.id, track)
    },
    async deleteTrack(id, slug) {
      const track = tracksById.get(id)
      if (!track || track.slug !== slug) return false
      tracks.delete(slug)
      tracksById.delete(id)
      return true
    },
    async setTrackOrder(ids) {
      ids.forEach((id, index) => {
        const track = tracksById.get(id)
        if (track) track.sortOrder = index
      })
    },
    async nextImageVersion() { return ++imageVersion },
    async saveArtwork(id, artwork) {
      const upload = uploads.get(id)
      if (!upload || upload.completed || upload.artwork) return false
      upload.artwork = artwork
      return true
    },
    async saveWaveform(trackId, waveformKey) {
      const track = tracksById.get(trackId)
      if (track) {
        track.waveformKey = waveformKey
        tracks.set(track.slug, track)
      }
    },
    async createUpload(upload) { uploads.set(upload.id, structuredClone(upload)) },
    async getUpload(id) {
      const upload = uploads.get(id)
      return upload && structuredClone(upload)
    },
    async prepareUpload(id, prepared) {
      const upload = uploads.get(id)
      if (!upload || upload.expiresAt <= Math.floor(Date.now() / 1000) || upload.prepared) return false
      upload.prepared = prepared
      return true
    },
    async commitUpload(id, track, summary) {
      const upload = uploads.get(id)
      if (!upload?.prepared || upload.completed || tracks.has(track.slug)) return false
      tracks.set(track.slug, track)
      tracksById.set(track.id, track)
      upload.completed = summary
      return true
    },
    async cancelUpload(id) {
      if (uploads.get(id)?.prepared) return false
      uploads.delete(id)
      return true
    },
  }
  if (!file) return store
  // Persist after every call; reads are cheap to snapshot and this keeps the wrapper trivial.
  const methods = store as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>
  for (const name of Object.keys(methods)) {
    const method = methods[name]
    methods[name] = async (...args) => {
      const result = await method(...args)
      if (!/^(get|list)/.test(name)) save()
      return result
    }
  }
  return store
}
