import { expect, test } from '@playwright/test'

test('compare-units scales real Canvas paint on zoom', async ({ page }) => {
  await page.addInitScript(() => {
    const centers = new WeakMap<CanvasRenderingContext2D, number>()
    const fillRect = CanvasRenderingContext2D.prototype.fillRect
    CanvasRenderingContext2D.prototype.fillRect = function (
      x,
      y,
      width,
      height
    ) {
      if (this.fillStyle === '#fafaf9') {
        const transform = this.getTransform()
        centers.set(
          this,
          transform.a * (x + width / 2) +
            transform.c * (y + height / 2) +
            transform.e
        )
      }
      return fillRect.call(this, x, y, width, height)
    }
    const stroke = CanvasRenderingContext2D.prototype.stroke
    CanvasRenderingContext2D.prototype.stroke = function (...args) {
      if (this.strokeStyle === '#075985')
        this.canvas.dataset.edgeWidth = String(this.lineWidth)
      return Reflect.apply(stroke, this, args)
    }
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (text === 'Store') {
        const transform = this.getTransform()
        const size = Number(/([0-9.]+)px/.exec(this.font)?.[1])
        this.canvas.dataset.storeFont = String(
          (size * transform.a) / devicePixelRatio
        )
        const center = centers.get(this)
        if (center !== undefined) {
          const screenX =
            transform.a * args[0] + transform.c * args[1] + transform.e
          this.canvas.dataset.storeInset = String(
            Math.round((screenX - center) / devicePixelRatio)
          )
        }
      }
      return Reflect.apply(fillText, this, [text, ...args])
    }
    const strokeRect = CanvasRenderingContext2D.prototype.strokeRect
    CanvasRenderingContext2D.prototype.strokeRect = function (...rect) {
      if (this.strokeStyle === '#a16207')
        this.canvas.dataset.labelBorder = String(this.lineWidth)
      return strokeRect.apply(this, rect)
    }
  })
  await page.goto(
    '/storybook/iframe.html?id=world-sized-marks--compare-units&viewMode=story'
  )
  const canvas = page.locator('[aria-label="Store to hub supply graph"] canvas')
  await expect(canvas).toHaveAttribute('data-edge-width', '5')
  await expect(canvas).toHaveAttribute('data-label-border', '2')
  await expect(canvas).toHaveAttribute('data-store-inset', '6')
  const sizing = page.getByLabel('Store label sizing')
  await expect(sizing).toHaveText(
    'Store label: 20 px authored, 20 CSS px font, 2 CSS px border'
  )
  const zoom = page.getByRole('slider', { name: 'Zoom' })
  await zoom.fill('2')
  await expect(canvas).toHaveAttribute('data-edge-width', '10')
  await expect(canvas).toHaveAttribute('data-label-border', '4')
  await expect(canvas).toHaveAttribute('data-store-inset', '12')
  await expect(canvas).toHaveAttribute('data-store-font', '40')
  await expect(sizing).toHaveText(
    'Store label: 20 px authored, 40 CSS px font, 4 CSS px border'
  )
  await zoom.fill('0.3')
  await expect(canvas).toHaveAttribute('data-edge-width', '2')
  await expect
    .poll(async () => Number(await canvas.getAttribute('data-label-border')))
    .toBeCloseTo(0.9, 5)
  await expect
    .poll(async () => Number(await canvas.getAttribute('data-store-font')))
    .toBeCloseTo(8, 5)
  await expect(sizing).toHaveText(
    'Store label: 20 px authored, 8 CSS px font, 0.9 CSS px border'
  )
  await expect(canvas).toHaveAttribute('data-store-inset', '2')
  await page
    .getByRole('checkbox', { name: 'Scale labels and edge with zoom' })
    .uncheck()
  await expect(canvas).toHaveAttribute('data-edge-width', '5')
  await expect(canvas).toHaveAttribute('data-label-border', '2')
  await expect(canvas).toHaveAttribute('data-store-inset', '6')
  await expect(canvas).toHaveAttribute('data-store-font', '20')
  await expect(sizing).toHaveText(
    'Store label: 20 px authored, 20 CSS px font, 2 CSS px border'
  )
})
