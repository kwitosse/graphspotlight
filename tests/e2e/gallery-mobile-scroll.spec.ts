import { expect, test, type Page } from '@playwright/test'

test.use({
  hasTouch: true,
  isMobile: true,
  reducedMotion: 'reduce'
})

const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

async function swipeUp(page: Page, x: number, y: number) {
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }]
    })
    for (let step = 1; step <= 8; step++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - step * 18 }]
      })
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: []
    })
  } finally {
    await session.detach()
  }
}

async function expectPageScroll(page: Page) {
  const before = await scrollY(page)
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => scrollY(page)).toBeGreaterThan(before)
}

for (const width of [390, 320]) {
  test.describe(`${width}px touch viewport`, () => {
    test.use({ viewport: { width, height: 740 } })

    test(`the hero lets vertical touch reach the page at ${width}px`, async ({
      page,
      browserName
    }) => {
      await page.goto('/gallery/')
      const graph = page.locator('#hero-graph[data-ready="true"]')
      const canvas = graph.locator('canvas')
      await canvas.scrollIntoViewIfNeeded()
      await expect(graph).toHaveCSS('touch-action', 'pan-y')

      // Playwright exposes touch movement through Chromium's CDP session.
      if (browserName === 'chromium') {
        const box = (await canvas.boundingBox())!
        const before = await scrollY(page)
        await swipeUp(page, box.x + box.width / 2, box.y + box.height * 0.8)
        await expect.poll(() => scrollY(page)).toBeGreaterThan(before + 80)
      }
    })

    test(`examples scroll in the page and return to the same card at ${width}px`, async ({
      page
    }) => {
      test.setTimeout(60_000)
      await page.goto('/gallery/', { waitUntil: 'domcontentloaded' })
      await page
        .getByRole('navigation', { name: 'Primary', exact: true })
        .getByRole('link', { name: 'Examples', exact: true })
        .tap()
      await expect(page).toHaveURL(/\/gallery\/#examples$/)

      const cards = page.locator('#examples-list [data-example-id]')
      const count = await cards.count()
      expect(count).toBeGreaterThan(30)
      expect(
        await cards.first().evaluate((card) => {
          const root = document.scrollingElement!
          const locked = (element: Element) =>
            ['hidden', 'clip'].includes(getComputedStyle(element).overflowY) ||
            getComputedStyle(element).position === 'fixed'
          for (
            let element = card.parentElement;
            element !== null;
            element = element.parentElement
          ) {
            if (locked(element)) return false
            if (
              element !== root &&
              ['auto', 'scroll'].includes(getComputedStyle(element).overflowY)
            )
              return false
          }
          return (
            root === document.documentElement &&
            root.scrollHeight > root.clientHeight * 10 &&
            root.scrollWidth <= window.innerWidth
          )
        })
      ).toBe(true)

      for (const index of [0, Math.floor(count / 2), count - 1]) {
        const card = cards.nth(index)
        const link = card.getByRole('link', { name: /^Open example:/ })
        const exampleUrl = await link.evaluate(
          (element: HTMLAnchorElement) => element.href
        )
        const features = card.locator('.card-features')
        const summary = features.locator('summary')
        await summary.tap()
        await expect(features).toHaveAttribute('open', '')
        await expectPageScroll(page)
        await summary.tap()
        await expect(features).not.toHaveAttribute('open')
        await link.scrollIntoViewIfNeeded()
        await expect(link).toBeInViewport({ ratio: 1 })
        const id = await card.getAttribute('data-example-id')
        const returnPosition = await scrollY(page)
        await link.tap()
        await expect(page).toHaveURL(exampleUrl)
        await expect(page.locator('body')).toHaveAttribute(
          'data-example-id',
          id!
        )
        await page.goBack({ waitUntil: 'domcontentloaded' })
        await expect(page).toHaveURL(/\/gallery\/#examples$/)
        await expect
          .poll(async () => Math.abs((await scrollY(page)) - returnPosition))
          .toBeLessThanOrEqual(2)
        await expect(link).toBeInViewport()
        await expectPageScroll(page)
      }
    })
  })
}
