import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { NewUpload, PublishedTrack, UploadGrant, UploadProgress } from '@dtp-mix/shared'

test('guards settings and revokes the admin cookie on sign-out', async ({ page, context }) => {
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Admin password').fill('incorrect-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toHaveText('Incorrect password.')
  await page.getByLabel('Admin password').fill('test-only-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Settings.' })).toBeVisible()

  const cookie = (await context.cookies()).find(({ name }) => name === 'dtp-mix-session')
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Settings.' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'OSCO.' })).toBeVisible()
  expect((await context.cookies()).find(({ name }) => name === 'dtp-mix-session')).toBeUndefined()
  const replay = await page.request.get('/api/auth/session', { headers: { Cookie: `${cookie!.name}=${cookie!.value}` } })
  expect(replay.status()).toBe(401)
  expect(replay.headers()['cache-control']).toBe('no-store')
})

test('uploads a draft and a release, persists profile changes, and streams only the release', async ({ page, baseURL }) => {
  expect((await page.request.get('/api/admin/tracks')).status()).toBe(401)
  await page.goto('/upload')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Admin password').fill('test-only-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByLabel('Artist name').fill('Catalog Test Artist')
  await page.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByRole('status')).toHaveText('Artist profile saved.')
  expect(await (await page.request.get('/api/profile')).json()).toMatchObject({ artistName: 'Catalog Test Artist' })

  await page.getByRole('navigation', { name: 'Admin navigation' }).getByRole('link', { name: 'Upload' }).click()
  const fixture = 'web/public/demo/after-hours-vol-01.mp3'
  const trackSaved = () => page.waitForResponse((response) => /\/api\/admin\/uploads\/[^/]+$/.test(response.url()) && response.status() === 200)
  await page.getByLabel('MP3 file').setInputFiles(fixture)
  await page.getByLabel('Track title').fill('Private rehearsal')
  const draftResult = trackSaved()
  await page.getByRole('button', { name: 'Upload track' }).click()
  const draftUpload = await (await draftResult).json() as Extract<UploadProgress, { state: 'complete' }>
  const draft = draftUpload.track
  await expect(page.getByRole('status')).toContainText('Private rehearsal was saved as a draft.')
  expect(draft.status).toBe('draft')
  expect((await page.request.get(`/api/tracks/${draft.slug}`)).status()).toBe(404)
  expect((await page.request.get(`/media/tracks/${draft.id}/audio-v1.mp3`)).status()).toBe(404)

  await page.getByLabel('MP3 file').setInputFiles(fixture)
  await page.getByLabel('Track title').fill('Live release')
  await page.getByLabel('Visibility').selectOption('published')
  await page.getByLabel('Allow downloads').check()
  const releaseResult = trackSaved()
  await page.getByRole('button', { name: 'Upload track' }).click()
  const response = await releaseResult
  const completed = await response.json() as Extract<UploadProgress, { state: 'complete' }>
  const release = completed.track
  await expect(page.getByRole('status')).toContainText('Live release was published.')
  const replay = await page.request.post(`${response.url()}/complete`, { headers: { Origin: baseURL! } })
  expect(replay.status()).toBe(200)
  expect(await replay.json()).toEqual(completed)

  const list: PublishedTrack[] = await (await page.request.get('/api/tracks')).json()
  expect(list.map(({ id }) => id)).toEqual([release.id])
  const detail: PublishedTrack = await (await page.request.get(`/api/tracks/${release.slug}`)).json()
  expect(detail.artist).toBe('Catalog Test Artist')
  expect(detail.downloadUrl).toBe(detail.audioUrl)
  const stream = await page.request.get(detail.audioUrl, { headers: { Range: 'bytes=0-1023' } })
  expect(stream.status()).toBe(206)
  expect(await stream.body()).toEqual((await readFile(fixture)).subarray(0, 1024))

  await page.getByRole('navigation', { name: 'Admin navigation' }).getByRole('link', { name: 'Library' }).click()
  await expect(page.getByText('Private rehearsal', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Live release' })).toBeVisible()

  const badFile = Buffer.from('This is not a Layer III audio file.')
  const badUpload = {
    title: 'Fake MP3', genre: '', description: '', type: 'mix', status: 'published',
    allowDownload: false, fileSizeBytes: badFile.length,
  } satisfies NewUpload
  const headers = { Origin: baseURL! }
  const grantResponse = await page.request.post('/api/admin/uploads', { headers, data: badUpload })
  expect(grantResponse.status()).toBe(201)
  const grant: UploadGrant = await grantResponse.json()
  expect(grant.target.method).toBe('PUT')
  expect((await page.request.put(grant.target.url, { data: badFile })).status()).toBe(204)
  const invalid = await page.request.post(`/api/admin/uploads/${grant.id}/complete`, { headers })
  expect(invalid.status()).toBe(422)
  expect((await invalid.json()).message).toBe('The uploaded file is not a readable MP3.')
})

test('rejects cross-origin sign-in and rate limits repeated failures', async ({ request, baseURL }) => {
  const data = { password: 'incorrect-password' }
  const rejected = await request.post('/api/auth/login', { headers: { Origin: 'https://example.com' }, data })
  expect(rejected.status()).toBe(403)
  let status = 0
  for (let attempt = 0; attempt < 11 && status !== 429; attempt++) {
    const response = await request.post('/api/auth/login', { headers: { Origin: baseURL! }, data })
    status = response.status()
    if (status === 429) expect(Number(response.headers()['retry-after'])).toBeGreaterThan(0)
    else expect(status).toBe(401)
  }
  expect(status).toBe(429)
})
