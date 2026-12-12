import { expect, test } from '@playwright/test'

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
