import { expect, test, type Page } from '@playwright/test'
import { settledPixels } from './support/canvas.js'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'
import { reloadInPage } from './support/history.js'

test.use({
  launchOptions: [
    async ({ launchOptions, browserName }, use) =>
      use(
        // Other browsers refuse to start with an unknown option.
        browserName === 'chromium'
          ? {
              ...launchOptions,
              args: [
                ...(launchOptions.args ?? []),
                '--disable-back-forward-cache'
              ]
            }
          : launchOptions
      ),
    { scope: 'worker' }
  ]
})

test('opens hop rings from the gallery and copies the executable recipe', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(context)
  await page.goto('/gallery/?q=hop+rings#examples')
  const card = page.locator('[data-example-id="vanilla-hop-rings"]')
  await card.getByRole('link', { name: /open example/i }).click()
  await expect(
    page.getByRole('heading', { name: 'Measure hop distances' })
  ).toBeVisible()
  const canvas = page.locator('#graph canvas')
  const pixels = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const route = page.getByLabel('Route edge IDs')
  const status = page.locator('#route-status')
  await expect(canvas).toBeVisible()
  await expect(status).toHaveText(
    '3 hops · Gateway → Catalog → Dispatch → Warehouse'
  )
  await expect(route.getByRole('listitem')).toHaveText([
    'catalog-primary',
    'dispatch-request',
    'stock-request'
  ])

  const initialPixels = await settledPixels(canvas)
  await page.getByLabel('Destination service').selectOption('audit')
  await expect(status).toHaveText(
    'Audit is unreachable from Gateway along outgoing links.'
  )
  await expect(route).toBeHidden()
  await expect.poll(pixels).not.toBe(initialPixels)
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect.poll(pixels).toBe(initialPixels)

  await page.goBack()
  await card.getByRole('link', { name: /view source/i }).click()
  await page.getByRole('button', { name: 'Copy source' }).click()
  const recipe = await page.request.get(
    '/source/examples/vanilla/hop-rings/src/recipe.ts'
  )
  expect(recipe.ok()).toBe(true)
  // The source viewer copies its displayed lines without the final newline.
  await expect
    .poll(() => readClipboard(page, browserName))
    .toBe((await recipe.text()).replace(/\n$/, ''))
})

test('restores the route and rings on browser Back from the gallery', async ({
  page
}) => {
  await page.addInitScript(() => {
    window.addEventListener('pageshow', (event) => {
      document.documentElement.dataset.hopsPagePersisted = String(
        event.persisted
      )
    })
  })
  await page.goto('/vanilla/hop-rings/index.html')
  const start = page.getByLabel('Start service')
  const target = page.getByLabel('Destination service')
  const status = page.locator('#route-status')
  const route = page.getByLabel('Route edge IDs')
  const unreachable = 'Gateway is unreachable from Audit along outgoing links.'

  await start.selectOption('audit')
  await target.selectOption('gateway')
  await expect(status).toHaveText(unreachable)
  await page.getByRole('link', { name: 'Examples', exact: true }).click()
  await expect(page).toHaveURL(/\/gallery\/#examples$/)
  await page.goBack()

  await expect(page.locator('html')).toHaveAttribute(
    'data-hops-page-persisted',
    'false'
  )
  await expect(start).toHaveValue('audit')
  await expect(target).toHaveValue('gateway')
  await expect(status).toHaveText(unreachable)
  await expect(page.locator('#ring-members dd').first()).toHaveText('Audit')
  await expect(route).toBeHidden()

  await target.selectOption('warehouse')
  await expect(status).toHaveText('1 hop · Audit → Warehouse')
  await expect(route.getByRole('listitem')).toHaveText(['audit-check'])

  await reloadInPage(page)
  await expect(start).toHaveValue('audit')
  await expect(status).toHaveText('1 hop · Audit → Warehouse')

  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(start).toHaveValue('gateway')
  await reloadInPage(page)
  await expect(start).toHaveValue('gateway')
  await expect(status).not.toHaveText('1 hop · Audit → Warehouse')
})

test('supports keyboard rerooting, legend and reset on a narrow reduced-motion viewport', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 750 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/vanilla/hop-rings/index.html')
  const start = page.getByLabel('Start service')
  const target = page.getByLabel('Destination service')
  const status = page.locator('#route-status')
  const reset = page.getByRole('button', { name: 'Reset', exact: true })
  const legend = page.locator('summary', { hasText: 'Ring legend' })

  await start.press('End')
  await expect(start).toBeFocused()
  expect(
    await start.evaluate((element) => getComputedStyle(element).outlineStyle)
  ).toBe('solid')
  await expect(status).toHaveText('1 hop · Audit → Warehouse')
  await expect(page.locator('#ring-members')).toContainText('Unreachable')
  await page.keyboard.press('Tab')
  await expect(target).toBeFocused()
  await target.press('End')
  await expect(status).toHaveText('0 hops · Audit')
  await page.keyboard.press('Tab')
  await expect(reset).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(start).toHaveValue('gateway')
  await expect(target).toHaveValue('warehouse')
  await expect(status).toContainText('3 hops')
  await expect(
    page
      .locator('#graph')
      .evaluate((element) => element.getAnimations({ subtree: true }).length)
  ).resolves.toBe(0)

  await page.keyboard.press('Tab')
  await expect(legend).toBeFocused()
  expect(
    await legend.evaluate((element) => getComputedStyle(element).outlineStyle)
  ).toBe('solid')
  await page.keyboard.press('Enter')
  await expect(page.locator('#ring-members')).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(page.locator('#ring-members')).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(320)
})

type Box = { left: number; right: number; top: number; bottom: number }
type Shape = 'circle' | 'diamond' | 'square'
type GraphPaint = {
  markers: { shape: Shape; bounds: Box }[]
  labels: { text: string; bounds: Box }[]
}
type ObservedCanvas = HTMLCanvasElement & { hopPaint?: GraphPaint }

async function observeGraphPaint(page: Page) {
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype
    const {
      arc,
      beginPath,
      clearRect,
      closePath,
      fill,
      fillText,
      lineTo,
      moveTo
    } = prototype
    const paths = new WeakMap<
      CanvasRenderingContext2D,
      { x: number; y: number }[]
    >()
    const circles = new WeakMap<CanvasRenderingContext2D, Box>()
    function record(context: CanvasRenderingContext2D): GraphPaint {
      const canvas = context.canvas as ObservedCanvas
      return (canvas.hopPaint ??= { markers: [], labels: [] })
    }
    prototype.clearRect = function (...args) {
      ;(this.canvas as ObservedCanvas).hopPaint = { markers: [], labels: [] }
      clearRect.apply(this, args)
    }
    prototype.beginPath = function () {
      paths.set(this, [])
      circles.delete(this)
      beginPath.call(this)
    }
    prototype.arc = function (...args) {
      const [x, y, radius, startAngle, endAngle] = args
      if (endAngle - startAngle >= 2 * Math.PI) {
        const extent = radius + this.lineWidth / 2
        circles.set(this, {
          left: x - extent,
          right: x + extent,
          top: y - extent,
          bottom: y + extent
        })
      }
      arc.apply(this, args)
    }
    prototype.fill = function (...args: unknown[]) {
      const bounds = circles.get(this)
      if (bounds) record(this).markers.push({ shape: 'circle', bounds })
      Reflect.apply(fill, this, args)
    }
    prototype.moveTo = function (x, y) {
      paths.get(this)?.push({ x, y })
      moveTo.call(this, x, y)
    }
    prototype.lineTo = function (x, y) {
      paths.get(this)?.push({ x, y })
      lineTo.call(this, x, y)
    }
    prototype.closePath = function () {
      const points = paths.get(this)
      if (points?.length === 4) {
        const xs = points.map(({ x }) => x)
        const ys = points.map(({ y }) => y)
        const shape = points[0].y === points[1].y ? 'square' : 'diamond'
        const stroke = this.lineWidth / 2
        record(this).markers.push({
          shape,
          bounds: {
            left: Math.min(...xs) - stroke,
            right: Math.max(...xs) + stroke,
            top: Math.min(...ys) - stroke,
            bottom: Math.max(...ys) + stroke
          }
        })
      }
      closePath.call(this)
    }
    prototype.fillText = function (...args) {
      const [text, x, y] = args
      const metrics = this.measureText(text)
      const halo = this.lineWidth / 2
      record(this).labels.push({
        text,
        bounds: {
          left: x - metrics.actualBoundingBoxLeft - halo,
          right: x + metrics.actualBoundingBoxRight + halo,
          top: y - metrics.actualBoundingBoxAscent - halo,
          bottom: y + metrics.actualBoundingBoxDescent + halo
        }
      })
      fillText.apply(this, args)
    }
  })
}

for (const width of [320, 1440]) {
  test(`keeps every hop selection readable at ${width}px`, async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width, height: width === 320 ? 750 : 900 })
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' })
    await observeGraphPaint(page)
    await page.goto('/vanilla/hop-rings/index.html')
    const canvas = page.locator('#graph canvas')
    const start = page.getByLabel('Start service')
    const destination = page.getByLabel('Destination service')
    const options = await start
      .locator('option')
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLOptionElement).value)
      )
    expect(options).toHaveLength(7)
    const services = [
      'Audit',
      'Catalog',
      'Dispatch',
      'Gateway',
      'Ledger',
      'Payments',
      'Warehouse'
    ]
    const failures: string[] = []

    for (const root of options) {
      await start.selectOption(root)
      const expectedRings = (
        await page.locator('#ring-members dt').allTextContents()
      )
        .filter((label) => label !== '0 hops')
        .sort()
      for (const target of options) {
        await destination.selectOption(target)
        const paint = await canvas.evaluate(async (element: ObservedCanvas) => {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          })
          return element.hopPaint!
        })
        const nodeLabels = paint.labels.filter(({ text }) =>
          services.includes(text)
        )
        const ringLabels = paint.labels.filter(
          ({ text }) => !services.includes(text)
        )
        const prefix = `${root} → ${target}`
        const expectedShapes =
          root === target
            ? [
                'circle',
                'circle',
                'circle',
                'circle',
                'circle',
                'circle',
                'diamond'
              ]
            : [
                'circle',
                'circle',
                'circle',
                'circle',
                'circle',
                'diamond',
                'square'
              ]
        if (
          paint.markers
            .map(({ shape }) => shape)
            .sort()
            .join() !== expectedShapes.join()
        ) {
          failures.push(`${prefix}: missing node shapes`)
        }
        if (
          nodeLabels
            .map(({ text }) => text)
            .sort()
            .join() !== services.join()
        ) {
          failures.push(
            `${prefix}: missing service labels (${services.filter((name) => !nodeLabels.some(({ text }) => text === name)).join(', ')})`
          )
        }
        if (
          ringLabels
            .map(({ text }) => text)
            .sort()
            .join() !== expectedRings.join()
        ) {
          failures.push(`${prefix}: missing ring labels`)
        }
        const obstacles = paint.markers.map(({ shape, bounds }) => ({
          text: shape,
          bounds
        }))
        for (const { text, bounds } of paint.labels) {
          for (const { text: other, bounds: box } of obstacles) {
            if (
              bounds.left < box.right &&
              bounds.right > box.left &&
              bounds.top < box.bottom &&
              bounds.bottom > box.top
            ) {
              failures.push(`${prefix}: ${text} overlaps ${other}`)
            }
          }
          obstacles.push({ text, bounds })
        }
      }
    }
    expect(failures).toEqual([])

    await start.selectOption('catalog')
    await destination.selectOption('payments')
    const screenshot = await page.screenshot({
      fullPage: true,
      path: testInfo.outputPath(`hop-rings-${width}px.png`)
    })
    await testInfo.attach(`Catalog to Payments at ${width}px`, {
      body: screenshot,
      contentType: 'image/png'
    })
  })
}
