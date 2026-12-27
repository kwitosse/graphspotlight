import { expect, test, type Page } from '@playwright/test'
import {
  chooseService,
  colorOf,
  expectService,
  expectedService,
  fillOf,
  openHome,
  serviceIds,
  servicePoint
} from './support/hero'

const picker = (page: Page) =>
  page.getByRole('combobox', { name: 'Choose a service' })
const tour = (page: Page) => page.locator('#hero-tour')
const openApp = (page: Page) =>
  page.getByRole('link', { name: 'Open the service map app' })

test('the list offers every service and describes the chosen one in text', async ({
  page
}) => {
  await openHome(page)
  await expect(picker(page).getByRole('option')).toHaveText(
    serviceIds.map((id) => expectedService(id).label)
  )
  for (const id of serviceIds) {
    await chooseService(page, id)
    // The chosen service always has its full color.
    await expect.poll(() => fillOf(page, id)).toBe(colorOf(id))
  }
})

test('the services are large enough to read and touch', async ({ page }) => {
  await openHome(page)
  for (const width of [320, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    // The Canvas follows its host a moment after the resize.
    await expect
      .poll(() =>
        page
          .locator('#hero-graph')
          .evaluate(
            (host) =>
              host.querySelector('canvas')!.clientWidth === host.clientWidth
          )
      )
      .toBe(true)
    const points = await Promise.all(
      serviceIds.map((id) => servicePoint(page, id))
    )
    for (const [index, point] of points.entries()) {
      expect(point.radius, `${width}px`).toBeGreaterThan(width < 390 ? 20 : 24)
      for (const other of points.slice(index + 1))
        expect(
          Math.hypot(point.x - other.x, point.y - other.y),
          `${width}px`
        ).toBeGreaterThan(point.radius + other.radius + 16)
    }
  }
})

test('the keyboard reaches the list, the tour and the app link in order', async ({
  page
}) => {
  await openHome(page)
  await page.locator('#install-copy').focus()
  await page.keyboard.press('Tab')
  await expect(picker(page)).toBeFocused()
  await chooseService(page, 'orders')
  await page.keyboard.press('Tab')
  await expect(tour(page)).toBeFocused()
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
  await page.keyboard.press('Tab')
  await expect(openApp(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/react\/service-map\/index\.html$/)
})

test('the chosen service survives an appearance change and a cached page, and is released on exit', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openHome(page)
  await chooseService(page, 'shipping')
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expectService(page, 'shipping')
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true })
    )
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true })
    )
  })
  await expectService(page, 'shipping')
  await chooseService(page, 'search')

  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: false })
    )
  )
  await expect(page.locator('#hero-graph canvas')).toHaveCount(0)
  await expect(page.locator('#hero-service')).toBeDisabled()
  await expect(tour(page)).toBeHidden()
  await expect(page.locator('#hero-calls')).toHaveText(
    'Reload this page to explore the services.'
  )
  expect(errors).toEqual([])
})

test('the hero controls stay in the page with a visible outline at narrow widths', async ({
  page
}) => {
  await openHome(page)
  // The longest text must wrap as well.
  await chooseService(page, 'notify')
  for (const appearance of ['light', 'dark']) {
    await page
      .getByLabel('Appearance', { exact: true })
      .selectOption(appearance)
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 844 })
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      for (const control of [picker(page), tour(page), openApp(page)]) {
        await control.blur()
        await control.focus()
        await expect(control).toBeFocused()
        await expect(control).toBeInViewport({ ratio: 0.98 })
        await expect(control).toHaveCSS('outline-style', 'solid')
        const bounds = (await control.boundingBox())!
        // Firefox reports 43.99997 for a height of 44.
        expect(bounds.height).toBeGreaterThan(43.99)
        expect(bounds.x).toBeGreaterThanOrEqual(0)
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
      }
      for (const text of ['#hero-name', '#hero-about', '#hero-calls'])
        expect(
          await page
            .locator(text)
            .evaluate((node) => node.scrollWidth <= node.clientWidth)
        ).toBe(true)
    }
  }
})

test('the tour moves on, waits while paused or out of view, and stays quiet for screen readers', async ({
  page
}) => {
  // Skipping ahead fires the timers without painting every frame in between.
  await page.clock.install()
  await openHome(page)
  const name = page.locator('#hero-name')
  await expect(tour(page)).toHaveAccessibleName('Pause')
  // Changes that nobody asked for must not be read out.
  await expect(page.locator('.stage-facts')).toHaveAttribute('aria-live', 'off')
  const seen = new Set<string>()
  for (let stop = 0; stop < 3; stop++) {
    const before = (await name.textContent())!
    seen.add(before)
    await page.clock.fastForward(3700)
    await expect(name).not.toHaveText(before)
    await expectService(page, await picker(page).inputValue())
  }
  expect(seen.size).toBe(3)

  await tour(page).click()
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
  await expect(page.locator('.stage-facts')).toHaveAttribute(
    'aria-live',
    'polite'
  )
  const paused = (await name.textContent())!
  await page.clock.fastForward(15_000)
  await expect(name).toHaveText(paused)
  await tour(page).click()
  await page.clock.fastForward(3700)
  await expect(name).not.toHaveText(paused)

  await page.locator('footer').scrollIntoViewIfNeeded()
  await expect(page.locator('#hero-graph')).not.toBeInViewport()
  await page.clock.runFor(100)
  const hidden = (await name.textContent())!
  await page.clock.fastForward(15_000)
  await expect(name).toHaveText(hidden)

  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await expect(page.locator('#hero-graph')).toBeInViewport()
  await expect
    .poll(async () => {
      await page.clock.fastForward(1000)
      return name.textContent()
    })
    .not.toBe(hidden)
  // A choice takes over from the tour.
  await chooseService(page, 'inventory')
  await page.clock.fastForward(15_000)
  await expectService(page, 'inventory')
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
})

test('requests run along the calls, and stand still with reduced motion', async ({
  page
}) => {
  const picture = () =>
    page
      .locator('#hero-graph canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await openHome(page)
  await chooseService(page, 'checkout')
  await page.waitForTimeout(700)
  const moving = await picture()
  await expect.poll(async () => (await picture()) !== moving).toBe(true)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openHome(page)
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
  await expectService(page, 'checkout')
  await chooseService(page, 'orders')
  await page.waitForTimeout(700)
  const settled = await picture()
  await page.waitForTimeout(600)
  expect(await picture()).toBe(settled)
  // Someone who wants to see the tour can still start it.
  await tour(page).click()
  await expect(page.locator('#hero-name')).not.toHaveText('Orders')
})

test('pointing and clicking select a service', async ({ page }) => {
  await openHome(page)
  const canvas = page.locator('#hero-graph canvas')
  const at = async (id: string) => {
    const { x, y } = await servicePoint(page, id)
    return { x, y }
  }
  await canvas.hover({ position: await at('payments') })
  await expectService(page, 'payments')
  await canvas.click({ position: await at('orders') })
  await expectService(page, 'orders')

  // Away from the services nothing changes.
  await canvas.hover({ position: { x: 3, y: 3 } })
  await canvas.click({ position: { x: 1, y: 1 } })
  await expectService(page, 'orders')
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
})

test('the wheel scrolls the page and dragging leaves the graph in place', async ({
  page
}) => {
  await openHome(page)
  await chooseService(page, 'search')
  const canvas = page.locator('#hero-graph canvas')
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 60)
  await page.mouse.up()
  await page.mouse.wheel(0, 300)
  await expect
    .poll(() => page.evaluate(() => scrollY))
    .toBeGreaterThanOrEqual(250)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await page.mouse.move(1, 1)
  for (const id of ['checkout', 'search']) {
    await chooseService(page, id)
    await expect.poll(() => fillOf(page, id)).toBe(colorOf(id))
  }
})
