import { once } from 'node:events'
import { createServer } from 'node:http'
import { expect, test } from '@playwright/test'

test('standalone SVG reopens as vector geometry with explicit embedded raster and HTML omissions', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: 'Export current view' }).click()
  await page.waitForTimeout(100)
  const before = await page
    .locator('#graph canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await page.getByRole('button', { name: 'Export standalone SVG' }).click()
  const result = await page
    .locator('#export-status')
    .evaluate(async (element) => {
      const output = element as HTMLOutputElement
      const url = output.dataset.imageUrl!
      const data = await fetch(url)
      const image = new Image()
      image.src = url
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
        url,
        dataType: data.headers.get('content-type'),
        svg: output.dataset.svg!,
        bytes: Array.from(new Uint8Array(await data.arrayBuffer())),
        metadata: JSON.parse(output.dataset.metadata!),
        width: image.naturalWidth,
        height: image.naturalHeight,
        colored
      }
    })
  expect(result.url).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
  expect(result.dataType).toMatch(/^image\/svg\+xml;\s*charset=utf-8$/i)
  const svg = Buffer.from(result.bytes)
  expect(svg).toEqual(Buffer.from(result.svg, 'utf8'))
  expect(result.width).toBe(result.metadata.width)
  expect(result.height).toBe(result.metadata.height)
  expect(result.colored).toBeGreaterThan(100)
  expect(result.metadata.rasterVisualIds).toEqual([
    { ownerType: 'node', ownerId: 'export' }
  ])
  expect(result.metadata.containsRasterImages).toBe(true)
  expect(result.metadata.omittedLayerIds).toEqual(['html-caption'])
  expect(result.metadata.includedLayerIds).toEqual(['export-overlay'])
  // Serve the decoded export as its own document. Browser policies can block
  // top-level data URL navigation even when the exported image is valid.
  const fixture = createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/export.svg') {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' })
    response.end(svg)
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  try {
    const address = fixture.address()
    if (address === null || typeof address === 'string')
      throw new Error('Missing SVG fixture port.')
    const documentUrl = `http://127.0.0.1:${address.port}/export.svg`
    const reopened = await page.context().newPage()
    try {
      const requests: string[] = []
      reopened.on('request', (request) => {
        if (!request.url().startsWith('data:')) requests.push(request.url())
      })
      const response = await reopened.goto(documentUrl)
      expect(response?.status()).toBe(200)
      expect(await response?.body()).toEqual(svg)
      expect(await reopened.evaluate(() => document.contentType)).toBe(
        'image/svg+xml'
      )
      await expect(reopened.locator('parsererror')).toHaveCount(0)
      expect(
        await reopened.locator('svg').first().getAttribute('viewBox')
      ).toBe(`0 0 ${result.width} ${result.height}`)
      expect(await reopened.locator('path').count()).toBeGreaterThan(5)
      await expect(reopened.locator('polygon')).toHaveCount(4)
      await expect(reopened.locator('image')).toHaveCount(1)
      expect(await reopened.locator('text').allTextContents()).toContain(
        'PNG & SVG'
      )
      await expect(
        reopened.locator('script,foreignObject,style,a')
      ).toHaveCount(0)
      expect(requests).toEqual([documentUrl])
    } finally {
      await reopened.close()
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      fixture.close((error) => (error ? reject(error) : resolve()))
      fixture.closeAllConnections()
    })
  }
  expect(
    await page
      .locator('#graph canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  ).toBe(before)
  await expect(
    page.getByText('The HTML caption is not part of the exported image.')
  ).toHaveCount(1)
  expect(errors).toEqual([])
})
