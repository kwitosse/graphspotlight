import { expect, test } from '@playwright/test'

test('path-midpoint toggles the painted dependency label', async ({ page }) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.strokeRect
    CanvasRenderingContext2D.prototype.strokeRect = function (...rect) {
      const rotated = Math.abs(this.getTransform().b) > 0.01
      if (rotated && this.strokeStyle === '#64748b' && this.lineWidth === 3)
        this.canvas.dataset.paintedEdgeLabelBorder = 'true'
      return original.apply(this, rect)
    }
  })
  await page.goto(
    '/storybook/iframe.html?id=edge-label-orientation--path-midpoint&viewMode=story'
  )
  const toggle = page.getByRole('checkbox', {
    name: 'Align the label with the edge'
  })
  await expect(toggle).toBeChecked()
  const canvas = page.locator('[aria-label="A request from UI to API"] canvas')
  await expect(canvas).toBeVisible()
  const pixels = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  await expect(canvas).toHaveAttribute('data-painted-edge-label-border', 'true')
  const diagonal = await pixels()
  await toggle.uncheck()
  await expect(canvas).not.toHaveAttribute(
    'data-painted-edge-label-border',
    'true'
  )
  await expect.poll(pixels).not.toBe(diagonal)
  await toggle.check()
  await expect.poll(pixels).toBe(diagonal)
  await page
    .getByRole('checkbox', { name: 'Allow overlapping native path labels' })
    .check()
  await expect(
    page.getByLabel('Edge label orientation and bounds')
  ).toContainText('2 path labels')
})
