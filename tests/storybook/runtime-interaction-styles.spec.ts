import { expect, test } from '@playwright/test'

test('switch-palette repaints the mounted graph', async ({ page }) => {
  await page.addInitScript(() => {
    const paint = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (text === 'Highlighted edge')
        this.canvas.dataset.highlightFill = String(this.fillStyle)
      return Reflect.apply(paint, this, [text, ...args])
    }
  })
  await page.goto(
    '/storybook/iframe.html?id=runtime-interaction-styles--switch-palette&viewMode=story'
  )
  const canvas = page.locator(
    '[aria-label="Selected, hovered and highlighted edges"] canvas'
  )
  const width = page.getByLabel('Selected edge stroke width')
  await expect(canvas).toHaveAttribute('data-highlight-fill', '#134e4a')
  await expect(width).toHaveText('3 CSS px')
  await page
    .getByRole('button', { name: 'Merge palette with defaults' })
    .click()
  await expect(canvas).toHaveAttribute('data-highlight-fill', '#065f46')
  await expect(width).toHaveText('5 CSS px')
  await page
    .getByRole('button', { name: 'Replace with selection palette' })
    .click()
  await expect(canvas).not.toHaveAttribute('data-highlight-fill', '#065f46')
  await page.getByRole('button', { name: 'Restore startup palette' }).click()
  await expect(canvas).toHaveAttribute('data-highlight-fill', '#134e4a')
  await expect(width).toHaveText('3 CSS px')
  await page.getByLabel('Theme', { exact: true }).selectOption('dark')
  await expect(canvas).toHaveAttribute('data-highlight-fill', '#c9b6ff')
  await expect(width).toHaveText('3.25 CSS px')
  await page.getByLabel('Theme', { exact: true }).selectOption('light')
  await expect(canvas).toHaveAttribute('data-highlight-fill', '#6135a4')
  await page.getByLabel('Theme', { exact: true }).selectOption('default')
  await expect(canvas).toHaveAttribute('data-highlight-fill', '#134e4a')
})
