import { expect, test, type Page } from '@playwright/test'

test('scale legends follow the palette and size rules used by the real Canvas', async ({
  page
}) => {
  await page.goto('/vanilla/custom-styles/')
  const legend = page.getByRole('list', { name: 'Service appearance legend' })
  await expect(legend.getByRole('listitem')).toHaveCount(4)
  await expect(legend.getByRole('listitem').first()).toHaveAttribute(
    'data-color',
    '#2563eb'
  )
  await expect
    .poll(async () => (await body(page, [37, 99, 235])).width)
    .toBeGreaterThan(20)
  await page.locator('#rule-palette').selectOption('alternate')
  await expect(legend.getByRole('listitem').first()).toHaveAttribute(
    'data-color',
    '#dc2626'
  )
  await expect
    .poll(async () => (await body(page, [220, 38, 38])).width)
    .toBeGreaterThan(20)
  await page.locator('#rule-size').check()
  await expect(legend.getByRole('listitem')).toHaveCount(8)
  await expect(legend).toContainText('Load 4: radius 48px')
  await expect(legend).toContainText('Missing load: radius 16px')
})

async function body(page: Page, color: [number, number, number]) {
  return page
    .locator('#rule-graph canvas')
    .evaluate((canvas: HTMLCanvasElement, rgb) => {
      const { width, height } = canvas
      const pixels = canvas
        .getContext('2d')!
        .getImageData(0, 0, width, height).data
      let left = width,
        right = -1,
        top = height,
        bottom = -1
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4
          if (
            pixels[i] === rgb[0] &&
            pixels[i + 1] === rgb[1] &&
            pixels[i + 2] === rgb[2] &&
            pixels[i + 3] === 255
          ) {
            left = Math.min(left, x)
            right = Math.max(right, x)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
          }
        }
      let selection = 0
      if (right >= left)
        for (
          let y = Math.max(0, top - 10);
          y <= Math.min(height - 1, bottom + 10);
          y++
        )
          for (
            let x = Math.max(0, left - 10);
            x <= Math.min(width - 1, right + 10);
            x++
          ) {
            const i = (y * width + x) * 4
            if (
              pixels[i] === 109 &&
              pixels[i + 1] === 40 &&
              pixels[i + 2] === 217
            )
              selection++
          }
      const scale = canvas.clientWidth / width
      return {
        x: ((left + right) / 2) * scale,
        y: ((top + bottom) / 2) * scale,
        width: Math.max(0, right - left + 1) * scale,
        selection
      }
    }, color)
}

test('data-driven styles preserve selection, source data and accurate resized picking', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/custom-styles/')
  const graph = page.locator('#rule-graph')
  await graph.scrollIntoViewIfNeeded()
  const blue: [number, number, number] = [37, 99, 235]
  const red: [number, number, number] = [220, 38, 38]
  await expect
    .poll(async () => (await body(page, blue)).width)
    .toBeGreaterThan(15)
  const first = await body(page, blue)
  let box = (await graph.boundingBox())!
  await page.mouse.click(box.x + first.x, box.y + first.y)
  await expect(page.locator('#rule-status')).toContainText('Selected API')
  const version = await graph.getAttribute('data-version')
  await page
    .getByRole('combobox', { name: 'Color palette' })
    .selectOption('alternate')
  await expect
    .poll(async () => (await body(page, red)).width)
    .toBeGreaterThan(15)
  await expect
    .poll(async () => (await body(page, red)).selection)
    .toBeGreaterThan(20)
  await page.getByLabel('Size by load', { exact: true }).check()
  await expect
    .poll(async () => (await body(page, red)).width)
    .toBeGreaterThan(first.width * 1.3)
  await expect(graph).toHaveAttribute('data-version', version!)
  await expect(graph).toHaveAttribute('data-source-styles', 'false')
  const larger = await body(page, red)
  box = (await graph.boundingBox())!
  // This point is outside the original fill and inside the newly expanded fill.
  await page.mouse.click(
    box.x + larger.x + first.width / 2 + 2,
    box.y + larger.y
  )
  await expect(page.locator('#rule-status')).toContainText('Selected API')
  await page
    .getByRole('button', { name: 'Change API load', exact: true })
    .click()
  await expect(page.locator('#rule-status')).toContainText('API load: 4')
  await expect
    .poll(async () => (await body(page, red)).width)
    .toBeGreaterThan(larger.width * 1.8)
  await expect(graph).not.toHaveAttribute('data-version', version!)
  await expect(graph).toHaveAttribute('data-source-styles', 'false')
  expect(errors).toEqual([])
})
