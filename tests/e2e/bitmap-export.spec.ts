import { expect, test } from '@playwright/test'

test.use({ deviceScaleFactor: 2 })

test('detached high-resolution graph and selection PNGs decode without changing the live bitmap', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: 'Crop live viewport' }).click()
  await page.waitForTimeout(100)
  const live = await page
    .locator('#graph canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  for (const [name, ratio] of [
    ['Export whole graph 3×', 3],
    ['Export selection 2×', 2]
  ] as const) {
    await page.getByRole('button', { name, exact: true }).click()
    const result = await page
      .locator('#export-status')
      .evaluate(async (element) => {
        const output = element as HTMLOutputElement
        const metadata = JSON.parse(output.dataset.metadata!)
        const image = new Image()
        image.src = output.dataset.imageUrl!
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        const data = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        ).data
        let colored = 0,
          edgeColored = 0
        const border = 4 * metadata.pixelRatio
        for (let y = 0; y < canvas.height; y++)
          for (let x = 0; x < canvas.width; x++) {
            const i = (y * canvas.width + x) * 4
            if (data[i] < 220 && data[i + 1] < 220 && data[i + 2] < 220) {
              colored++
              if (
                x < border ||
                y < border ||
                x >= canvas.width - border ||
                y >= canvas.height - border
              )
                edgeColored++
            }
          }
        return {
          metadata,
          width: image.naturalWidth,
          height: image.naturalHeight,
          colored,
          edgeColored
        }
      })
    expect(result.width).toBe(result.metadata.displayWidth * ratio)
    expect(result.height).toBe(result.metadata.displayHeight * ratio)
    expect(result.colored).toBeGreaterThan(100)
    expect(result.edgeColored).toBe(0)
    if (ratio === 3) {
      expect(result.metadata.includedLayerIds).toEqual(['export-overlay'])
      expect(result.metadata.omittedLayerIds).toEqual(['html-caption'])
      expect(result.metadata.assetFallbacks).toBeUndefined()
    } else
      expect(result.metadata.omittedLayerIds).toEqual([
        'export-overlay',
        'html-caption'
      ])
    await expect(
      page.getByText('HTML caption is omitted from bitmap exports.')
    ).toHaveCount(1)
    expect(
      await page
        .locator('#graph canvas')
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    ).toBe(live)
  }
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  expect(
    await page.locator('#export-status').getAttribute('data-image-url')
  ).toBe(live)
  expect(errors).toEqual([])
})
