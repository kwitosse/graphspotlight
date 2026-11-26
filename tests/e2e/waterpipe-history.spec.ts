import { expect, test } from '@playwright/test'

test.use({
  channel: 'chromium',
  launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] }
})

test('retains live controls on a native BFCache return', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    window.addEventListener('pageshow', (event) => {
      if (event.persisted)
        document.documentElement.dataset.waterpipeRestored = 'true'
    })
  })
  await page.goto('/vanilla/waterpipe/')
  const primary = page.locator('.badges [data-edge="primary"]')
  await expect(primary).toHaveText('72%')
  await page.getByRole('slider').fill('60')
  await expect(primary).toHaveText('60%')

  await page.goto('/docs/')
  await page.goBack({ waitUntil: 'commit' })
  await expect(page.locator('html')).toHaveAttribute(
    'data-waterpipe-restored',
    'true'
  )
  await expect(primary).toHaveText('60%')
  await page.getByRole('slider').fill('55')
  await expect(primary).toHaveText('55%')
  expect(errors).toEqual([])
})
