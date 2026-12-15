export interface PlayableTrack {
  id: string
  title: string
  artist: string
  featuredArtists?: string
  audioUrl: string
  artworkUrl?: string
  waveformUrl?: string
  durationSeconds: number
}

export interface PublishedTrack extends PlayableTrack {
  slug: string
  description: string
  genre: string
  type: 'mix' | 'single'
  publishedAt: string
  downloadUrl?: string
}

export interface ArtistProfile {
  artistName: string
  bio: string
  location: string
  profileImageUrl?: string
  bannerImageUrl?: string
  links: { label: string; url: string }[]
}

export type Theme = 'light' | 'dark' | 'system'

export interface PublicSiteSettings {
  siteTitle: string
  siteDescription: string
  theme: Theme
  accentColor?: string
  showGenre: boolean
  showUploadDate: boolean
}

export const maxAudioBytes = 500_000_000
export const maxImageBytes = 10_000_000

export interface TrackMetadata {
  title: string
  genre: string
  description: string
  type: 'mix' | 'single'
  status: 'draft' | 'published'
  allowDownload: boolean
  featuredArtists: string
}

export interface NewUpload extends TrackMetadata {
  fileSizeBytes: number
  durationSeconds?: number
}

export interface AdminTrack extends TrackMetadata {
  id: string
  slug: string
  artist: string
  createdAt: string
  fileSizeBytes: number
  durationSeconds: number
  artworkUrl?: string
  publishedAt?: string
}

export interface UploadGrant {
  id: string
  target:
    | { method: 'POST'; url: string; fields: Record<string, string> }
    | { method: 'PUT'; url: string }
}

export type UploadProgress =
  | { state: 'processing' }
  | { state: 'complete'; track: AdminTrack }

export const defaultProfile: ArtistProfile = {
  artistName: 'OSCO',
  location: 'Oakland, California',
  bio: 'House music, DJ sets, and underground sounds.',
  bannerImageUrl: '/demo/banner.svg',
  links: [{ label: 'Website', url: 'https://osco.blog/' }],
}

export const defaultSettings: PublicSiteSettings = {
  siteTitle: 'OSCO · DTP Mix',
  siteDescription: 'OSCO — house music, DJ sets, and underground sounds.',
  theme: 'dark',
  showGenre: true,
  showUploadDate: true,
}
