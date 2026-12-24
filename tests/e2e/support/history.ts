import type { Page } from '@playwright/test'

/**
 * Reloads the way a visitor does. After `page.reload()`, Playwright's Firefox
 * loses its place in the session history, so Back and Forward go nowhere.
 */
export async function reloadInPage(page: Page): Promise<void> {
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(() => location.reload())
  ])
}
