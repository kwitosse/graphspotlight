import { expect, test } from '@playwright/test'

test('changes and resets rendered recipes, with full labels available on narrow screens', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 830 })
  await page.goto('/vanilla/visual-recipes/index.html')
  const recipe = page.getByLabel('Recipe')
  const scene = page.getByLabel('Scene')
  const canvas = page.locator('#graph canvas').first()
  const edgePixel = () =>
    canvas.evaluate((node: HTMLCanvasElement) => {
      // Midpoint between the first two small-scene service nodes.
      const x = Math.round(node.width / 2 - (node.width - 94) / 3)
      const y = Math.round(node.height / 2 - ((node.width - 94) / 3) * 0.43)
      return [...node.getContext('2d')!.getImageData(x, y - 3, 1, 7).data]
    })

  const initial = await edgePixel()
  const override = page.getByLabel('Stronger edge lines')
  await override.check()
  await expect.poll(edgePixel).not.toEqual(initial)
  await page.getByRole('button', { name: 'Reset appearance' }).click()
  await expect(override).not.toBeChecked()
  await expect.poll(edgePixel).toEqual(initial)

  await recipe.selectOption('dependencies')
  await expect(page.locator('#encoding')).toContainText(
    'Arrowheads point to dependencies'
  )
  await recipe.selectOption('cards')
  await scene.selectOption('long')
  await page.getByText('Service data', { exact: true }).click()
  await page.getByLabel('Read a service').selectOption('service-3')
  await expect(page.locator('#service-data')).toContainText(
    'Order fulfillment and reconciliation'
  )
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
})
