import type { UploadGrant } from '@dtp-mix/shared'

export const grantSeconds = 15 * 60

export interface StoredAudio {
  version: string
  size: number
}

export interface MediaStore {
  grant(uploadId: string, bytes: number): Promise<UploadGrant['target']>
  head(key: string): Promise<StoredAudio | undefined>
  read(key: string, version: string, offset: number, bytes: number): Promise<Uint8Array>
  copy(source: string, version: string, destination: string): Promise<void>
}

export function stagingKey(id: string) {
  return `staging/${id}/audio.mp3`
}

export function publicAudioPath(trackId: string) {
  return `/media/tracks/${trackId}/audio-v1.mp3`
}
