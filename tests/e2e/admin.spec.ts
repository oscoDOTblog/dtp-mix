import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { NewUpload, PublishedTrack, UploadGrant, UploadProgress } from '@dtp-mix/shared'

test('guards settings and revokes the admin cookie on sign-out', async ({ page, context }) => {
  await page.goto('/')
  const mastheadEntry = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Admin login' })
  await expect(mastheadEntry).toBeVisible()
  await mastheadEntry.click()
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
  await page.goto('/')
  const settingsEntry = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Admin settings' })
  await expect(settingsEntry).toBeVisible()
  await settingsEntry.click()
  await expect(page.getByRole('heading', { name: 'Settings.' })).toBeVisible()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('heading', { name: 'OSCO.' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Admin login' })).toBeVisible()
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
  await expect(page.getByText('Artist profile saved.')).toBeVisible()
  expect(await (await page.request.get('/api/profile')).json()).toMatchObject({ artistName: 'Catalog Test Artist' })
  const fixture = 'web/public/demo/after-hours-vol-01.mp3'
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const artwork = { name: 'artwork.png', mimeType: 'image/png', buffer: png }

  const profilePicker = page.locator('.image-picker').filter({ hasText: 'Profile picture' })
  await profilePicker.locator('input[type="file"]').setInputFiles(artwork)
  await expect(profilePicker.getByText('Image ready — remember to save.')).toBeVisible()
  await page.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByText('Artist profile saved.')).toBeVisible()
  const profileData = await (await page.request.get('/api/profile')).json()
  expect(profileData.profileImageUrl).toMatch(/^\/media\/profile\/profile-v\d+\.png$/)

  await page.getByRole('navigation', { name: 'Admin navigation' }).getByRole('link', { name: 'Upload' }).click()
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
  await page.getByLabel('Cover artwork').setInputFiles(artwork)
  await page.getByLabel('Track title').fill('Live release')
  await page.getByLabel('Featured artists').fill('Jerry Clavier')
  await page.getByLabel('Visibility').selectOption('published')
  await page.getByLabel('Allow downloads').check()
  const releaseResult = trackSaved()
  await page.getByRole('button', { name: 'Upload track' }).click()
  const response = await releaseResult
  const completed = await response.json() as Extract<UploadProgress, { state: 'complete' }>
  const release = completed.track
  // The upload view now opens the finished track page. The e2e web server
  // serves the demo catalog to public pages (only /api is proxied), so the
  // freshly uploaded release 404s on the public track view here; production
  // serves the real catalog. Assert the route change happened.
  await expect(page).toHaveURL(new RegExp(`/track/${release.slug}$`), { timeout: 30_000 })
  await expect(page.getByRole('heading', { name: 'Track not found' })).toBeVisible()
  expect(await (await page.request.get(`/api/admin/tracks`)).json())
    .toEqual(expect.arrayContaining([expect.objectContaining({ featuredArtists: 'Jerry Clavier' })]))
  const replay = await page.request.post(`${response.url()}/complete`, { headers: { Origin: baseURL! } })
  expect(replay.status()).toBe(200)
  expect(await replay.json()).toEqual(completed)

  const list: PublishedTrack[] = await (await page.request.get('/api/tracks')).json()
  expect(list.map(({ id }) => id)).toEqual([release.id])
  const detail: PublishedTrack = await (await page.request.get(`/api/tracks/${release.slug}`)).json()
  expect(detail.artist).toBe('Catalog Test Artist')
  expect(detail.featuredArtists).toBe('Jerry Clavier')
  expect(detail.downloadUrl).toBe(detail.audioUrl)
  expect(detail.artworkUrl).toMatch(/^\/media\/tracks\/[\da-f-]{36}\/artwork-v\d+\.png$/)
  const artworkResponse = await page.request.get(detail.artworkUrl!)
  expect(artworkResponse.status()).toBe(200)
  expect(artworkResponse.headers()['content-type']).toBe('image/png')
  expect(await artworkResponse.body()).toEqual(png)
  // The waveform worker fills this in shortly after the track is committed.
  let waveform: PublishedTrack | undefined = detail
  await expect.poll(async () => {
    const data: PublishedTrack = await (await page.request.get(`/api/tracks/${release.slug}`)).json()
    waveform = data
    return data.waveformUrl
  }, { timeout: 20_000 }).toMatch(/^\/media\/tracks\/[\da-f-]{36}\/waveform-v1\.json$/)
  const peaks: number[] = await (await page.request.get(waveform!.waveformUrl!)).json()
  expect(peaks.length).toBeGreaterThan(4)
  expect(Math.max(...peaks)).toBeCloseTo(1, 5)
  const stream = await page.request.get(detail.audioUrl, { headers: { Range: 'bytes=0-1023' } })
  expect(stream.status()).toBe(206)
  expect(await stream.body()).toEqual((await readFile(fixture)).subarray(0, 1024))

  await page.goto('/library')
  await expect(page.getByText('Private rehearsal', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Live release' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Move track up' }).first()).toBeDisabled()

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

test('edits, reorders, republishes, and deletes tracks from the library', async ({ page, baseURL }) => {
  await page.goto('/login')
  await page.getByLabel('Admin password').fill('test-only-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/settings$/)

  const headers = { Origin: baseURL! }
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  async function seed(title: string, status: 'draft' | 'published') {
    const grant: UploadGrant = await (await page.request.post('/api/admin/uploads', {
      headers, data: {
        title, genre: 'Test', description: '', type: 'single', status, allowDownload: false,
        fileSizeBytes: 231_165,
      },
    })).json()
    await page.request.put(grant.target.url, { data: await readFile('web/public/demo/after-hours-vol-01.mp3') })
    await page.request.post(`/api/admin/uploads/${grant.id}/complete`, { headers })
    let progress = await (await page.request.get(`/api/admin/uploads/${grant.id}`, { headers })).json() as UploadProgress
    const until = Date.now() + 20_000
    while (progress.state === 'processing' && Date.now() < until) {
      await page.waitForTimeout(500)
      progress = await (await page.request.get(`/api/admin/uploads/${grant.id}`, { headers })).json() as UploadProgress
    }
    if (progress.state !== 'complete') throw new Error(`${title} did not finish saving`)
    if (status === 'published') {
      await expect.poll(async () => (await (await page.request.get(`/api/tracks/${progress.track.slug}`)).json()).waveformUrl
        ?? null, { timeout: 20_000 }).toBeTruthy()
    }
    return progress.track
  }
  const first = await seed('First wave', 'published')
  const second = await seed('Second wave', 'published')

  await page.goto('/library')
  // Other tests share this server's catalog, so target the seeded tracks by name.
  const firstRow = page.locator('.manage-tracks > li').filter({ hasText: 'First wave' })
  const secondRow = page.locator('.manage-tracks > li').filter({ hasText: 'Second wave' })
  await expect(firstRow).toHaveCount(1)
  await expect(secondRow).toHaveCount(1)
  const inPair = (list: PublishedTrack[]) => list.filter(({ id }) => id === first.id || id === second.id).map(({ title }) => title)
  let list: PublishedTrack[] = await (await page.request.get('/api/tracks')).json()
  expect(inPair(list)).toEqual(['Second wave', 'First wave'])

  await firstRow.getByRole('button', { name: 'Move track up' }).click()
  let pair: PublishedTrack[]
  await expect.poll(async () => inPair(await (await page.request.get('/api/tracks')).json()))
    .toEqual(['First wave', 'Second wave'])
  await expect(firstRow).toContainText('published')

  const editor = page.getByRole('dialog')
  const artworkInput = editor.getByLabel('Change cover artwork')
  const cover = { name: 'new-cover.png', mimeType: 'image/png', buffer: png }
  const originalArtwork = list.find(({ id }) => id === first.id)?.artworkUrl
  await firstRow.getByRole('button', { name: 'Edit track' }).click()
  await artworkInput.setInputFiles(cover)
  await expect(editor.locator('.image-picker__preview img')).toHaveAttribute('src', /^blob:/)
  await editor.getByRole('button', { name: 'Cancel' }).click()
  const afterCancel: PublishedTrack = await (await page.request.get(`/api/tracks/${first.slug}`)).json()
  expect(afterCancel.artworkUrl).toBe(originalArtwork)

  await firstRow.getByRole('button', { name: 'Edit track' }).click()
  await editor.getByLabel('Track title').fill('Renamed wave')
  await editor.getByLabel('Genre').fill('Ambient test')
  await editor.getByLabel('Featured artists').fill('Session Guest')
  await artworkInput.setInputFiles(cover)
  await editor.getByRole('button', { name: 'Save changes' }).click()
  const renamedRow = page.locator('.manage-tracks > li').filter({ hasText: 'Renamed wave' })
  await expect(renamedRow).toHaveCount(1)
  list = await (await page.request.get('/api/tracks')).json()
  expect(list.find(({ id }) => id === first.id)).toMatchObject({ title: 'Renamed wave', genre: 'Ambient test', featuredArtists: 'Session Guest' })
  const artworkUrl = list.find(({ id }) => id === first.id)?.artworkUrl
  expect(artworkUrl).toMatch(/\/artwork-v\d+\.png$/)
  expect(artworkUrl).not.toBe(originalArtwork)
  expect(await (await page.request.get(artworkUrl!)).body()).toEqual(png)

  await renamedRow.getByRole('button', { name: 'Unpublish track' }).click()
  await expect(renamedRow).toContainText('draft')
  expect((await page.request.get(`/api/tracks/${first.slug}`)).status()).toBe(404)
  expect((await page.request.get(`/media/tracks/${first.id}/audio-v1.mp3`)).status()).toBe(404)

  await renamedRow.getByRole('button', { name: 'Edit track' }).click()
  await artworkInput.setInputFiles({ ...cover, name: 'draft-cover.png' })
  await editor.getByRole('button', { name: 'Save changes' }).click()
  await expect(editor).toBeHidden()

  await renamedRow.getByRole('button', { name: 'Publish track' }).click()
  await expect(renamedRow).toContainText('published')
  const republished: PublishedTrack = await (await page.request.get(`/api/tracks/${first.slug}`)).json()
  expect((await page.request.get(republished.audioUrl)).status()).toBe(200)
  expect(republished.artworkUrl).toMatch(/\/artwork-v\d+\.png$/)
  expect(republished.artworkUrl).not.toBe(artworkUrl)
  expect(await (await page.request.get(republished.artworkUrl!)).body()).toEqual(png)

  await secondRow.getByRole('button', { name: 'Delete track' }).click()
  await secondRow.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(secondRow).toHaveCount(0)
  expect((await page.request.get(`/api/tracks/${second.slug}`)).status()).toBe(404)
  expect((await page.request.get(`/media/tracks/${second.id}/audio-v1.mp3`)).status()).toBe(404)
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
