import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import {
  expectPackage,
  expectedPackage,
  openHome as open,
  packageNames,
  selectedPoint
} from './support/hero'

// These checks read Canvas pixels at CSS positions.
test.use({ deviceScaleFactor: 1 })

const key = 'graphora:appearance:v1'
const evidence = process.env.GRAPHORA_APPEARANCE_EVIDENCE
const nodeColor = { light: '127,148,226', dark: '109,132,216' }
const accent = { light: '50,79,229', dark: '155,178,255' }
const find = (page: Page) => page.locator('#hero-find')

/** Solid spots of a color, as offsets into the pixels of the hero canvas. */
async function solid(page: Page, color: string): Promise<number[]> {
  return page
    .locator('#hero-graph canvas')
    .evaluate((canvas: HTMLCanvasElement, color) => {
      const { width, height } = canvas
      const { data } = canvas
        .getContext('2d')!
        .getImageData(0, 0, width, height)
      const matches = (i: number) =>
        `${data[i]},${data[i + 1]},${data[i + 2]}` === color
      const points: number[] = []
      // Interiors only: outlines blend with the panel, which changes.
      for (let y = 1; y < height - 1; y++)
        for (let x = 1; x < width - 1; x++) {
          const i = (y * width + x) * 4
          if (
            [-1, 0, 1].every((dy) =>
              [-1, 0, 1].every((dx) => matches(i + (dy * width + dx) * 4))
            )
          )
            points.push(i)
        }
      return points
    }, color)
}

test('appearance retains the real hero across live changes', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await open(page)
  const canvas = page.locator('#hero-graph canvas')
  await canvas.evaluate((node) => {
    node.dataset.retained = 'yes'
  })
  await find(page).fill('chalk')
  await expectPackage(page, 'chalk')
  const place = await selectedPoint(page)
  const before = await solid(page, nodeColor.light)
  expect(before.length).toBeGreaterThan(40)
  expect(await solid(page, nodeColor.dark)).toEqual([])
  for (const mode of ['dark', 'light', 'dark'] as const) {
    await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
    await expect(canvas).toHaveAttribute('data-retained', 'yes')
    // The new colors appear with the next drawn frame, on the same nodes.
    // Rounding on an outline can add or remove a single spot.
    await expect
      .poll(async () => {
        const now = new Set(await solid(page, nodeColor[mode]))
        return before.filter((spot) => !now.has(spot)).length
      })
      .toBeLessThan(before.length / 5)
    expect(
      await solid(page, nodeColor[mode === 'dark' ? 'light' : 'dark'])
    ).toEqual([])
    await expect(page.locator('#hero-graph')).toHaveCSS(
      'background-color',
      mode === 'dark' ? 'rgb(16, 24, 43)' : 'rgb(248, 250, 255)'
    )
    await expectPackage(page, 'chalk')
    const now = await selectedPoint(page)
    expect(Math.hypot(now.x - place.x, now.y - place.y)).toBeLessThan(1)
  }
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await page.reload()
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await page.getByLabel('Appearance', { exact: true }).selectOption('system')
  expect(
    await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)
  ).toBe('system')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'light'
  )
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
})

test('static early preference resolves before the app module', async ({
  page
}) => {
  await page.addInitScript(
    (storageKey) => localStorage.setItem(storageKey, 'dark'),
    key
  )
  await page.route('**/assets/index-*.js', (route) => route.abort())
  await page.goto('/gallery/')
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  expect(
    await page.locator('body').evaluate((body) => getComputedStyle(body).color)
  ).toBe('rgb(241, 245, 251)')
})

for (const denied of [false, true]) {
  test(`storage fallback and in-memory choice (${denied ? 'denied' : 'malformed'})`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(
      ({ storageKey, deny }) => {
        if (deny) {
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('Denied', 'SecurityError')
            }
          })
        } else localStorage.setItem(storageKey, 'DARK')
      },
      { storageKey: key, deny: denied }
    )
    await open(page)
    await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
      'system'
    )
    await page.getByLabel('Appearance', { exact: true }).selectOption('light')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      'light'
    )
  })
}

type PaintBox = { left: number; top: number; right: number; bottom: number }
type HeroPaint = {
  nodes: PaintBox[]
  labels: { text: string; bounds: PaintBox }[]
}
type PaintedCanvas = HTMLCanvasElement & { galleryPaintBounds?: HeroPaint }

async function observeHeroPaint(page: Page) {
  // Observe native public Canvas operations without app hooks or engine internals.
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype
    const clear = prototype.clearRect
    const arc = prototype.arc
    const fillText = prototype.fillText
    function record(context: CanvasRenderingContext2D): HeroPaint {
      const canvas = context.canvas as PaintedCanvas
      return (canvas.galleryPaintBounds ??= { nodes: [], labels: [] })
    }
    function bounds(
      context: CanvasRenderingContext2D,
      box: PaintBox
    ): PaintBox {
      const transform = context.getTransform()
      const points = [
        [box.left, box.top],
        [box.right, box.top],
        [box.left, box.bottom],
        [box.right, box.bottom]
      ].map(([x, y]) => transform.transformPoint({ x, y }))
      return {
        left: Math.min(...points.map((point) => point.x)),
        right: Math.max(...points.map((point) => point.x)),
        top: Math.min(...points.map((point) => point.y)),
        bottom: Math.max(...points.map((point) => point.y))
      }
    }
    prototype.clearRect = function (...args) {
      ;(this.canvas as PaintedCanvas).galleryPaintBounds = {
        nodes: [],
        labels: []
      }
      clear.apply(this, args)
    }
    prototype.arc = function (...args) {
      const [x, y, radius, start, end] = args
      // The rings behind the graph are far larger than any package.
      if (radius < 30 && Math.abs(end - start) >= Math.PI * 2) {
        const extent = radius + this.lineWidth / 2
        record(this).nodes.push(
          bounds(this, {
            left: x - extent,
            right: x + extent,
            top: y - extent,
            bottom: y + extent
          })
        )
      }
      arc.apply(this, args)
    }
    prototype.fillText = function (...args) {
      const [text, x, y] = args
      const metrics = this.measureText(text)
      record(this).labels.push({
        text,
        bounds: bounds(this, {
          left: x - metrics.actualBoundingBoxLeft,
          right: x + metrics.actualBoundingBoxRight,
          top: y - metrics.actualBoundingBoxAscent,
          bottom: y + metrics.actualBoundingBoxDescent
        })
      })
      fillText.apply(this, args)
    }
  })
}

async function heroPaintBounds(page: Page) {
  return page
    .locator('#hero-graph canvas')
    .evaluate((canvas: PaintedCanvas) => {
      const box = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect().toJSON()
      const rect = canvas.getBoundingClientRect()
      const convert = (box: PaintBox): PaintBox => ({
        left: rect.left + (box.left * rect.width) / canvas.width,
        right: rect.left + (box.right * rect.width) / canvas.width,
        top: rect.top + (box.top * rect.height) / canvas.height,
        bottom: rect.top + (box.bottom * rect.height) / canvas.height
      })
      const paint = canvas.galleryPaintBounds!
      return {
        graph: box('#hero-graph') as PaintBox,
        copy: box('.hero-copy') as PaintBox,
        card: box('.stage-card') as PaintBox,
        controls: ['#hero-find', '#hero-tour', '#hero-open', '#hero-way'].map(
          (selector) => ({ selector, bounds: box(selector) as PaintBox })
        ),
        usable: {
          left: Math.max(rect.left, 0),
          right: Math.min(rect.right, innerWidth),
          top: rect.top,
          bottom: rect.bottom
        },
        nodes: paint.nodes.map(convert),
        labels: paint.labels.map((label) => ({
          text: label.text,
          bounds: convert(label.bounds)
        }))
      }
    })
}

function expectInside(inner: PaintBox, outer: PaintBox, message: string) {
  expect(inner.left, message).toBeGreaterThanOrEqual(outer.left - 0.5)
  expect(inner.right, message).toBeLessThanOrEqual(outer.right + 0.5)
  expect(inner.top, message).toBeGreaterThanOrEqual(outer.top - 0.5)
  expect(inner.bottom, message).toBeLessThanOrEqual(outer.bottom + 0.5)
}

test('native modes keep all packages, names and controls readable at every width', async ({
  page
}) => {
  test.setTimeout(60_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await observeHeroPaint(page)
  const longest = packageNames.reduce((a, b) => (b.length > a.length ? b : a))
  for (const width of [320, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await open(page)
    for (const mode of ['light', 'dark'] as const) {
      await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      await expect(
        page.getByRole('heading', {
          name: 'Turn connected data into a graph you can explore.'
        })
      ).toBeVisible()
      await expect(
        page.getByRole('link', { name: 'Browse examples', exact: true })
      ).toBeVisible()
      await page.getByLabel('Appearance', { exact: true }).focus()
      await expect(page.getByLabel('Appearance', { exact: true })).toHaveCSS(
        'outline-style',
        'solid'
      )
      // A short way, a long way and the longest name.
      for (const name of ['jest-cli', 'semver', 'ms', longest]) {
        await find(page).fill(name)
        await expectPackage(page, name)
        await selectedPoint(page)
        const paint = await heroPaintBounds(page)
        const context = `${width}px ${mode} ${name}`
        if (evidence)
          await writeFile(
            `${evidence}/hero-bounds-${width}-${mode}-${packageNames.indexOf(name)}.json`,
            JSON.stringify(paint, null, 2)
          )
        // Every package, and the spot on top of the chosen one.
        expect(paint.nodes, context).toHaveLength(270)
        expectInside(
          {
            left: Math.min(...paint.nodes.map((node) => node.left)),
            right: Math.max(...paint.nodes.map((node) => node.right)),
            top: Math.min(...paint.nodes.map((node) => node.top)),
            bottom: Math.max(...paint.nodes.map((node) => node.bottom))
          },
          paint.usable,
          context
        )
        // The way to the package is written on the canvas as well, as far as
        // there is room. The chosen package always has its name.
        const names = paint.labels.map(({ text }) => text)
        const { way } = expectedPackage(name)
        expect(names, context).toContain(name)
        expect(way, context).toEqual(expect.arrayContaining(names))
        if (width >= 1280 && way.length <= 3)
          expect(names.sort(), context).toEqual([...way].sort())
        // The chosen spot is painted after the packages.
        const spot = paint.nodes.at(-1)!
        const overlaps = (a: PaintBox, b: PaintBox) =>
          a.left < b.right &&
          b.left < a.right &&
          a.top < b.bottom &&
          b.top < a.bottom
        for (const [index, label] of paint.labels.entries())
          for (const [other, bounds] of [
            ['its spot', spot] as const,
            ...paint.labels
              .slice(index + 1)
              .map((next) => [next.text, next.bounds] as const)
          ])
            expect(
              overlaps(label.bounds, bounds),
              `${context}: ${label.text} on ${other}`
            ).toBe(false)
        for (const { text, bounds } of paint.labels)
          expectInside(bounds, paint.usable, `${context}: ${text}`)
        expect(paint.graph.bottom).toBeLessThanOrEqual(paint.card.top + 0.5)
        for (const { selector, bounds } of paint.controls)
          expectInside(bounds, paint.card, `${context}: ${selector}`)
        // Beside each other or below each other, never on top.
        expect(
          paint.copy.right <= paint.graph.left + 0.5 ||
            paint.copy.bottom <= paint.graph.top + 0.5,
          context
        ).toBe(true)
      }
      // The selected name is painted in the accent, the way in ink.
      const textPixels = await page
        .locator('#hero-graph canvas')
        .evaluate((node: HTMLCanvasElement, dark) => {
          const { data } = node
            .getContext('2d')!
            .getImageData(0, 0, node.width, node.height)
          const count = { accent: 0, ink: 0 }
          for (let i = 0; i < data.length; i += 4) {
            const color = `${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`
            if (color === (dark ? '155,178,255,255' : '50,79,229,255'))
              count.accent++
            if (color === (dark ? '241,245,251,255' : '16,25,50,255'))
              count.ink++
          }
          return count
        }, mode === 'dark')
      expect(textPixels.accent).toBeGreaterThan(100)
      expect(textPixels.ink).toBeGreaterThan(100)
      if (evidence)
        await page.screenshot({
          path: `${evidence}/gallery-${width}-${mode}.png`
        })
    }
  }
})

test('one hero lifecycle survives a cached page and releases on exit', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const hero = page.locator('#hero-graph')
  const canvas = hero.locator('canvas')
  await expect(hero).toHaveAttribute('data-ready', 'true')
  await expect(canvas).toHaveCount(1)
  await expect(find(page)).toBeEnabled()

  await page.evaluate(() =>
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
  )
  await expect(canvas).toHaveCount(1)
  await expect(find(page)).toBeEnabled()

  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')))
  await expect(canvas).toHaveCount(0)
  await expect(find(page)).toBeDisabled()
})

test('the live hero remains selectable and appearance listeners clean up', async ({
  page
}) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    const counts = { added: 0, removed: 0 }
    Object.assign(window, { galleryMediaListeners: counts })
    window.matchMedia = (query) => {
      const media = original(query)
      const add = media.addEventListener.bind(media)
      const remove = media.removeEventListener.bind(media)
      media.addEventListener = (...args: Parameters<typeof add>) => {
        if (query === '(prefers-color-scheme: dark)' && args[0] === 'change')
          counts.added++
        add(...args)
      }
      media.removeEventListener = (...args: Parameters<typeof remove>) => {
        if (query === '(prefers-color-scheme: dark)' && args[0] === 'change')
          counts.removed++
        remove(...args)
      }
      return media
    }
  })
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  const canvas = page.locator('#hero-graph canvas')
  await find(page).fill('chalk')
  const chalk = await selectedPoint(page)
  await find(page).fill('yargs')
  await expectPackage(page, 'yargs')
  await expect
    .poll(async () => {
      const point = await selectedPoint(page)
      return Math.hypot(point.x - chalk.x, point.y - chalk.y)
    })
    .toBeGreaterThan(10)
  await canvas.click({ position: chalk })
  await page.mouse.move(0, 0)
  await expectPackage(page, 'chalk')
  expect(await selectedPoint(page)).toEqual(chalk)
  const selected = (await solid(page, accent.light)).length
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expect
    .poll(async () => (await solid(page, nodeColor.dark)).length)
    .toBeGreaterThan(40)
  expect(
    Math.abs((await solid(page, accent.dark)).length - selected)
  ).toBeLessThanOrEqual(2)
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { galleryMediaListeners: unknown })
          .galleryMediaListeners
    )
  ).toEqual({ added: 1, removed: 0 })
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')))
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { galleryMediaListeners: unknown })
          .galleryMediaListeners
    )
  ).toEqual({ added: 1, removed: 1 })
})
