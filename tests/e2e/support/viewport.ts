import type { Page } from '@playwright/test'

/**
 * Changes the size of the window and waits until the page has it. In Playwright's
 * Firefox, `setViewportSize` sometimes never returns, although the page already
 * has the new size and keeps drawing.
 */
export async function resizeWindow(
  page: Page,
  size: { width: number; height: number }
): Promise<void> {
  const resized = page.setViewportSize(size)
  // It fails when the test ends first.
  resized.catch(() => undefined)
  await Promise.race([
    resized,
    page.waitForFunction(
      ({ width, height }) => innerWidth === width && innerHeight === height,
      size
    )
  ])
}
