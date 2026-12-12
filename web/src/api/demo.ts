import type { ArtistProfile, PublishedTrack, PublicSiteSettings } from '@dtp-mix/shared'

export const profile: ArtistProfile = {
  artistName: 'OSCO',
  location: 'Oakland, California',
  bio: 'House music, DJ sets, and underground sounds.',
  bannerImageUrl: '/demo/banner.svg',
  links: [{ label: 'Website', url: 'https://osco.blog/' }],
}

export const settings: PublicSiteSettings = {
  siteTitle: 'OSCO · DTP Mix',
  siteDescription: 'OSCO — house music, DJ sets, and underground sounds.',
  theme: 'dark',
  showGenre: true,
  showUploadDate: true,
}

export const tracks: PublishedTrack[] = [
  {
    id: 'demo-01', slug: 'after-hours-vol-01', title: 'After Hours Vol. 01',
    description: 'A late-night deep house sketch: a round bassline, soft chords, and a steady pulse.',
    genre: 'Deep House', durationSeconds: 23.04, publishedAt: '2026-12-04',
  },
  {
    id: 'demo-02', slug: 'house-session-002', title: 'House Session 002',
    description: 'A stripped-back house sketch with a clipped groove and a little space between the drums.',
    genre: 'House', durationSeconds: 22.5, publishedAt: '2026-11-21',
  },
  {
    id: 'demo-03', slug: 'sunday-grooves', title: 'Sunday Grooves',
    description: 'A warm, slower groove with syncopated bass and bright keys.',
    genre: 'Disco / Funk', durationSeconds: 24.828, publishedAt: '2026-11-08',
  },
].map((track) => ({
  ...track,
  artist: profile.artistName,
  type: 'mix',
  audioUrl: `/demo/${track.slug}.mp3`,
  artworkUrl: `/demo/${track.slug}.svg`,
  waveformUrl: `/demo/${track.slug}.json`,
  downloadUrl: track.id === 'demo-03' ? `/demo/${track.slug}.mp3` : undefined,
}))
