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
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (args[0] === 'Store' && centers.has(this)) {
        const transform = this.getTransform()
        const screenX =
          transform.a * args[1] + transform.c * args[2] + transform.e
        this.canvas.dataset.storeInset = String(
          Math.round(screenX - centers.get(this)!)
        )
      }
      return fillText.apply(this, args)
    }
    const stroke = CanvasRenderingContext2D.prototype.stroke
    CanvasRenderingContext2D.prototype.stroke = function (...args) {
      if (this.strokeStyle === '#075985')
        this.canvas.dataset.edgeWidth = String(this.lineWidth)
      return Reflect.apply(stroke, this, args)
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
  const zoom = page.getByRole('slider', { name: 'Zoom' })
  await zoom.fill('2')
  await expect(canvas).toHaveAttribute('data-edge-width', '10')
  await expect(canvas).toHaveAttribute('data-label-border', '4')
  await expect(canvas).toHaveAttribute('data-store-inset', '12')
  await page
    .getByRole('checkbox', { name: 'Scale labels and edge with zoom' })
    .uncheck()
  await expect(canvas).toHaveAttribute('data-edge-width', '5')
  await expect(canvas).toHaveAttribute('data-label-border', '2')
  await expect(canvas).toHaveAttribute('data-store-inset', '6')
})
