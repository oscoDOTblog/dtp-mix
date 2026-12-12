export interface PlayableTrack {
  id: string
  title: string
  artist: string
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
