import { expect, test, type Page } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

test.use({
  launchOptions: [
    async ({ launchOptions }, use) =>
      use({
        ...launchOptions,
        args: [...(launchOptions.args ?? []), '--disable-back-forward-cache']
      }),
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
    page.getByRole('heading', { name: 'Explore hop distances' })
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

  const initialPixels = await pixels()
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
  await page.getByRole('link', { name: 'Gallery', exact: true }).click()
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
type Shape = 'diamond' | 'square'
type GraphPaint = {
  markers: { shape: Shape; bounds: Box }[]
  labels: { text: string; bounds: Box }[]
}
type ObservedCanvas = HTMLCanvasElement & { hopPaint?: GraphPaint }

async function observeGraphPaint(page: Page) {
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype
    const { beginPath, clearRect, closePath, fillText, lineTo, moveTo } =
      prototype
    const paths = new WeakMap<
      CanvasRenderingContext2D,
      { x: number; y: number }[]
    >()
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
      beginPath.call(this)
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
  test(`keeps service labels clear of route markers and ring labels at ${width}px`, async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width, height: width === 320 ? 750 : 900 })
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' })
    await observeGraphPaint(page)
    await page.goto('/vanilla/hop-rings/index.html')
    const canvas = page.locator('#graph canvas')
    const services = [
      'Audit',
      'Catalog',
      'Dispatch',
      'Gateway',
      'Ledger',
      'Payments',
      'Warehouse'
    ]

    await expect
      .poll(() =>
        canvas.evaluate((element: ObservedCanvas, names) => {
          const paint = element.hopPaint
          const labels =
            paint?.labels.filter(({ text }) => names.includes(text)) ?? []
          const markers = paint?.markers ?? []
          const rings =
            paint?.labels.filter(({ text }) => !names.includes(text)) ?? []
          const obstacles = [
            ...markers.map(({ shape, bounds }) => ({ text: shape, bounds })),
            ...rings
          ]
          return {
            markers: markers.map(({ shape }) => shape).sort(),
            labels: labels.map(({ text }) => text).sort(),
            rings: rings.map(({ text }) => text).sort(),
            overlaps: obstacles.flatMap(({ text: obstacle, bounds: box }) =>
              labels
                .filter(
                  ({ bounds: label }) =>
                    label.left < box.right &&
                    label.right > box.left &&
                    label.top < box.bottom &&
                    label.bottom > box.top
                )
                .map(({ text }) => `${text} / ${obstacle}`)
            )
          }
        }, services)
      )
      .toEqual({
        markers: ['diamond', 'square'],
        labels: services,
        rings: ['1 hop', '2 hops', '3 hops', 'Unreachable'],
        overlaps: []
      })

    const screenshot = await page.screenshot({
      fullPage: true,
      path: testInfo.outputPath(`hop-rings-${width}px.png`)
    })
    await testInfo.attach(`Hop rings at ${width}px`, {
      body: screenshot,
      contentType: 'image/png'
    })
  })
}
