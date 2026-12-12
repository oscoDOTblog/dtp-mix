import type { UploadGrant } from '@dtp-mix/shared'

export const grantSeconds = 15 * 60
export const maxImageSize = 10_000_000

export interface StoredAudio {
  version: string
  size: number
}

export interface MediaStore {
  grant(key: string, bytes: number, contentType: string): Promise<UploadGrant['target']>
  head(key: string): Promise<StoredAudio | undefined>
  read(key: string, version: string, offset: number, bytes: number): Promise<Uint8Array>
  copy(source: string, version: string, destination: string, contentType: string): Promise<void>
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>
  remove(key: string): Promise<void>
  invalidate(paths: string[]): Promise<void>
}

export function stagingKey(id: string) {
  return `staging/${id}/audio.mp3`
}

export function publicAudioPath(trackId: string) {
  return `/media/tracks/${trackId}/audio-v1.mp3`
}

export function publishedKey(trackKey: string, trackId: string) {
  // Moves a draft's private copy to its public delivery path under /media/tracks/<id>/.
  return `public/media/tracks/${trackId}/${trackKey.split('/').pop()}`
}

export function mediaUrl(key: string) {
  return key.slice('public'.length)
}
