import type { ArtistProfile, PublishedTrack, PublicSiteSettings } from '@dtp-mix/shared'

const base = import.meta.env.VITE_API_BASE?.trim().replace(/\/+$/, '')
export const isDemo = !base

async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${base}${path}`, { signal, headers: { Accept: 'application/json' } })
  if (!response.ok) throw new CatalogError(response.status)
  return response.json()
}

export class CatalogError extends Error {
  constructor(public readonly status: number) {
    super(`Catalog request failed (${status})`)
  }
}

export const catalog = {
  async profile(): Promise<ArtistProfile> {
    return isDemo ? (await import('./demo')).profile : read('/profile')
  },
  async settings(): Promise<PublicSiteSettings> {
    return isDemo ? (await import('./demo')).settings : read('/settings/public')
  },
  async tracks(): Promise<PublishedTrack[]> {
    return isDemo ? (await import('./demo')).tracks : read('/tracks')
  },
  async track(slug: string, signal: AbortSignal): Promise<PublishedTrack> {
    if (!isDemo) return read(`/tracks/${encodeURIComponent(slug)}`, signal)
    const track = (await import('./demo')).tracks.find((track) => track.slug === slug)
    if (!track) throw new CatalogError(404)
    return track
  },
}
