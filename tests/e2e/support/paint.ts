import type { Locator, Page } from '@playwright/test'

/**
 * Makes the browser paint the page once. Right after loading, WebKit without a
 * window can keep answering getComputedStyle with the style from before the
 * stylesheet, although it paints the right colors. Painting ends that. Call it
 * before a check that reads computed colors.
 */
export async function firstPaint(page: Page): Promise<void> {
  await page.screenshot()
}

/**
 * Waits until a page that reports its frames stops drawing. A slow browser
 * draws the last requested frame late, so this counts the browser's own frames
 * and not only time. Returns the final frame count.
 */
export function framesSettled(status: Locator): Promise<number> {
  return status.evaluate(async (element: HTMLElement) => {
    let drawn = element.dataset.frames
    let same = 0
    let since = performance.now()
    while (same < 10 || performance.now() - since < 300) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      same++
      if (element.dataset.frames === drawn && Number(drawn) > 0) continue
      drawn = element.dataset.frames
      same = 0
      since = performance.now()
    }
    return Number(drawn)
  })
}

/**
 * Waits until the page has kept its scroll position for five frames. WebKit
 * can send a click that comes sooner to the place before the scroll.
 */
export async function scrollSettled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    let previous = NaN
    for (let same = 0; same < 5;) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      same = scrollY === previous ? same + 1 : 0
      previous = scrollY
    }
  })
}
