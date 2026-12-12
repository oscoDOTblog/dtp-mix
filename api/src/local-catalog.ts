import type { ArtistProfile, PublicSiteSettings } from '@dtp-mix/shared'
import type { CatalogStore, TrackRecord, UploadRecord } from './catalog.js'

export function createLocalCatalog(): CatalogStore {
  let profile: ArtistProfile | undefined
  let settings: PublicSiteSettings | undefined
  const tracks = new Map<string, TrackRecord>()
  const uploads = new Map<string, UploadRecord>()
  return {
    async getProfile() { return profile },
    async saveProfile(value) { profile = value },
    async getSettings() { return settings },
    async saveSettings(value) { settings = value },
    async listTracks() { return [...tracks.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) },
    async getTrack(slug) { return tracks.get(slug) },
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
