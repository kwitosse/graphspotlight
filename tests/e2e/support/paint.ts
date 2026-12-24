import type { Page } from '@playwright/test'

/**
 * Makes the browser paint the page once. Right after loading, WebKit without a
 * window can keep answering getComputedStyle with the style from before the
 * stylesheet, although it paints the right colors. Painting ends that. Call it
 * before a check that reads computed colors.
 */
export async function firstPaint(page: Page): Promise<void> {
  await page.screenshot()
}
