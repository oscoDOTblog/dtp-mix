import { expect, test } from '@playwright/test'

test('keeps playing across routes and supports seeking and queue navigation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Play latest' }).click()
  const player = page.getByRole('contentinfo', { name: 'Audio player' })
  const position = player.getByRole('slider', { name: 'Playback position' })
  await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(0)

  await page.getByRole('link', { name: 'After Hours Vol. 01', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'After Hours Vol. 01' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause track' })).toBeVisible()
  await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(0)
  await page.getByRole('slider', { name: 'Seek in After Hours Vol. 01' }).fill('9')
  await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThanOrEqual(9)

  await player.getByRole('button', { name: 'Next track' }).click()
  await expect(player.getByText('House Session 002', { exact: true })).toBeVisible()
  await player.getByRole('button', { name: 'Playback queue' }).click()
  const sunday = page.getByRole('region', { name: 'Playback queue' }).getByRole('button', { name: /Sunday Grooves/ })
  await sunday.click()
  await expect(sunday).toHaveAttribute('aria-current', 'true')
  await expect(player.getByRole('paragraph')).toHaveText('Sunday Grooves')
})

test('opens and shares a direct track URL on mobile and remembers the theme', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/track/sunday-grooves')
  await expect(page.getByRole('heading', { name: 'Sunday Grooves' })).toBeVisible()
  await expect(page).toHaveTitle('Sunday Grooves · OSCO · DTP Mix')
  await expect(page.getByRole('link', { name: 'Download' })).toBeVisible()
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Link copied')
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(page.url())

  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await page.goto('/track/does-not-exist')
  await expect(page.getByRole('heading', { name: 'Track not found' })).toBeVisible()
})
