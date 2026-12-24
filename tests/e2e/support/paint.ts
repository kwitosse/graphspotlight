import { expect, type Locator, type Page } from '@playwright/test'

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
 * draws the last requested frame late. Returns the final frame count.
 */
export async function framesSettled(status: Locator): Promise<number> {
  const drawn = async () => Number(await status.getAttribute('data-frames'))
  await expect
    .poll(async () => {
      const before = await drawn()
      await status.page().waitForTimeout(300)
      return before > 0 && (await drawn()) === before
    })
    .toBe(true)
  return drawn()
}

/** Waits until the page has kept its scroll position for five frames. */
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
