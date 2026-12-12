import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** Decodes a PNG in the page and samples pixels (corner and center row). */
async function inspect(page: Page, dataUrl: string) {
  return page.evaluate(async (url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixel = (x: number, y: number) =>
      Array.from(context.getImageData(x, y, 1, 1).data)
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      corner: pixel(4, 4)
    }
  }, dataUrl)
}

const hex = (rgba: number[]) =>
  `#${rgba
    .slice(0, 3)
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`

for (const scheme of ['light', 'dark'] as const)
  test(`explorer ${scheme}: framed social export uses the active theme and leaves the live view unchanged`, async ({
    browser,
    baseURL
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      acceptDownloads: true
    })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/react/explorer/?dataset=workspace')
    const button = page.getByRole('button', {
      name: 'Export image with legend (PNG)'
    })
    await expect(button).toBeEnabled()
    await page.waitForTimeout(1500)
    const zoom = await page.getByLabel('Zoom level').textContent()
    const live = await page
      .locator('canvas[data-graphora-renderer="canvas-2d"]')
      .first()
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    await page.getByLabel('Image size').selectOption('social')
    const download = page.waitForEvent('download')
    await button.click()
    const file = await (await download).path()
    await expect(page.locator('#export-framed-status')).toContainText(
      `Exported 2400×1260 PNG in the ${scheme} theme with title, legend and source.`
    )
    expect((await download).suggestedFilename()).toBe(
      'graphspotlight-workspace-dependencies-social.png'
    )
    const png = await readFile(file)
    const result = await inspect(
      page,
      `data:image/png;base64,${png.toString('base64')}`
    )
    expect([result.width, result.height]).toEqual([2400, 1260])
    // Frame background is the active product page color, not a light default.
    const pageColor = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--product-page')
        .trim()
        .toLowerCase()
    )
    expect(hex(result.corner)).toBe(pageColor)
    expect(pageColor).toBe(scheme === 'dark' ? '#0a1020' : '#ffffff')
    await expect(page.getByLabel('Zoom level')).toHaveText(zoom!)
    expect(
      await page
        .locator('canvas[data-graphora-renderer="canvas-2d"]')
        .first()
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    ).toBe(live)
    expect(errors).toEqual([])
    await context.close()
  })

test('image-export framed and transparent PNGs report presentation scope honestly', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const status = page.locator('#export-status')

  await page
    .getByRole('button', { name: 'Export with title & legend', exact: true })
    .click()
  await expect(status).toContainText(
    'framed with title, legend and source · source revision'
  )
  await expect(status).toContainText('omitted layers: html-caption')
  const framed = await inspect(
    page,
    (await status.getAttribute('data-image-url'))!
  )
  expect(hex(framed.corner)).toBe('#f7fbff')

  await page
    .getByRole('button', { name: 'Export transparent PNG', exact: true })
    .click()
  await expect(status).toContainText('rgba(0, 0, 0, 0)')
  await expect(status).toContainText('place on light surfaces')
  const transparent = await inspect(
    page,
    (await status.getAttribute('data-image-url'))!
  )
  expect(transparent.corner[3]).toBe(0)
})
