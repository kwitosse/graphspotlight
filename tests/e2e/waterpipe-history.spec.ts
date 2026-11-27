import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import { chromium, expect, test } from '@playwright/test'

// Native BFCache is the feature under test. Chromium's headless shell never
// restores pages from BFCache, so this spec needs the full Chromium build
// (`channel: 'chromium'`, Playwright's new headless mode). The launch options
// are merged rather than replaced so that a config-level `executablePath`
// (for example a locally provided full Chromium) still applies.
test.use({
  channel: 'chromium',
  launchOptions: [
    async ({ launchOptions }, use) =>
      use({
        ...launchOptions,
        ignoreDefaultArgs: ['--disable-back-forward-cache']
      }),
    { scope: 'worker' }
  ]
})

function fullChromiumUnavailable(executable: string) {
  return !existsSync(executable) || basename(executable).includes('headless')
}

test.skip(
  ({ launchOptions }) =>
    fullChromiumUnavailable(
      launchOptions.executablePath ?? chromium.executablePath()
    ),
  'Native BFCache needs the full Chromium build (channel "chromium"), which is missing or replaced by a headless shell here. Install it with `pnpm exec playwright install chromium` or point executablePath at a full Chromium.'
)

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
