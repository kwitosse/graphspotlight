import { expect, test, type Page } from '@playwright/test'
import {
  expectPackage,
  expectedPackage,
  openHome,
  packageNames,
  selectedPoint
} from './support/hero'

const find = (page: Page) =>
  page.getByRole('combobox', { name: 'Find a package' })
const tour = (page: Page) => page.locator('#hero-tour')

test('the search offers every package and describes the chosen one in text', async ({
  page
}) => {
  await openHome(page)
  const names = [...new Set(packageNames)].sort()
  expect(packageNames).toHaveLength(269)
  expect(
    await page
      .locator('#hero-packages option')
      .evaluateAll((options) =>
        options.map((option) => (option as HTMLOptionElement).value).sort()
      )
  ).toEqual(names)

  // One close to jest, one that many need, one far away, one without needs.
  for (const name of ['jest-cli', 'chalk', 'semver', 'ms', '@babel/core']) {
    await find(page).fill(name)
    await expectPackage(page, name)
    const open = page.getByRole('link', { name: 'Open in the npm explorer' })
    const hash = await open.evaluate((link: HTMLAnchorElement) => link.hash)
    const target = new URLSearchParams(hash.slice(1))
    expect(target.get('package')).toMatch(/^jest@\d/)
    expect(target.get('show')).toBe(expectedPackage(name).show)
  }
  // Half a name keeps the last package.
  await find(page).fill('@babel/cor')
  await expectPackage(page, '@babel/core')
  await find(page).fill('jest')
  await expect(page.locator('#hero-name')).toHaveText('jest')
  await expect(page.locator('#hero-facts')).toHaveText(
    'Installs 268 other packages.'
  )
})

test('the keyboard reaches the search, the tour and the explorer link in order', async ({
  page
}) => {
  await openHome(page)
  await page.locator('#install-copy').focus()
  await page.keyboard.press('Tab')
  await expect(find(page)).toBeFocused()
  await page.keyboard.type('semver')
  await expectPackage(page, 'semver')
  // Close the native suggestions of the browser before moving on.
  await page.keyboard.press('Escape')
  await find(page).fill('semver')
  await page.keyboard.press('Tab')
  await expect(tour(page)).toBeFocused()
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Open in the npm explorer' })
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/react\/npm-explorer\/index\.html#package=/)
})

test('the chosen package survives an appearance change and a cached page, and is released on exit', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openHome(page)
  await find(page).fill('chalk')
  await expectPackage(page, 'chalk')
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expectPackage(page, 'chalk')
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true })
    )
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true })
    )
  })
  await expect(find(page)).toHaveValue('chalk')
  await expectPackage(page, 'chalk')
  await find(page).fill('yargs')
  await expectPackage(page, 'yargs')

  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: false })
    )
  )
  await expect(page.locator('#hero-graph canvas')).toHaveCount(0)
  await expect(page.locator('#hero-find')).toBeDisabled()
  await expect(tour(page)).toBeHidden()
  await expect(page.locator('#hero-facts')).toHaveText(
    'Reload this page to explore the packages.'
  )
  expect(errors).toEqual([])
})

test('the hero controls stay in the page with a visible outline at narrow widths', async ({
  page
}) => {
  await openHome(page)
  // The longest name must wrap as well.
  const longest = packageNames.reduce((a, b) => (b.length > a.length ? b : a))
  await find(page).fill(longest)
  await expectPackage(page, longest)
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
      for (const control of [
        find(page),
        tour(page),
        page.getByRole('link', { name: 'Open in the npm explorer' })
      ]) {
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
      for (const text of ['#hero-name', '#hero-way', '#hero-facts'])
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
    await page.clock.runFor(3300)
    await expect(name).not.toHaveText(before)
    await expectPackage(page, (await name.textContent())!)
  }
  expect(seen.size).toBe(3)

  await tour(page).click()
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
  await expect(page.locator('.stage-facts')).toHaveAttribute(
    'aria-live',
    'polite'
  )
  const paused = (await name.textContent())!
  await page.clock.runFor(15_000)
  await expect(name).toHaveText(paused)
  await tour(page).click()
  await page.clock.runFor(3300)
  await expect(name).not.toHaveText(paused)

  await page.locator('footer').scrollIntoViewIfNeeded()
  await expect(page.locator('#hero-graph')).not.toBeInViewport()
  await page.clock.runFor(100)
  const hidden = (await name.textContent())!
  await page.clock.runFor(15_000)
  await expect(name).toHaveText(hidden)

  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await expect(page.locator('#hero-graph')).toBeInViewport()
  await expect
    .poll(async () => {
      await page.clock.runFor(1000)
      return name.textContent()
    })
    .not.toBe(hidden)
  // A search takes over from the tour.
  await find(page).fill('ms')
  await page.clock.runFor(15_000)
  await expectPackage(page, 'ms')
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
})

test('reduced motion starts without the tour and turns the light at once', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.install()
  await openHome(page)
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
  const first = (await page.locator('#hero-name').textContent())!
  await page.clock.runFor(15_000)
  await expect(page.locator('#hero-name')).toHaveText(first)

  await find(page).fill('semver')
  await selectedPoint(page)
  const picture = () =>
    page
      .locator('#hero-graph canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const settled = await picture()
  await page.clock.runFor(1000)
  expect(await picture()).toBe(settled)
  // Someone who wants to see the tour can still start it.
  await tour(page).click()
  await page.clock.runFor(3300)
  await expect(page.locator('#hero-name')).not.toHaveText('semver')
})

test('pointing and clicking select the package under the light', async ({
  page
}) => {
  await openHome(page)
  const canvas = page.locator('#hero-graph canvas')
  const points = new Map<string, { x: number; y: number }>()
  for (const name of ['yargs', 'chalk']) {
    await find(page).fill(name)
    await expectPackage(page, name)
    points.set(name, await selectedPoint(page))
  }
  // Point only, then click after the pointer went past other packages.
  await canvas.hover({ position: points.get('yargs')! })
  await expectPackage(page, 'yargs')
  await canvas.click({ position: points.get('chalk')! })
  await expectPackage(page, 'chalk')

  // Away from the packages nothing changes.
  await canvas.hover({ position: { x: 3, y: 3 } })
  const last = (await page.locator('#hero-name').textContent())!
  await canvas.click({ position: { x: 1, y: 1 } })
  await expect(page.locator('#hero-name')).toHaveText(last)
  await expect(tour(page)).toHaveAccessibleName('Play the tour')
})

test('the wheel scrolls the page and dragging leaves the graph in place', async ({
  page
}) => {
  await openHome(page)
  await find(page).fill('chalk')
  const place = await selectedPoint(page)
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
  await find(page).fill('chalk ')
  await find(page).fill('chalk')
  await expectPackage(page, 'chalk')
  const after = await selectedPoint(page)
  expect(Math.hypot(after.x - place.x, after.y - place.y)).toBeLessThan(1)
})
