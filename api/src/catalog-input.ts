import { maxAudioBytes, maxImageBytes } from '@dtp-mix/shared'
import type { ArtistProfile, NewUpload, PublicSiteSettings, TrackMetadata } from '@dtp-mix/shared'

export const maxCatalogBodyBytes = 16_384

export class CatalogInputError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

export async function readFields(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new CatalogInputError('Expected a JSON request.', 415)
  }
  const text = await request.text()
  if (Buffer.byteLength(text) > maxCatalogBodyBytes) throw new CatalogInputError('Request is too large.', 413)
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new CatalogInputError('Invalid JSON request.') }
  return fields(value)
}

function fields(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new CatalogInputError('Expected an object.')
  return value as Record<string, unknown>
}

function text(value: unknown, label: string, max: number, required = false) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    throw new CatalogInputError(`${label} ${required ? 'is required and ' : ''}must be at most ${max} characters.`)
  }
  return value.trim()
}

function bool(value: unknown, label: string) {
  if (typeof value !== 'boolean') throw new CatalogInputError(`${label} must be true or false.`)
  return value
}

function webUrl(value: string, label: string) {
  let parsed: URL
  try { parsed = new URL(value) } catch { throw new CatalogInputError(`${label} must be an HTTPS URL.`) }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new CatalogInputError(`${label} must be an HTTPS URL.`)
  }
  return parsed.href
}

function imageUrl(value: unknown, label: string) {
  if (value === undefined) return
  const candidate = text(value, label, 2048)
  if (!candidate) return
  if (/^\/(?:media|demo)\/[a-z\d/_.-]+$/i.test(candidate) && !candidate.split('/').includes('..')) return candidate
  return webUrl(candidate, label)
}

export function parseProfile(value: Record<string, unknown>): ArtistProfile {
  if (!Array.isArray(value.links) || value.links.length > 8) throw new CatalogInputError('Add up to eight artist links.')
  return {
    artistName: text(value.artistName, 'Artist name', 80, true),
    location: text(value.location, 'Location', 100),
    bio: text(value.bio, 'Biography', 1500),
    profileImageUrl: imageUrl(value.profileImageUrl, 'Profile image'),
    bannerImageUrl: imageUrl(value.bannerImageUrl, 'Banner image'),
    links: value.links.map((link: unknown) => {
      const item = fields(link)
      return { label: text(item.label, 'Link label', 50, true), url: webUrl(text(item.url, 'Link URL', 512, true), 'Link URL') }
    }),
  }
}

export function parseSettings(value: Record<string, unknown>): PublicSiteSettings {
  const { theme, accentColor } = value
  if (theme !== 'dark' && theme !== 'light' && theme !== 'system') throw new CatalogInputError('Choose a valid theme.')
  if (accentColor !== undefined && accentColor !== '' && (typeof accentColor !== 'string' || !/^#[a-f\d]{6}$/i.test(accentColor))) {
    throw new CatalogInputError('Enter an accent color in #RRGGBB format.')
  }
  return {
    siteTitle: text(value.siteTitle, 'Site title', 120, true),
    siteDescription: text(value.siteDescription, 'Site description', 320),
    theme,
    accentColor: typeof accentColor === 'string' && accentColor ? accentColor : undefined,
    showGenre: bool(value.showGenre, 'Show genre'),
    showUploadDate: bool(value.showUploadDate, 'Show upload date'),
  }
}

export function parseTrackMetadata(value: Record<string, unknown>): TrackMetadata {
  const { type, status } = value
  if (type !== 'mix' && type !== 'single') throw new CatalogInputError('Choose a valid track type.')
  if (status !== 'draft' && status !== 'published') throw new CatalogInputError('Choose a valid visibility.')
  return {
    title: text(value.title, 'Track title', 150, true),
    genre: text(value.genre, 'Genre', 80),
    description: text(value.description, 'Description', 3500),
    type,
    status,
    allowDownload: bool(value.allowDownload, 'Allow downloads'),
    featuredArtists: text(value.featuredArtists ?? '', 'Featured artists', 200),
  }
}

export function parseUpload(value: Record<string, unknown>): NewUpload {
  const { fileSizeBytes, durationSeconds } = value
  if (typeof fileSizeBytes !== 'number' || !Number.isSafeInteger(fileSizeBytes) || fileSizeBytes < 12 || fileSizeBytes > maxAudioBytes) {
    throw new CatalogInputError('Choose an MP3 file between 12 bytes and 500 MB.')
  }
  if (durationSeconds !== undefined && (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0 || durationSeconds > 1_000_000)) {
    throw new CatalogInputError('Track duration is invalid.')
  }
  return { ...parseTrackMetadata(value), fileSizeBytes, durationSeconds }
}

export function parseImageGrant(value: Record<string, unknown>) {
  const { fileSizeBytes, contentType } = value
  if (typeof fileSizeBytes !== 'number' || !Number.isSafeInteger(fileSizeBytes) || fileSizeBytes < 12 || fileSizeBytes > maxImageBytes) {
    throw new CatalogInputError('Choose an image between 12 bytes and 10 MB.')
  }
  if (contentType !== 'image/jpeg' && contentType !== 'image/png' && contentType !== 'image/webp') {
    throw new CatalogInputError('Images must be JPEG, PNG, or WebP.')
  }
  return { fileSizeBytes, contentType }
}

export function parseImagePurpose(value: Record<string, unknown>) {
  const { purpose } = value
  if (purpose !== 'profile' && purpose !== 'banner') throw new CatalogInputError('Choose a valid image purpose.')
  return purpose
}

export function parseOrder(value: Record<string, unknown>) {
  const { order } = value
  if (!Array.isArray(order) || !order.length || order.length > 500 ||
      order.some((id) => typeof id !== 'string' || !/^[a-f\d-]{36}$/i.test(id))) {
    throw new CatalogInputError('Order must be a list of up to 500 track IDs.')
  }
  return order as string[]
}
