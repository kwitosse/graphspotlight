import { expect, test, type Page } from '@playwright/test'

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
        await swipe(
          page,
          { x: box.x + box.width / 2, y: box.y + box.height * 0.8 },
          { x: 0, y: -144 }
        )
        await expect.poll(() => scrollY(page)).toBeGreaterThan(before + 80)
      }
    })

    test('chapter navigation jumps from Basic Vanilla Graph without taking over touch scrolling', async ({
      page,
      browserName
    }) => {
      await page.goto('/gallery/', { waitUntil: 'domcontentloaded' })
      const rail = page.locator('.site-nav .site-links')
      const playground = rail.getByRole('link', { name: 'Playground' })
      const beforeHorizontal = await scrollY(page)
      await playground.focus()
      await expect(playground).toBeFocused()
      await expect
        .poll(() => rail.evaluate((node) => node.scrollLeft))
        .toBeGreaterThan(20)
      expect(await scrollY(page)).toBe(beforeHorizontal)

      const gallery = '/gallery/?section=vanilla#examples'
      await page.goto(gallery)

      const jump = page.getByRole('form', { name: 'Navigate example chapters' })
      const picker = jump.getByLabel('Jump to chapter')
      const go = jump.getByRole('button', { name: 'Go to chapter' })
      const task = page.getByLabel('Browse by task')
      const basicCard = page.locator('[data-example-id="vanilla-basic"]')
      const basicLink = basicCard.getByRole('link', { name: /^Open example:/ })

      await task.selectOption('first-graph')
      await expect(jump).toBeHidden()
      await expect(basicCard).toBeVisible()
      await task.selectOption('')
      await expect(page).toHaveURL(/section=vanilla#examples$/)
      const cardHeading = basicCard.getByRole('heading')
      await cardHeading.scrollIntoViewIfNeeded()
      await expect(jump).toBeInViewport({ ratio: 1 })

      const idleBorder = await basicCard.evaluate(
        (node) => getComputedStyle(node).borderTopColor
      )
      await cardHeading.tap()
      await expect(basicCard).toHaveCSS('border-top-color', idleBorder)
      await basicLink.focus()
      await expect(basicLink).toBeFocused()
      await expect(basicCard).not.toHaveCSS('border-top-color', idleBorder)

      await picker.focus()
      const start = await scrollY(page)
      await picker.selectOption('style')
      await expect(picker).toBeFocused()
      expect(await scrollY(page)).toBe(start)
      await page.keyboard.press('Tab')
      await expect(go).toBeFocused()
      await page.keyboard.press('Enter')
      const design = page.getByRole('heading', {
        name: 'Design nodes and links'
      })
      await expect(design).toBeFocused()
      await expect(design).toBeInViewport()
      expect(await scrollY(page)).toBeLessThan(start - 500)
      await expect
        .poll(async () => {
          const headingBox = (await design.boundingBox())!
          const jumpBox = (await jump.boundingBox())!
          return headingBox.y - (jumpBox.y + jumpBox.height)
        })
        .toBeGreaterThanOrEqual(0)

      await picker.selectOption('first-graph')
      await go.tap()
      const integrate = page.getByRole('heading', {
        name: 'Integrate with your app'
      })
      await expect(integrate).toBeFocused()
      await expect(integrate).toBeInViewport()
      await expect(page).toHaveURL(/section=vanilla#examples$/)

      if (browserName === 'chromium') {
        const beforeVertical = await scrollY(page)
        await swipe(page, { x: width - 3, y: 620 }, { x: 0, y: -174 })
        await expect
          .poll(() => scrollY(page))
          .toBeGreaterThan(beforeVertical + 80)
        await expect(jump).toBeInViewport({ ratio: 1 })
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
        await summary.press('Enter')
        await expect(features).not.toHaveAttribute('open')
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

test.describe('desktop gallery', () => {
  test.use({
    hasTouch: false,
    isMobile: false,
    viewport: { width: 1440, height: 900 }
  })

  test('retains the chapter links beside the example cards', async ({
    page
  }) => {
    await page.goto('/gallery/#examples')
    await expect(
      page.getByRole('form', { name: 'Navigate example chapters' })
    ).toBeHidden()
    const chapter = page.locator('#chapter-first-graph')
    await chapter.getByRole('link', { name: 'Filters ↑' }).click()
    await expect(
      page.getByRole('heading', { name: 'Example library' })
    ).toBeInViewport()
    const card = chapter.locator('[data-example-id="vanilla-basic"]')
    const idleBorder = await card.evaluate(
      (node) => getComputedStyle(node).borderTopColor
    )
    await card.hover()
    await expect(card).not.toHaveCSS('border-top-color', idleBorder)
    await card.getByRole('link', { name: /^Open example:/ }).click()
    await expect(page.locator('body')).toHaveAttribute(
      'data-example-id',
      'vanilla-basic'
    )
  })
})
