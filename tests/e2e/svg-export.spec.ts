import { expect, test } from '@playwright/test'

test('standalone SVG reopens as vector geometry with explicit embedded raster and HTML omissions', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: 'Crop live viewport' }).click()
  await page.waitForTimeout(100)
  const before = await page
    .locator('#graph canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await page.getByRole('button', { name: 'Export standalone SVG' }).click()
  const result = await page
    .locator('#export-status')
    .evaluate(async (element) => {
      const output = element as HTMLOutputElement
      const image = new Image()
      image.src = output.dataset.imageUrl!
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
      ).data
      let colored = 0
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] < 220 && pixels[i + 1] < 220 && pixels[i + 2] < 220)
          colored++
      return {
        url: output.dataset.imageUrl!,
        metadata: JSON.parse(output.dataset.metadata!),
        width: image.naturalWidth,
        height: image.naturalHeight,
        colored
      }
    })
  expect(result.width).toBe(result.metadata.width)
  expect(result.height).toBe(result.metadata.height)
  expect(result.colored).toBeGreaterThan(100)
  expect(result.metadata.rasterVisualIds).toEqual([
    { ownerType: 'node', ownerId: 'export' }
  ])
  expect(result.metadata.containsRasterImages).toBe(true)
  expect(result.metadata.omittedLayerIds).toEqual(['html-caption'])
  expect(result.metadata.includedLayerIds).toEqual(['export-overlay'])
  const reopened = await page.context().newPage()
  const requests: string[] = []
  reopened.on('request', (request) => {
    if (!request.url().startsWith('data:')) requests.push(request.url())
  })
  await reopened.goto(result.url)
  await expect(reopened.locator('parsererror')).toHaveCount(0)
  expect(await reopened.locator('svg').first().getAttribute('viewBox')).toBe(
    `0 0 ${result.width} ${result.height}`
  )
  expect(await reopened.locator('path').count()).toBeGreaterThan(5)
  await expect(reopened.locator('polygon')).toHaveCount(4)
  await expect(reopened.locator('image')).toHaveCount(1)
  expect(await reopened.locator('text').allTextContents()).toContain(
    'Export <&>'
  )
  await expect(reopened.locator('script,foreignObject,style,a')).toHaveCount(0)
  expect(requests).toEqual([])
  await reopened.close()
  expect(
    await page
      .locator('#graph canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  ).toBe(before)
  await expect(
    page.getByText('HTML caption is omitted from bitmap exports.')
  ).toHaveCount(1)
  expect(errors).toEqual([])
})
