import { expect, test } from '@playwright/test'

test('compare-units scales real Canvas paint on zoom', async ({ page }) => {
  await page.addInitScript(() => {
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
  const zoom = page.getByRole('slider', { name: 'Zoom' })
  await zoom.fill('2')
  await expect(canvas).toHaveAttribute('data-edge-width', '10')
  await expect(canvas).toHaveAttribute('data-label-border', '4')
  await page
    .getByRole('checkbox', { name: 'Scale labels and edge with zoom' })
    .uncheck()
  await expect(canvas).toHaveAttribute('data-edge-width', '5')
  await expect(canvas).toHaveAttribute('data-label-border', '2')
})
