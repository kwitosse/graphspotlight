import { expect, test } from '@playwright/test'

test(
  'compare-renderers keeps world edge widths in the Canvas fallback',
  { tag: '@webgl' },
  async ({ page }) => {
    await page.addInitScript(() => {
      const stroke = CanvasRenderingContext2D.prototype.stroke
      CanvasRenderingContext2D.prototype.stroke = function (...args) {
        if (this.strokeStyle === '#a21caf')
          this.canvas.dataset.edgeStroke = String(this.lineWidth)
        if (this.strokeStyle === '#0369a1')
          this.canvas.dataset.interactionStroke = String(this.lineWidth)
        return Reflect.apply(stroke, this, args)
      }
    })
    await page.goto(
      '/storybook/iframe.html?id=native-world-strokes--compare-renderers&viewMode=story'
    )
    const graph = page.getByLabel('Native strokes graph')
    await page.getByRole('slider', { name: 'Zoom' }).fill('2')
    await expect(graph.locator('canvas')).toHaveAttribute(
      'data-edge-stroke',
      '14'
    )
    await expect(graph.locator('canvas')).toHaveAttribute(
      'data-interaction-stroke',
      '10'
    )
    await page
      .getByRole('combobox', { name: 'Renderer', exact: true })
      .selectOption('webgl')
    const status = page.getByLabel('Native stroke status')
    await expect(status).toHaveText('WebGL · 14.00 CSS px edge stroke')
    await page.getByRole('checkbox', { name: 'Dashed edge' }).check()
    await expect(status).toHaveText('Canvas · 14.00 CSS px edge stroke')
    await expect(graph.locator('canvas[data-edge-stroke]')).toHaveAttribute(
      'data-edge-stroke',
      '14'
    )
    await expect(
      graph.locator('canvas[data-interaction-stroke]')
    ).toHaveAttribute('data-interaction-stroke', '5')
    await page.getByRole('checkbox', { name: 'World stroke widths' }).uncheck()
    await expect(status).toHaveText('Canvas · 7.00 CSS px edge stroke')
    await expect(graph.locator('canvas[data-edge-stroke]')).toHaveAttribute(
      'data-edge-stroke',
      '7'
    )
  }
)
