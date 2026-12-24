import type { Page } from '@playwright/test'

/**
 * Presses Tab to reach the next control. Firefox also stops at every area that
 * scrolls, even when it holds controls, so arrow keys can scroll it. That extra
 * stop belongs to the browser and is skipped here.
 */
export async function tabToControl(page: Page): Promise<void> {
  await page.keyboard.press('Tab')
  const scrollArea = await page.evaluate(() => {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || active === document.body)
      return false
    const { overflowX, overflowY } = getComputedStyle(active)
    return (
      active.tabIndex < 0 &&
      !active.hasAttribute('tabindex') &&
      [overflowX, overflowY].some((value) => /auto|scroll/.test(value)) &&
      (active.scrollHeight > active.clientHeight ||
        active.scrollWidth > active.clientWidth)
    )
  })
  if (scrollArea) await page.keyboard.press('Tab')
}
