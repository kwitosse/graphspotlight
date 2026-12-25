import { expect, test, type Page } from '@playwright/test'
import { tabToControl } from './support/keyboard.js'
import { writeFile } from 'node:fs/promises'

const key = 'graphora:appearance:v1'
const evidence = process.env.GRAPHORA_APPEARANCE_EVIDENCE
const root = (page: Page) => page.locator('html')
async function open(page: Page) {
  await page.goto('/react/explorer/')
  await expect(page.locator('canvas')).toBeVisible()
}
// Client-kind fill per appearance: #0c0c09 on light, #d5dde9 on dark (distinct from the #e3e9f3 outline).
async function kindPixels(page: Page, [r, g, b] = [12, 12, 9]) {
  return page.locator('canvas').evaluate(
    (canvas: HTMLCanvasElement, [r, g, b]) => {
      const pixels = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height).data
      const points: number[] = []
      // Exact Client-kind fill: excludes appearance-dependent outlines/text.
      for (let offset = 0; offset < pixels.length; offset += 4)
        if (
          pixels[offset] === r &&
          pixels[offset + 1] === g &&
          pixels[offset + 2] === b
        )
          points.push(offset)
      return points
    },
    [r, g, b]
  )
}

test('appearance preserves the live graph, camera, dragged positions and exploration state', async ({
  page
}) => {
  await open(page)
  await page.getByLabel('Layout', { exact: true }).selectOption('grid')
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  const canvas = page.locator('canvas')
  const box = (await canvas.boundingBox())!
  const zoom =
    Number(
      (await page.getByLabel('Zoom level').textContent())!.replace('%', '')
    ) / 100
  const start = {
    x: box.x + box.width / 2 - 232.5 * zoom,
    y: box.y + box.height / 2 - 120 * zoom
  }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 65, start.y + 40, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('img', { name: /^Commerce dependencies/ }).focus()
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  // "checkout" matches Storefront and Orders, so the measured Client fill
  // stays undimmed by the canvas search highlight.
  await page.getByLabel('Find a component', { exact: true }).fill('checkout')
  await page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
    .click()
  await canvas.evaluate((element) => {
    element.dataset.retainedInstance = 'original'
  })
  // The highlight fades in, so measure only once the picture stands still.
  let before = await kindPixels(page)
  await expect
    .poll(
      async () => {
        const previous = before
        before = await kindPixels(page)
        return before.length > 10 && String(before) === String(previous)
      },
      { intervals: [250] }
    )
    .toBe(true)
  const zoomBefore = await page.getByLabel('Zoom level').textContent()
  const tableBefore = await page
    .getByRole('table', { name: 'Source graph items' })
    .textContent()
  for (const mode of ['dark', 'light', 'system']) {
    await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
    await expect(canvas).toHaveAttribute('data-retained-instance', 'original')
    await expect(page.locator('canvas')).toHaveCount(1)
    await expect(
      page.getByLabel('Find a component', { exact: true })
    ).toHaveValue('checkout')
    await expect(page.getByLabel('Layout', { exact: true })).toHaveValue('grid')
    await expect(
      page.getByRole('heading', { name: 'Orders', exact: true })
    ).toBeVisible()
    await expect(page.getByLabel('Zoom level')).toHaveText(zoomBefore!)
    // Color-dependent anti-aliasing can shift the exact-fill edge by one
    // pixel. Check interior coverage both ways; keep exact light-mode pixels.
    if (mode === 'dark') {
      const width = await canvas.evaluate(
        (element: HTMLCanvasElement) => element.width
      )
      const neighbors = [-4, 4, -4 * width, 4 * width]
      const interiorMatches = (from: Set<number>, to: Set<number>) =>
        [...from].every(
          (offset) =>
            !neighbors.every((delta) => from.has(offset + delta)) ||
            to.has(offset)
        )
      const light = new Set(before)
      await expect
        .poll(async () => {
          const dark = new Set(await kindPixels(page, [213, 221, 233]))
          return (
            dark.size > 10 &&
            interiorMatches(light, dark) &&
            interiorMatches(dark, light)
          )
        })
        .toBe(true)
    } else await expect.poll(() => kindPixels(page)).toEqual(before)
    expect(
      await page
        .getByRole('table', { name: 'Source graph items' })
        .textContent()
    ).toBe(tableBefore)
  }
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('checkout')
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
})

test('investigation, path, table and type-filter state survive System OS changes', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page)
  await page.getByRole('checkbox', { name: 'Messaging', exact: true }).uncheck()
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByLabel('Path source').selectOption('storefront')
  await page.getByLabel('Path target').selectOption('postgres')
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await page.getByText('Dependency investigations', { exact: true }).click()
  await page
    .getByRole('combobox', { name: /^Investigation scope/ })
    .selectOption('source')
  await page
    .getByRole('button', { name: 'Top 5 PageRank', exact: true })
    .click()
  await page
    .getByLabel('Search nodes and edges', { exact: true })
    .fill('orders')
  const result = await page
    .getByRole('region', {
      name: 'Explorer investigation results',
      exact: true
    })
    .textContent()
  const path = await page.locator('.highlight-result').textContent()
  const rows = await page
    .getByRole('table', { name: 'Source graph items' })
    .textContent()
  const canvas = page.locator('canvas')
  await canvas.evaluate((element) => {
    element.dataset.retainedInstance = 'system-original'
  })
  for (const mode of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: mode as 'dark' | 'light' })
    await expect(root(page)).toHaveAttribute('data-graphora-theme', mode)
    await expect(canvas).toHaveAttribute(
      'data-retained-instance',
      'system-original'
    )
    await expect(
      page.getByRole('checkbox', { name: 'Messaging', exact: true })
    ).not.toBeChecked()
    await expect(
      page.getByLabel('Search nodes and edges', { exact: true })
    ).toHaveValue('orders')
    await expect(
      page.getByRole('combobox', { name: /^Investigation scope/ })
    ).toHaveValue('source')
    await expect(page.getByLabel('Path target')).toHaveValue('postgres')
    expect(
      await page
        .getByRole('region', {
          name: 'Explorer investigation results',
          exact: true
        })
        .textContent()
    ).toBe(result)
    expect(await page.locator('.highlight-result').textContent()).toBe(path)
    expect(
      await page
        .getByRole('table', { name: 'Source graph items' })
        .textContent()
    ).toBe(rows)
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) =>
          Array.from(element.getContext('2d')!.getImageData(0, 0, 1, 1).data)
        )
      )
      .toEqual(mode === 'dark' ? [10, 16, 32, 255] : [255, 255, 255, 255])
  }
})

test('System follows OS and an explicit shared choice takes priority over a legacy value', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.addInitScript(() =>
    localStorage.setItem('graphora:own-data:appearance:v1', 'light')
  )
  await open(page)
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'system'
  )
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'light')
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await page.reload()
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
  await page.getByLabel('Appearance', { exact: true }).selectOption('system')
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(
    'system'
  )
  await page.reload()
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'light')
  expect(
    await page.evaluate(() =>
      localStorage.getItem('graphora:own-data:appearance:v1')
    )
  ).toBe('light')
})

for (const edge of ['malformed', 'denied'])
  test(`${edge} storage falls back and remains usable`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(
      ({ edge, key }) => {
        if (edge === 'malformed') localStorage.setItem(key, '{"dark":true}')
        else
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('denied', 'SecurityError')
            }
          })
      },
      { edge, key }
    )
    await open(page)
    await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
      'system'
    )
    await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
    await page.getByLabel('Appearance', { exact: true }).selectOption('light')
    await expect(root(page)).toHaveAttribute('data-graphora-theme', 'light')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(root(page)).toHaveAttribute('data-graphora-theme', 'light')
  })

test('later selection, filtering, layout, resize and navigation retain appearance with one listener', async ({
  page
}) => {
  await page.addInitScript(() => {
    const native = window.matchMedia.bind(window)
    window.matchMedia = (query) => {
      const media = native(query)
      const add = media.addEventListener.bind(media)
      const remove = media.removeEventListener.bind(media)
      let count = 0
      media.addEventListener = (
        ...args: Parameters<MediaQueryList['addEventListener']>
      ) => {
        if (query === '(prefers-color-scheme: dark)' && args[0] === 'change')
          document.documentElement.dataset.appearanceListeners = String(++count)
        add(...args)
      }
      media.removeEventListener = (
        ...args: Parameters<MediaQueryList['removeEventListener']>
      ) => {
        if (query === '(prefers-color-scheme: dark)' && args[0] === 'change')
          document.documentElement.dataset.appearanceListeners = String(--count)
        remove(...args)
      }
      return media
    }
  })
  await open(page)
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  for (const dataset of ['commerce', 'workspace', 'commerce']) {
    await page.goto(`/react/explorer/?dataset=${dataset}`)
    await expect(page.locator('canvas')).toHaveCount(1)
    await expect(root(page)).toHaveAttribute('data-appearance-listeners', '1')
    await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
      'dark'
    )
    const kind = page.getByRole('checkbox', {
      name: dataset === 'commerce' ? 'Messaging' : 'Package',
      exact: true
    })
    await kind.uncheck()
    await kind.check()
    await page.locator('.component-list button').first().click()
    await page.getByLabel('Layout', { exact: true }).selectOption('grid')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
    await expect
      .poll(() =>
        page
          .locator('canvas')
          .evaluate((element: HTMLCanvasElement) =>
            Array.from(element.getContext('2d')!.getImageData(0, 0, 1, 1).data)
          )
      )
      .toEqual([10, 16, 32, 255])
    await expect(root(page)).toHaveAttribute('data-appearance-listeners', '1')
  }
})

test('head and actual static selector resolve while the app module is paused', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.addInitScript(() =>
    localStorage.setItem('graphora:explorer:appearance:v1', 'dark')
  )
  let release!: () => void
  const paused = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/assets/*.js', async (route) => {
    await paused
    await route.continue()
  })
  await page.goto('/react/explorer/', { waitUntil: 'commit' })
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
  await expect(
    page.getByRole('navigation', { name: 'Example documentation' })
  ).toBeVisible()
  await expect(page.locator('#root').getByRole('status')).toHaveText(
    /Loading the dependency explorer/
  )
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(
    'dark'
  )
  if (evidence) {
    const session = await page.context().newCDPSession(page)
    const shot = await session.send('Page.captureScreenshot')
    await writeFile(
      `${evidence}/paused-entry.png`,
      Buffer.from(shot.data, 'base64')
    )
    await session.detach()
  }
  release()
  await expect(page.locator('canvas')).toBeVisible()
})

for (const width of [320, 390, 1440])
  for (const mode of ['light', 'dark'])
    test(`${width} ${mode} native capture and keyboard reading order`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 1000 })
      await open(page)
      await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
      await expect(root(page)).toHaveAttribute('data-graphora-theme', mode)
      await page.getByLabel('Appearance', { exact: true }).focus()
      await page.keyboard.press('Tab')
      await expect(
        page.getByRole('link', { name: 'Real workspace showcase', exact: true })
      ).toBeFocused()
      const search = page.getByLabel('Find a component', { exact: true })
      await search.focus()
      await page.keyboard.type('orders')
      await expect(search).toHaveValue('orders')
      await expect(search).toBeFocused()
      await page
        .locator('.component-list')
        .getByRole('button', { name: /^Orders/ })
        .click()
      const geometry = await page.locator('canvas').boundingBox()
      expect(geometry!.width).toBeGreaterThan(250)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
      const form = await search.boundingBox()
      expect(form!.y).toBeLessThan(geometry!.y)
      if (width < 1150) {
        await page.locator('.canvas-inspector-link').click()
        await expect(
          page.getByRole('heading', { name: 'Orders', exact: true })
        ).toBeInViewport()
      }
      await page.evaluate(() => scrollTo(0, 0))
      if (evidence)
        await page.screenshot({
          path: `${evidence}/${width}-${mode}.png`,
          fullPage: true
        })
    })

for (const mode of ['light', 'dark'])
  test(`${mode} selected hovered and highlighted label contrast`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await open(page)
    await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
    await page.getByLabel('Layout', { exact: true }).selectOption('grid')
    await page.getByLabel('Find a component', { exact: true }).fill('orders')
    await page
      .locator('.component-list')
      .getByRole('button', { name: /^Orders/ })
      .click()
    await page
      .getByRole('button', { name: 'Highlight direct relations', exact: true })
      .click()
    await expect(page.locator('.highlight-result')).toContainText(
      '5 direct relations highlighted.'
    )
    const canvas = page.locator('canvas')
    await canvas.scrollIntoViewIfNeeded()
    const bounds = (await canvas.boundingBox())!
    await page.mouse.move(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2
    )
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) =>
          Array.from(element.getContext('2d')!.getImageData(0, 0, 1, 1).data)
        )
      )
      .toEqual(mode === 'dark' ? [10, 16, 32, 255] : [255, 255, 255, 255])
    if (evidence)
      await page.screenshot({
        path: `${evidence}/1440-${mode}-highlight-hover.png`,
        fullPage: true
      })
  })

test('Commerce reference scene preserves Orders while Payments has keyboard focus', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await open(page)
  const search = page.getByLabel('Find a component')
  const list = page.locator('.component-list')
  const orders = list.getByRole('button', { name: /^Orders/ })
  const payments = list.getByRole('button', { name: /^Payments/ })
  const inspector = page.getByRole('complementary', {
    name: 'Selection details'
  })
  const canvas = page.locator('canvas')
  await page.getByLabel('Layout', { exact: true }).selectOption('grid')
  await page.getByRole('button', { name: 'Fit graph' }).click()
  await search.fill('Orders')
  await orders.click()
  await page.getByRole('button', { name: 'Fit graph' }).click()
  await page.getByRole('button', { name: 'Trace Orders → Payments' }).click()
  await expect(inspector.getByRole('heading', { name: 'Orders' })).toBeVisible()
  await expect(page.locator('.path-endpoints li')).toHaveText([
    'Orders',
    'Payments'
  ])
  await page.mouse.move(0, 0)
  await page.evaluate(() => scrollTo(0, 0))
  if (evidence)
    await page.screenshot({ path: `${evidence}/commerce-light.png` })

  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
  if (evidence) {
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: `${evidence}/commerce-dark.png` })
  }
  await page.getByLabel('Appearance', { exact: true }).selectOption('light')
  await search.clear()
  // Tab through actual DOM controls without activating either service.
  await focusOrdersWithTab(page, orders)
  await page.keyboard.press('Tab')
  await expect(payments).toBeFocused()
  await expect(orders).toHaveAttribute('aria-pressed', 'true')
  await expect(payments).toHaveAttribute('aria-pressed', 'false')
  await expect(inspector.getByRole('heading', { name: 'Orders' })).toBeVisible()
  // The selected node uses the same blue, so compare with and without focus.
  const bluePixels = () =>
    canvas.evaluate(async (element: HTMLCanvasElement) => {
      for (let frame = 0; frame < 2; frame++)
        await new Promise((resolve) => requestAnimationFrame(resolve))
      const data = element
        .getContext('2d')!
        .getImageData(0, 0, element.width, element.height).data
      let pixels = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 50 && data[i + 1] === 79 && data[i + 2] === 229)
          pixels++
      }
      return pixels
    })
  await payments.blur()
  const withoutFocus = await bluePixels()
  await payments.focus()
  await expect(payments).toBeFocused()
  await expect.poll(bluePixels).toBeGreaterThan(withoutFocus + 12)
  if (evidence) {
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: `${evidence}/commerce-focus.png` })
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await search.fill('Orders')
  await page.getByRole('button', { name: 'Fit graph' }).click()
  await expect(page.locator('.path-endpoints li')).toHaveText([
    'Orders',
    'Payments'
  ])
  await expect(orders).toHaveAttribute('aria-pressed', 'true')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  if (evidence) {
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({
      path: `${evidence}/commerce-narrow.png`,
      fullPage: true
    })
  }
})

async function focusOrdersWithTab(
  page: Page,
  orders: ReturnType<Page['locator']>
) {
  await page.getByRole('checkbox', { name: 'Messaging', exact: true }).focus()
  for (let step = 0; step < 5; step++) await tabToControl(page)
  await expect(orders).toBeFocused()
}

test('appearance follows a shared preference across the product and docs', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const appearance = page.getByRole('combobox', {
    name: 'Appearance',
    exact: true
  })
  await appearance.selectOption('dark')
  await page
    .getByRole('link', { name: 'All demos and examples', exact: true })
    .click()
  await expect(appearance).toHaveValue('dark')
  await page
    .getByRole('link', { name: 'Trace a request from shop to payment' })
    .click()
  for (const navigate of [
    () =>
      page
        .getByRole('link', { name: 'Build your first graph', exact: true })
        .click(),
    () => page.goto('/vanilla/csv-import/')
  ]) {
    await expect(appearance).toHaveValue('dark')
    await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
    await navigate()
  }
  await expect(appearance).toHaveValue('dark')
  await appearance.selectOption('system')
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'light')
  await page.goto('/docs/getting-started/')
  await expect(appearance).toHaveValue('system')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(root(page)).toHaveAttribute('data-graphora-theme', 'dark')
})
