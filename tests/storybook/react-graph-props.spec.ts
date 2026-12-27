import { expect, test, type Page } from '@playwright/test'

const red = (page: Page) =>
  page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas
      .getContext('2d')!
      .getImageData(0, 0, canvas.width, canvas.height)
    let count = 0
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 220 && data[i + 1] === 38 && data[i + 2] === 38) count++
    return count
  })

test('styles, filters and opens nodes through React props', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=react-graph-props--style-and-filter&viewMode=story'
  )
  await expect.poll(() => red(page)).toBeGreaterThan(100)
  await page.getByLabel('Hide failing services').check()
  await expect.poll(() => red(page)).toBe(0)
  await page.getByLabel('Hide failing services').uncheck()
  await expect.poll(() => red(page)).toBeGreaterThan(100)

  // The gateway is alone in the first column, at the left edge of the frame.
  const map = page.getByRole('group', { name: 'Service map' })
  const { width, height } = (await map.boundingBox())!
  for (let x = 40; x < width / 2; x += 12) {
    await map.dblclick({ position: { x, y: height / 2 } })
    if (await page.getByText('Opened gateway.').isVisible()) break
  }
  await expect(page.getByRole('status')).toHaveText('Opened gateway.')

  // Centering moves the node to the middle, where a double click opens it.
  await map.dblclick({ position: { x: width - 4, y: 4 } })
  await page.getByRole('button', { name: 'Center on Gateway' }).click()
  await expect
    .poll(() =>
      map.evaluate((element) => {
        const canvas = element.querySelector('canvas') ?? element
        const { width, height } = canvas as HTMLCanvasElement
        return (canvas as HTMLCanvasElement)
          .getContext('2d')!
          .getImageData(width / 2, height / 2, 1, 1).data[3]
      })
    )
    .toBeGreaterThan(0)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as PNG' }).click()
  expect((await download).suggestedFilename()).toBe('service-map.png')
  const vector = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as SVG' }).click()
  expect((await vector).suggestedFilename()).toBe('service-map.svg')
})
