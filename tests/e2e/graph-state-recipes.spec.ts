import { expect, test } from '@playwright/test'

test('keeps the scale legend stable through filtering, ordering and resets', async ({
  page
}) => {
  await page.goto('/vanilla/visual-recipes/index.html')
  const legend = page.locator('#category-legend')
  const getSwatches = () =>
    legend
      .locator('.legend-swatch')
      .evaluateAll((swatches) =>
        swatches.map((swatch) => getComputedStyle(swatch).backgroundColor)
      )
  const first = await getSwatches()
  expect(new Set(first).size).toBe(5)
  const filter = page.getByLabel('Category filter')
  await filter.selectOption('fallback')
  await page.getByText('Service data', { exact: true }).click()
  const service = page.getByLabel('Read a service')
  await expect(service.locator('option')).toHaveCount(2)
  await service.selectOption('service-4')
  await expect(page.locator('#service-data')).toContainText(
    'Unknown kind (External)'
  )
  await service.selectOption('service-7')
  await expect(page.locator('#service-data')).toContainText('Missing kind')
  await page.getByLabel('Reverse source order').check()
  expect(await getSwatches()).toEqual(first)
  await page.getByRole('button', { name: 'Reset appearance' }).click()
  await expect(service.locator('option')).toHaveCount(8)
  expect(await getSwatches()).toEqual(first)
  await page.getByLabel('Theme').selectOption('dark')
  expect(await getSwatches()).not.toEqual(first)
  await page.getByLabel('Theme').selectOption('light')
  expect(await getSwatches()).toEqual(first)
})

test('draws focus together with selection and highlights and reports the connections in text', async ({
  page
}) => {
  await page.goto('/vanilla/visual-recipes/index.html')
  await page.getByLabel('Theme').selectOption('dark')
  await page.getByText('Service data', { exact: true }).click()
  const service = page.getByLabel('Read a service')
  await service.selectOption('service-2')
  await page
    .getByRole('button', { name: 'Select service', exact: true })
    .click()
  await page.getByRole('button', { name: 'Highlight connections' }).click()
  await expect(page.locator('#selection')).toContainText('Service 2')
  await expect(page.locator('#connections')).toContainText(
    'Service 1 → Service 2'
  )
  const focusPixels = () =>
    page
      .locator('#graph canvas')
      .first()
      .evaluate((node: HTMLCanvasElement) => {
        const pixels = node
          .getContext('2d')!
          .getImageData(0, 0, node.width, node.height).data
        let count = 0
        for (let i = 0; i < pixels.length; i += 4)
          if (
            pixels[i] === 255 &&
            pixels[i + 1] === 218 &&
            pixels[i + 2] === 127 &&
            pixels[i + 3] === 255
          )
            count++
        return count
      })
  await expect.poll(focusPixels).toBe(0)
  await service.focus()
  await expect.poll(focusPixels).toBeGreaterThan(0)
  await page.keyboard.press('Tab')
  await expect.poll(focusPixels).toBe(0)
})

test('keeps lab pins and camera while inspecting highlighted connections in both themes', async ({
  page
}) => {
  await page.goto('/vanilla/layout-lab/index.html')
  const graph = page.locator('#graph')
  await page.getByLabel('Hold anchor in place').check()
  await page
    .getByRole('button', { name: 'Highlight anchor connections' })
    .click()
  await expect(page.locator('#anchor-connections')).toHaveText(
    'Gateway → Cache'
  )
  const before = await graph.getAttribute('data-layout-state')
  await page.getByLabel('Theme').selectOption('dark')
  await expect(graph).toHaveCSS('background-color', 'rgb(17, 17, 15)')
  await page.getByLabel('Neighborhood anchor').focus()
  await page.getByLabel('Theme').selectOption('light')
  await expect(graph).toHaveCSS('background-color', 'rgb(241, 246, 246)')
  await expect(page.getByLabel('Hold anchor in place')).toBeChecked()
  await expect(graph).toHaveAttribute('data-layout-state', before!)
  await page
    .getByRole('button', { name: 'Clear highlight', exact: true })
    .click()
  await expect(page.locator('#anchor-connections')).toBeEmpty()
})
