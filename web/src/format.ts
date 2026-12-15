// Ported from DTP Tunes' web/src/lib/format.ts.
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = String(seconds % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`
}

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })

export function formatDate(date: string): string {
  return dateFormat.format(new Date(date))
}

// Renders the artist line as a single name; featured artists extend it when set.
export function formatArtist(artist: string, featuredArtists?: string): string {
  return featuredArtists ? `${artist} feat. ${featuredArtists}` : artist
}
