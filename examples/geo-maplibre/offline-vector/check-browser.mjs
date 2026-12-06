/* global window, document, Image, PageTransitionEvent */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { URL } from 'node:url'
import { chromium, expect } from '@playwright/test'

const credit = 'Local synthetic harbor survey'

export async function verifyOfflineVector(origin, base) {
  const browser = await chromium.launch({
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader']
  })
  try {
    for (const [width, ratio] of [
      [1080, 1],
      [390, 2]
    ]) {
      const page = await browser.newPage({
        viewport: { width, height: 850 },
        deviceScaleFactor: ratio,
        acceptDownloads: true
      })
      try {
        const { errors, requests, downloads } = await observePage(page, origin)
        const status = page.locator('#survey-status')
        const selection = page.locator('#selection')
        const option = page.getByRole('combobox', { name: 'Chart style' })
        const native = page.locator('.maplibregl-canvas')
        const graph = page.locator('canvas[data-graphora-renderer]')
        const exportButton = page.locator('#export-map')
        const exportResult = page.locator('#export-result')
        const creditLabel = page.locator('#credit')
        await page.goto(origin + base)
        await expect(status).toHaveText('Local vector survey ready.')
        await expect(native).toHaveCount(1)
        await expect(graph).toHaveCount(1)
        await expect(creditLabel).toHaveText(credit)
        await expect(
          page.locator('.maplibregl-ctrl-attrib-inner')
        ).toContainText(credit)
        assert.ok(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth
          )
        )

        await pickCenter(native)
        await expect(selection).toHaveText('Signal relay (relay)')
        await verifyPng(page, exportButton, native, ratio, [221, 223, 183, 255])
        await expect(exportResult).toHaveText(
          'Exported map and graph (' + credit + ').'
        )

        await option.selectOption('night')
        await expect(status).toHaveText('Local vector survey ready.')
        await expect(selection).toHaveText('Signal relay (relay)')
        await verifyPng(page, exportButton, native, ratio, [47, 89, 98, 255])
        await page.getByRole('button', { name: 'Harbor gateway' }).click()
        await pickCenter(native)
        await expect(selection).toHaveText('Signal relay (relay)')

        const invalid = page.waitForResponse(
          (response) =>
            response.url() === origin + base + 'unavailable-survey.txt'
        )
        await option.selectOption('unavailable')
        assert.equal((await invalid).status(), 200)
        await expect(status).toHaveText(
          'Local vector survey unavailable. PNG export is blocked.'
        )
        await expect(creditLabel).toBeVisible()
        await expect(exportButton).toBeDisabled()
        await exportButton.dispatchEvent('click')
        await expect(exportResult).toHaveText('Map and graph PNG unavailable.')
        await expect(exportResult).toHaveAttribute(
          'data-code',
          'geo-export-map-error'
        )
        assert.equal(downloads.length, 2)
        await expect(selection).toHaveText('Signal relay (relay)')

        await option.selectOption('day')
        await expect(status).toHaveText('Local vector survey ready.')
        await verifyPng(page, exportButton, native, ratio, [221, 223, 183, 255])
        await page.getByRole('button', { name: 'Harbor gateway' }).click()
        await page
          .getByRole('button', { name: 'Focus selected location' })
          .click()
        // The visible selection changes only via the next genuine graph pick.
        await page.getByRole('button', { name: 'East depot' }).click()
        await pickCenter(native)
        await expect(selection).toHaveText('Harbor gateway (gateway)')

        await page.evaluate(() =>
          window.dispatchEvent(
            new PageTransitionEvent('pagehide', { persisted: true })
          )
        )
        await expect(native).toHaveCount(1)
        await expect(graph).toHaveCount(1)
        await page.evaluate(() =>
          window.dispatchEvent(new PageTransitionEvent('pagehide'))
        )
        await expect(page.locator('canvas')).toHaveCount(0)
        await expect(exportButton).toBeDisabled()
        assert.equal(downloads.length, 3)
        assert.ok(requests.includes(base + 'survey.geojson'))
        assert.ok(
          requests.some((url) =>
            /^\/.+\/assets\/maplibre-gl-worker-.*\.mjs$/.test(url)
          )
        )
        assert.deepEqual(errors, [])
      } finally {
        await page.close()
      }
    }

    // Observe a real failing same-origin request before any overlay attaches.
    const page = await browser.newPage({ acceptDownloads: true })
    try {
      const { errors, downloads } = await observePage(page, origin)
      const url = origin + base + 'survey.geojson'
      let release = () => {}
      const held = new Promise((resolve) => {
        release = resolve
      })
      await page.route(url, async (route) => {
        await held
        await route.fulfill({
          status: 404,
          body: 'Synthetic fixture unavailable'
        })
      })
      const request = page.waitForRequest(url)
      const response = page.waitForResponse(url)
      const graph = page.locator('canvas[data-graphora-renderer]')
      const status = page.locator('#survey-status')
      const exportButton = page.locator('#export-map')
      try {
        await page.goto(origin + base, { waitUntil: 'domcontentloaded' })
        await request
        await expect(graph).toHaveCount(0)
        await expect(exportButton).toBeDisabled()
        await expect(status).toHaveText('Loading local vector survey…')
      } finally {
        release()
      }
      assert.equal((await response).status(), 404)
      await expect(status).toHaveText(
        'Local vector survey unavailable. PNG export is blocked.'
      )
      await expect(graph).toHaveCount(1)
      await expect(exportButton).toBeDisabled()
      await exportButton.dispatchEvent('click')
      await expect(page.locator('#export-result')).toHaveText(
        'Map and graph PNG unavailable.'
      )
      await expect(page.locator('#export-result')).toHaveAttribute(
        'data-code',
        'geo-export-map-error'
      )
      assert.equal(downloads.length, 0)

      await page.unroute(url)
      await page
        .getByRole('combobox', { name: 'Chart style' })
        .selectOption('night')
      await expect(exportButton).toBeEnabled()
      await expect(status).toHaveText('Local vector survey ready.')
      assert.deepEqual(errors, [])
    } finally {
      await page.close()
    }
  } finally {
    await browser.close()
  }
}

async function observePage(page, origin) {
  const errors = []
  const requests = []
  const downloads = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) =>
    requests.push(new URL(request.url()).pathname)
  )
  page.on('download', (download) => downloads.push(download))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).origin === origin) return route.continue()
    errors.push(url)
    return route.abort()
  })
  return { errors, requests, downloads }
}

async function pickCenter(canvas) {
  const box = await canvas.boundingBox()
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } })
}

async function verifyPng(page, button, mapCanvas, ratio, color) {
  await expect(button).toBeEnabled()
  const pending = page.waitForEvent('download', { timeout: 8000 })
  await button.click()
  const download = await pending.catch(async (cause) => {
    const code = await page.locator('#export-result').getAttribute('data-code')
    throw new Error('Expected a composite PNG. Export reason: ' + code, {
      cause
    })
  })
  assert.equal(download.suggestedFilename(), 'harbor-survey.png')
  const bytes = await readFile(await download.path())
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG')
  const imageUrl = 'data:image/png;base64,' + bytes.toString('base64')
  const box = await mapCanvas.boundingBox()
  const buffer = await mapCanvas.evaluate(
    (canvas) => canvas.width / canvas.getBoundingClientRect().width
  )
  const frame = await page.evaluate(
    async ({ imageUrl, ratio }) => {
      const image = new Image()
      image.src = imageUrl
      await image.decode()
      const { naturalWidth: width, naturalHeight: height } = image
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixel = (x, y) => [
        ...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data
      ]
      // MapLibre's zoom-5 Mercator screen positions before the focus action.
      const world = 512 * 2 ** 5 * ratio
      const geo = (lon, lat) =>
        pixel(
          width / 2 + (lon / 360) * world,
          height / 2 -
            (Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)) *
              world
        )
      const strip = ctx.getImageData(
        width - 105 * ratio,
        height - 16 * ratio,
        100 * ratio,
        12 * ratio
      ).data
      let ink = 0
      for (let i = 0; i < strip.length; i += 4)
        if (strip[i] < 100 && strip[i + 1] < 100 && strip[i + 2] < 100) ink++
      return {
        width,
        height,
        land: geo(-1.8, 1.15),
        marker: geo(1.5, 0.9),
        node: geo(0, 0),
        whiteCredit: pixel(width - 2, height - 2),
        ink
      }
    },
    { imageUrl, ratio }
  )
  assert.ok(Math.abs(buffer - ratio) < 0.01)
  assert.ok(Math.abs(frame.width - box.width * ratio) <= 1)
  assert.ok(Math.abs(frame.height - box.height * ratio) <= 1)
  assert.deepEqual(frame.land, color)
  assert.deepEqual(frame.marker, [220, 90, 54, 255])
  assert.notDeepEqual(
    frame.node,
    color,
    'graph should paint over the vector fill'
  )
  assert.ok(frame.whiteCredit.slice(0, 3).every((channel) => channel > 210))
  assert.ok(frame.ink > 20 * ratio, 'attribution text should appear in the PNG')
}
