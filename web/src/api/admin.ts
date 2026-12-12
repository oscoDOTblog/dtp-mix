import type { AdminTrack, ArtistProfile, NewUpload, PublicSiteSettings, UploadGrant, UploadProgress } from '@dtp-mix/shared'

export class AdminRequestError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

async function request<T>(path: string, method = 'GET', value?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method, signal, credentials: 'same-origin', cache: 'no-store',
    headers: value ? { 'Content-Type': 'application/json' } : undefined,
    body: value ? JSON.stringify(value) : undefined,
  })
  const data = await response.json().catch(() => undefined)
  if (!response.ok) throw new AdminRequestError(data?.message ?? 'The admin API could not complete the request.', response.status)
  if (data === undefined) throw new Error('The admin API returned an invalid response.')
  return data
}

export const admin = {
  profile: () => request<ArtistProfile>('/profile'),
  settings: () => request<PublicSiteSettings>('/settings/public'),
  saveProfile: (profile: ArtistProfile) => request<ArtistProfile>('/admin/profile', 'PUT', profile),
  adminProfile: () => request<ArtistProfile>('/admin/profile'),
  adminSettings: () => request<PublicSiteSettings>('/admin/settings'),
  saveSettings: (settings: PublicSiteSettings) => request<PublicSiteSettings>('/admin/settings', 'PUT', settings),
  tracks: () => request<AdminTrack[]>('/admin/tracks'),
  grant: (upload: NewUpload, signal: AbortSignal) => request<UploadGrant>('/admin/uploads', 'POST', upload, signal),
  complete: (id: string, signal: AbortSignal) => request<UploadProgress>(`/admin/uploads/${id}/complete`, 'POST', undefined, signal),
  uploadStatus: (id: string, signal: AbortSignal) => request<UploadProgress>(`/admin/uploads/${id}`, 'GET', undefined, signal),
  cancel: (id: string) => request<{ cancelled: true }>(`/admin/uploads/${id}/cancel`, 'POST'),
}
