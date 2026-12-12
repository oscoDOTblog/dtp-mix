import type { ArtistProfile, PublicSiteSettings } from '@dtp-mix/shared'
import { trackOrder } from './catalog.js'
import type { ArtworkUpload, CatalogStore, TrackRecord, UploadRecord } from './catalog.js'

export function createLocalCatalog(): CatalogStore {
  let profile: ArtistProfile | undefined
  let settings: PublicSiteSettings | undefined
  const tracks = new Map<string, TrackRecord>()
  const tracksById = new Map<string, TrackRecord>()
  const uploads = new Map<string, UploadRecord>()
  let imageVersion = 0
  return {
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
}
