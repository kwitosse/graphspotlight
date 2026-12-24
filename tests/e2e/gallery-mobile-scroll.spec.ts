import { expect, test, type Page } from '@playwright/test'
import { expectPackage, openHome, selectedPoint } from './support/hero'

test.use({
  hasTouch: true,
  isMobile: true,
  reducedMotion: 'reduce'
})

const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

async function swipe(
  page: Page,
  start: { x: number; y: number },
  delta: { x: number; y: number }
) {
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [start]
    })
    for (let step = 1; step <= 8; step++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          {
            x: start.x + (delta.x * step) / 8,
            y: start.y + (delta.y * step) / 8
          }
        ]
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

async function expectSettledScroll(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const position = scrollY
        await new Promise((resolve) => setTimeout(resolve, 120))
        return scrollY === position
      })
    )
    .toBe(true)
}

async function expectPageScroll(page: Page) {
  const before = await scrollY(page)
  await page.keyboard.press('PageDown')
  await expect.poll(() => scrollY(page)).toBeGreaterThan(before)
  // The key press starts an animation that would move the page afterwards.
  await expectSettledScroll(page)
}

for (const width of [390, 320]) {
  test.describe(`${width}px touch viewport`, () => {
    test.use({ viewport: { width, height: 740 } })

    test(`the hero lets vertical touch reach the page at ${width}px`, async ({
      page,
      browserName
    }) => {
      await openHome(page)
      const graph = page.locator('#hero-graph')
      const canvas = graph.locator('canvas')
      const find = page.locator('#hero-find')
      await find.fill('yargs')
      const yargs = await selectedPoint(page)
      await find.fill('chalk')
      await expectPackage(page, 'chalk')
      await canvas.scrollIntoViewIfNeeded()
      await expect(graph).toHaveCSS('touch-action', 'pan-y')

      // Playwright exposes touch movement through Chromium's CDP session.
      if (browserName === 'chromium') {
        const box = (await canvas.boundingBox())!
        const before = await scrollY(page)
        await swipe(
          page,
          { x: box.x + box.width / 2, y: box.y + box.height * 0.8 },
          { x: 0, y: -144 }
        )
        await expect.poll(() => scrollY(page)).toBeGreaterThan(before + 80)
        await expectSettledScroll(page)
        // Scrolling over the graph is not a choice.
        await expectPackage(page, 'chalk')
      }
      await canvas.tap({ position: yargs })
      await expectPackage(page, 'yargs')
    })

    test('categories pan sideways and filter without taking over touch scrolling', async ({
      page,
      browserName
    }) => {
      await page.goto('/gallery/', { waitUntil: 'domcontentloaded' })
      const menu = page.getByRole('button', { name: 'Menu' })
      const last = page
        .getByRole('navigation', { name: 'Primary', exact: true })
        .getByRole('link', { name: 'Storybook' })
      const beforeMenu = await scrollY(page)
      await expect(last).toBeHidden()
      await menu.tap()
      await expect(last).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
      await expect(last).toBeHidden()
      await expect(menu).toBeFocused()
      expect(await scrollY(page)).toBe(beforeMenu)

      const gallery = '/gallery/?section=vanilla#examples'
      await page.goto(gallery)

      const categories = page.getByRole('group', { name: 'Categories' })
      const frameworks = categories.getByRole('button', {
        name: 'Frameworks and performance'
      })
      const basicCard = page.locator('[data-example-id="vanilla-basic"]')
      const basicLink = basicCard.getByRole('link', { name: /^Open example:/ })

      // The fragment scrolls the page once its fonts and layout are ready.
      await expectSettledScroll(page)
      const start = await scrollY(page)
      await frameworks.focus()
      await expect(frameworks).toBeInViewport({ ratio: 0.98 })
      expect(
        await categories.evaluate((node) => node.scrollLeft)
      ).toBeGreaterThan(20)
      expect(await scrollY(page)).toBe(start)
      await frameworks.tap()
      await expect(page).toHaveURL(/section=vanilla&task=frameworks#examples$/)
      await expect(page.locator('.example-section:visible h2')).toHaveText(
        'Frameworks and performance'
      )

      const cardHeading = basicCard.getByRole('heading')
      await cardHeading.scrollIntoViewIfNeeded()
      await expect(basicCard).toHaveCSS('outline-style', 'none')
      // A keyboard user sees the whole card marked.
      await basicCard.getByRole('link', { name: /^View source:/ }).focus()
      await page.keyboard.press('Shift+Tab')
      await expect(basicLink).toBeFocused()
      await expect(basicCard).toHaveCSS('outline-style', 'solid')

      if (browserName === 'chromium') {
        const beforeVertical = await scrollY(page)
        await swipe(page, { x: width - 3, y: 620 }, { x: 0, y: -174 })
        await expect
          .poll(() => scrollY(page))
          .toBeGreaterThan(beforeVertical + 80)
        // A tap during momentum stops the scroll before it can open a link.
        await expectSettledScroll(page)
      }

      await basicLink.tap()
      await expect(page.locator('body')).toHaveAttribute(
        'data-example-id',
        'vanilla-basic'
      )
    })

    test(`examples scroll in the page and return to the same card at ${width}px`, async ({
      page
    }) => {
      test.setTimeout(60_000)
      await page.goto('/gallery/', { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'Menu' }).tap()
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
        await expectPageScroll(page)
        await link.evaluate((node) => {
          node.scrollIntoView({ block: 'center', behavior: 'instant' })
        })
        await expect
          .poll(() =>
            link.evaluate((node) => {
              const box = node.getBoundingClientRect()
              return node.contains(
                document.elementFromPoint(
                  box.left + box.width / 2,
                  box.top + box.height / 2
                )
              )
            })
          )
          .toBe(true)
        const id = await card.getAttribute('data-example-id')
        // Text above the card can change height while the web font loads, so
        // compare where the card sits on screen, not the page offset.
        const linkTop = () =>
          link.evaluate((node) => node.getBoundingClientRect().top)
        const returnTop = await linkTop()
        await link.tap()
        await expect(page).toHaveURL(exampleUrl)
        await expect(page.locator('body')).toHaveAttribute(
          'data-example-id',
          id!
        )
        await page.goBack({ waitUntil: 'domcontentloaded' })
        await expect(page).toHaveURL(/\/gallery\/#examples$/)
        await expect
          .poll(async () => Math.abs((await linkTop()) - returnTop))
          .toBeLessThanOrEqual(2)
        await expect(link).toBeInViewport()
        await expectPageScroll(page)
      }
    })
  })
}

test.describe('desktop gallery', () => {
  test.use({
    hasTouch: false,
    isMobile: false,
    viewport: { width: 1440, height: 900 }
  })

  test('keeps the categories beside the example cards', async ({ page }) => {
    await page.goto('/gallery/#examples')
    const chapter = page.locator('#chapter-frameworks')
    await chapter.scrollIntoViewIfNeeded()
    await expect(
      page.getByRole('group', { name: 'Categories' })
    ).toBeInViewport({ ratio: 0.98 })
    const card = chapter.locator('[data-example-id="vanilla-basic"]')
    const preview = card.locator('.example-preview')
    const idleBorder = await preview.evaluate(
      (node) => getComputedStyle(node).borderTopColor
    )
    await card.hover()
    await expect(preview).not.toHaveCSS('border-top-color', idleBorder)
    await card.getByRole('link', { name: /^Open example:/ }).click()
    await expect(page.locator('body')).toHaveAttribute(
      'data-example-id',
      'vanilla-basic'
    )
  })
})
