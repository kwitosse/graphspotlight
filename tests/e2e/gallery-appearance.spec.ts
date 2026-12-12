import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

const key = 'graphora:appearance:v1'
const evidence = process.env.GRAPHORA_APPEARANCE_EVIDENCE
async function open(page: Page) {
  await page.goto('/gallery/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
}
async function paint(page: Page, retained?: Record<string, number[]>) {
  return page
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement, references) => {
      const ctx = canvas.getContext('2d')!
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const palette: Record<string, number[]> = {}
      let retainedFills = true
      for (const color of ['52,85,239', '0,133,114']) {
        const matches = (i: number) =>
          `${data[i]},${data[i + 1]},${data[i + 2]}` === color
        if (references) {
          retainedFills &&= references[color].every(matches)
          palette[color] = references[color]
        } else {
          const points: number[] = []
          // Sample solid interiors, excluding antialiasing at appearance-dependent outlines.
          for (let y = 3; y < canvas.height - 3; y++)
            for (let x = 3; x < canvas.width - 3; x++) {
              const i = (y * canvas.width + x) * 4
              if (
                matches(i) &&
                [-3, 0, 3].every((dy) =>
                  [-3, 0, 3].every((dx) =>
                    matches(i + (dy * canvas.width + dx) * 4)
                  )
                )
              )
                points.push(i)
            }
          palette[color] = points
        }
      }
      return {
        palette,
        retainedFills,
        corner: [...ctx.getImageData(0, 0, 1, 1).data]
      }
    }, retained)
}

test('appearance retains the real hero and catalog state across live changes', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page)
  const canvas = page.locator('canvas')
  await canvas.evaluate((node) => {
    node.dataset.retained = 'yes'
  })
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 35, box.y + 35)
  await page.mouse.down()
  await page.mouse.move(box.x + 65, box.y + 50, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('searchbox', { name: 'Search examples' }).fill('layout')
  // The search commits ?q= via history.replaceState; page.url() only sees that
  // same-document navigation asynchronously, so wait for it before capturing.
  await expect(page).toHaveURL(/[?&]q=layout(?:&|#|$)/)
  const url = page.url()
  const count = await page.locator('#examples-result-count').textContent()
  const before = await paint(page)
  for (const points of Object.values(before.palette))
    expect(points.length).toBeGreaterThan(100)
  for (const mode of ['dark', 'light', 'dark']) {
    await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
    await expect(canvas).toHaveAttribute('data-retained', 'yes')
    expect(page.url()).toBe(url)
    expect(await page.locator('#examples-result-count').textContent()).toBe(
      count
    )
    const after = await paint(page, before.palette)
    expect(after.retainedFills).toBe(true)
    expect(after.corner).toEqual(
      mode === 'dark' ? [16, 24, 43, 255] : [248, 250, 255, 255]
    )
  }
  await page.getByRole('button', { name: 'Reset filters' }).click()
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
      if (radius > 5 && Math.abs(end - start) >= Math.PI * 2) {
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
      // Include the renderer's visible 3px text halo as well as actual glyph ink.
      record(this).labels.push({
        text,
        bounds: bounds(this, {
          left: x - metrics.actualBoundingBoxLeft - 1.5,
          right: x + metrics.actualBoundingBoxRight + 1.5,
          top: y - metrics.actualBoundingBoxAscent - 1.5,
          bottom: y + metrics.actualBoundingBoxDescent + 1.5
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
      const graph = document
        .querySelector('#hero-graph')!
        .getBoundingClientRect()
      const hero = document
        .querySelector('.hero-visual')!
        .getBoundingClientRect()
      const header = document
        .querySelector('.visual-header')!
        .getBoundingClientRect()
      const footer = document
        .querySelector('.service-inspector')!
        .getBoundingClientRect()
      const rect = canvas.getBoundingClientRect()
      const convert = (box: PaintBox): PaintBox => ({
        left: rect.left + (box.left * rect.width) / canvas.width,
        right: rect.left + (box.right * rect.width) / canvas.width,
        top: rect.top + (box.top * rect.height) / canvas.height,
        bottom: rect.top + (box.bottom * rect.height) / canvas.height
      })
      const paint = canvas.galleryPaintBounds!
      return {
        canvas: rect.toJSON(),
        graph: graph.toJSON(),
        header: header.toJSON(),
        footer: footer.toJSON(),
        helpers: [
          ...document.querySelectorAll(
            '#service-picker, #service-detail, #map-fit'
          )
        ].map((element) => ({
          text: element.textContent!.trim(),
          bounds: element.getBoundingClientRect().toJSON()
        })),
        usable: {
          left: Math.max(graph.left, rect.left, hero.left + 1),
          right: Math.min(graph.right, rect.right, hero.right - 1),
          top: Math.max(graph.top, rect.top, header.bottom),
          bottom: Math.min(graph.bottom, rect.bottom, footer.top)
        },
        nodes: paint.nodes.map(convert),
        labels: paint.labels.map((label) => ({
          text: label.text,
          bounds: convert(label.bounds)
        }))
      }
    })
}

test('native modes retain readable responsive navigation and keyboard focus', async ({
  page
}) => {
  await observeHeroPaint(page)
  await open(page)
  for (const width of [320, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    // Native entry at this width; resizing alone intentionally retains the camera.
    await open(page)
    for (const mode of ['light', 'dark']) {
      await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      await expect(
        page.getByRole('heading', {
          name: 'Build graphs people can explore.'
        })
      ).toBeVisible()
      await expect(
        page.getByRole('link', {
          name: 'Explore dependencies',
          exact: true
        })
      ).toBeVisible()
      await expect(
        page
          .getByRole('navigation', { name: 'Primary' })
          .getByRole('link', { name: 'Playground' })
      ).toBeVisible()
      await page.getByLabel('Appearance', { exact: true }).focus()
      expect(
        await page
          .getByLabel('Appearance', { exact: true })
          .evaluate((node) => getComputedStyle(node).outlineStyle)
      ).toBe('solid')
      const paintBounds = await heroPaintBounds(page)
      if (evidence)
        await writeFile(
          `${evidence}/hero-bounds-${width}-${mode}.json`,
          JSON.stringify(paintBounds, null, 2)
        )
      expect(paintBounds.graph.bottom).toBeLessThanOrEqual(
        paintBounds.footer.top + 0.5
      )
      expect(paintBounds.helpers).toHaveLength(3)
      for (const helper of paintBounds.helpers) {
        expect(helper.bounds.top, helper.text).toBeGreaterThanOrEqual(
          paintBounds.footer.top
        )
        expect(helper.bounds.bottom, helper.text).toBeLessThanOrEqual(
          paintBounds.footer.bottom
        )
        expect(helper.bounds.left, helper.text).toBeGreaterThanOrEqual(
          paintBounds.footer.left
        )
        expect(helper.bounds.right, helper.text).toBeLessThanOrEqual(
          paintBounds.footer.right
        )
      }
      expect(paintBounds.nodes).toHaveLength(7)
      expect(paintBounds.labels.map((label) => label.text).sort()).toEqual(
        [
          'Storefront',
          'API',
          'Checkout',
          'Orders',
          'Inventory',
          'Payments',
          'Notify'
        ].sort()
      )
      for (const [name, bounds] of [
        ...paintBounds.nodes.map(
          (box, index) => [`node ${index}`, box] as const
        ),
        ...paintBounds.labels.map(
          (label) => [label.text, label.bounds] as const
        )
      ]) {
        const context = `${width}px ${mode} ${name}: ${JSON.stringify(paintBounds)}`
        expect(bounds.left, context).toBeGreaterThanOrEqual(
          paintBounds.usable.left - 0.5
        )
        expect(bounds.right, context).toBeLessThanOrEqual(
          paintBounds.usable.right + 0.5
        )
        expect(bounds.top, context).toBeGreaterThanOrEqual(
          paintBounds.usable.top - 0.5
        )
        expect(bounds.bottom, context).toBeLessThanOrEqual(
          paintBounds.usable.bottom + 0.5
        )
      }
      if (mode === 'dark') {
        const lightLabelPixels = await page
          .locator('canvas')
          .evaluate((node: HTMLCanvasElement) => {
            const data = node
              .getContext('2d')!
              .getImageData(0, 0, node.width, node.height).data
            let count = 0
            for (let i = 0; i < data.length; i += 4)
              if (data[i] === 241 && data[i + 1] === 245 && data[i + 2] === 251)
                count++
            return count
          })
        expect(lightLabelPixels).toBeGreaterThan(100)
      }
      if (evidence) {
        await page.screenshot({
          path: `${evidence}/gallery-${width}-${mode}.png`
        })
        await page
          .locator('.hero-visual')
          .screenshot({ path: `${evidence}/hero-${width}-${mode}.png` })
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
      }
    }
  }
})

test('one hero lifecycle handles duplicate native intersection entries', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const NativeObserver = window.IntersectionObserver
    window.IntersectionObserver = class extends NativeObserver {
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit
      ) {
        super((entries, observer) => {
          // Disconnecting during delivery leaves the queued entries intact.
          const heroEntry = entries.find(
            (entry) =>
              entry.isIntersecting && entry.target.matches('.hero-visual')
          )
          callback(heroEntry ? [...entries, heroEntry] : entries, observer)
        }, options)
      }
    }
  })
  await page.goto('/gallery/#examples')
  await expect(page.locator('#examples-title')).toBeInViewport()
  await expect(page.locator('#runtime-status')).toHaveText('loads in view')
  const hero = page.locator('#hero-graph')
  const canvas = hero.locator('canvas')
  const companion = page.getByLabel('Find a sample service or connection')
  await expect(canvas).toHaveCount(0)

  await hero.scrollIntoViewIfNeeded()
  await expect(hero).toHaveAttribute('data-ready', 'true')
  await expect(canvas).toHaveCount(1)
  await expect(companion).toHaveCount(1)

  await page.evaluate(() =>
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
  )
  await expect(canvas).toHaveCount(1)
  await expect(companion).toHaveCount(1)

  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')))
  await expect(canvas).toHaveCount(0)
  await expect(companion).toHaveCount(0)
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
  await open(page)
  const canvas = page.locator('canvas')
  const picker = page.getByLabel('Inspect a service')
  await expect(picker).toHaveValue('checkout')
  await picker.selectOption('')
  await expect(page.locator('#service-detail h2')).toHaveText(
    'Commerce network'
  )
  const point = await canvas.evaluate((node: HTMLCanvasElement) => {
    const data = node
      .getContext('2d')!
      .getImageData(0, 0, node.width, node.height).data
    for (let i = 0; i < data.length; i += 4) {
      const fill = (offset: number) =>
        data[offset] === 52 &&
        data[offset + 1] === 85 &&
        data[offset + 2] === 239
      // Sample an interior patch clear of the checkout symbol.
      if (
        fill(i) &&
        [-2, 0, 2].every((dy) =>
          [-2, 0, 2].every((dx) => fill(i + (dy * node.width + dx) * 4))
        )
      ) {
        return {
          x: (((i / 4) % node.width) * node.clientWidth) / node.width,
          y: (Math.floor(i / 4 / node.width) * node.clientHeight) / node.height
        }
      }
    }
    throw new Error('Checkout fill is absent')
  })
  const selectionPixels = (color = [52, 85, 239]) =>
    canvas.evaluate((node: HTMLCanvasElement, [r, g, b]) => {
      const data = node
        .getContext('2d')!
        .getImageData(0, 0, node.width, node.height).data
      let count = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === r && data[i + 1] === g && data[i + 2] === b) count++
      return count
    }, color)
  const unselected = await selectionPixels()
  await canvas.click({ position: point })
  await page.mouse.move(0, 0)
  await expect.poll(() => selectionPixels()).toBeGreaterThan(unselected + 100)
  await expect(page.getByLabel('Inspect a service')).toHaveValue('checkout')
  await expect(page.locator('#service-detail')).toContainText(
    'Orders · Inventory · Payments'
  )
  const selected = (await selectionPixels()) - unselected
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  // Outline antialiasing changes at its boundary against the new background.
  await expect
    .poll(() => selectionPixels([145, 172, 255]))
    .toBeGreaterThan(selected * 0.8)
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
