import { expect, test } from '@playwright/test'

for (const [name, format, fault] of [
  ['Export PNG', 'PNG', 'encoder'],
  ['Export whole graph 3×', 'PNG', 'encoder'],
  ['Export selection 2×', 'PNG', 'encoder'],
  ['Export standalone SVG', 'SVG', 'context']
] as const) {
  test(`${name} retains the previous result on failure and retries with native browser support`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/vanilla/image-export/')
    await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
    await page.getByRole('button', { name: 'Export current view' }).click()
    await page
      .getByRole('button', { name: 'Dashed relationships + markers' })
      .click()
    await page
      .getByRole('button', {
        name: format === 'PNG' ? 'Export standalone SVG' : 'Export PNG',
        exact: true
      })
      .click()
    const before = await page.evaluate(() => ({
      bitmap: document
        .querySelector<HTMLCanvasElement>('#graph canvas')!
        .toDataURL(),
      image: document.querySelector<HTMLImageElement>('#exported-image')!.src,
      download:
        document.querySelector<HTMLAnchorElement>('#download-image')!.href,
      filename:
        document.querySelector<HTMLAnchorElement>('#download-image')!.download,
      metadata:
        document.querySelector<HTMLOutputElement>('#export-status')!.dataset
          .metadata,
      version:
        document.querySelector<HTMLOutputElement>('#edge-style-status')!.dataset
          .sourceVersion
    }))
    // Install only after the managed swatch and initial export have completed.
    // Each fault restores the native method before the preservation/retry checks.
    await page.evaluate((kind) => {
      if (kind === 'encoder') {
        const native = HTMLCanvasElement.prototype.toDataURL
        HTMLCanvasElement.prototype.toDataURL = function () {
          HTMLCanvasElement.prototype.toDataURL = native
          throw new DOMException(
            'Injected post-init encoder rejection',
            'SecurityError'
          )
        }
      } else {
        const native = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (...args) {
          if (!this.isConnected) {
            HTMLCanvasElement.prototype.getContext = native
            return null
          }
          return native.apply(this, args)
        } as typeof native
      }
    }, fault)
    const button = page.getByRole('button', { name, exact: true })
    await button.focus()
    await button.press('Enter')
    await expect(page.locator('#export-status')).toContainText(
      `${format} export failed`
    )
    await expect(page.locator('#export-status')).toContainText(
      `Retry with “${name}”`
    )
    await expect(page.locator('#export-status')).toContainText(
      fault === 'encoder'
        ? 'origin-clean Canvas'
        : 'Canvas text measurement support'
    )
    await expect(page.locator('#export-preview')).toContainText(
      'Previous successful export'
    )
    await expect(
      page.getByRole('img', {
        name: 'Previous successful export of the service dependency graph',
        exact: true
      })
    ).toBeVisible()
    await expect(button).toBeFocused()
    expect(await page.locator('#download-image').getAttribute('href')).toBe(
      before.download
    )
    expect(await page.locator('#download-image').getAttribute('download')).toBe(
      before.filename
    )
    expect(await page.locator('#exported-image').getAttribute('src')).toBe(
      before.image
    )
    expect(
      await page.locator('#export-status').getAttribute('data-metadata')
    ).toBe(before.metadata)
    expect(
      await page.locator('#export-status').getAttribute('data-image-url')
    ).toBe(before.image)
    expect(
      await page
        .locator('#graph canvas')
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    ).toBe(before.bitmap)
    await expect(page.locator('#edge-style')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(
      await page
        .locator('#edge-style-status')
        .getAttribute('data-source-version')
    ).toBe(before.version)
    expect(errors).toEqual([])

    await button.press('Enter')
    await expect(page.locator('#export-status')).toContainText(
      `image/${format.toLowerCase()}`
    )
    await expect(page.locator('#export-preview')).not.toContainText(
      'Previous successful export'
    )
    await expect(
      page.getByRole('img', {
        name: 'Exported service dependency graph',
        exact: true
      })
    ).toBeVisible()
    const decoded = await page
      .locator('#exported-image')
      .evaluate(async (image: HTMLImageElement) => {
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
          width: image.naturalWidth,
          height: image.naturalHeight,
          colored
        }
      })
    expect(decoded.width).toBeGreaterThan(0)
    expect(decoded.height).toBeGreaterThan(0)
    expect(decoded.colored).toBeGreaterThan(100)
    await expect(button).toBeFocused()
    expect(
      await page
        .locator('#graph canvas')
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    ).toBe(before.bitmap)
    expect(errors).toEqual([])
  })
}

test('a first rejected PNG allocation leaves the preview hidden and can be retried', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page.evaluate(() => {
    const native = HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL = function () {
      HTMLCanvasElement.prototype.toDataURL = native
      return 'data:,'
    }
  })
  const button = page.getByRole('button', {
    name: 'Export whole graph 3×',
    exact: true
  })
  await button.focus()
  await button.press('Enter')
  await expect(page.locator('#export-status')).toContainText(
    'PNG export failed'
  )
  await expect(page.locator('#export-status')).toContainText(
    'browser may have rejected its dimensions'
  )
  await expect(page.locator('#export-status')).toContainText(
    'Retry with “Export whole graph 3×”'
  )
  await expect(page.locator('#export-preview')).toBeHidden()
  expect(await page.locator('#download-image').getAttribute('href')).toBeNull()
  await expect(button).toBeFocused()
  await button.press('Enter')
  await expect(page.locator('#export-status')).toContainText('image/png')
  await expect(page.locator('#export-preview')).toBeVisible()
  await expect(page.locator('#download-image')).toHaveText('Download image')
  expect(
    await page
      .locator('#exported-image')
      .evaluate(async (image: HTMLImageElement) => {
        await image.decode()
        return image.naturalWidth
      })
  ).toBeGreaterThan(0)
  expect(errors).toEqual([])
})
