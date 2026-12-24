import type { Page } from '@playwright/test'

/**
 * Reloads and keeps the place in the session history. After `page.reload()`,
 * Playwright's Firefox loses it, so Back and Forward go nowhere. There, the
 * page reloads itself instead.
 */
export async function reloadInPage(page: Page): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'firefox') {
    await page.reload()
    return
  }
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(() => location.reload())
  ])
}
