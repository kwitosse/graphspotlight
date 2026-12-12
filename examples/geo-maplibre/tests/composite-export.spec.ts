import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { openFreeMapStyle, stubOpenFreeMap } from './openfreemap-stub.js'

test.beforeEach(({ page }) => stubOpenFreeMap(page))

interface Comparison {
  width: number
  height: number
  compared: number
  differing: number
  meanDelta: number
  attributionLuma: number
}

interface VisibleFrame {
  readonly url: string
  readonly crop: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }
}

/** Pixel comparison in the page; regions not part of the export contract are excluded. */
async function compare(
  page: Page,
  exported: string | VisibleFrame,
  visible: VisibleFrame,
  exclude: { right: number; top: number; bottom: number; ratio: number }
): Promise<Comparison> {
  return page.evaluate(
    async ({ exported, visible, exclude }) => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image()
          image.onload = () => resolve(image)
          image.onerror = () => reject(Error('decode'))
          image.src = src
        })
      const [a, b] = await Promise.all([
        load(typeof exported === 'string' ? exported : exported.url),
        load(visible.url)
      ])
      const width =
          typeof exported === 'string' ? a.naturalWidth : exported.crop.width,
        height =
          typeof exported === 'string' ? a.naturalHeight : exported.crop.height
      const pixels = (image: HTMLImageElement, crop?: VisibleFrame['crop']) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')!
        if (crop) {
          if (
            crop.width !== width ||
            crop.height !== height ||
            crop.x + width > image.naturalWidth ||
            crop.y + height > image.naturalHeight ||
            image.naturalWidth - width > Math.ceil(exclude.ratio) ||
            image.naturalHeight - height > Math.ceil(exclude.ratio)
          )
            throw new Error(
              'The screenshot does not cover the map framebuffer.'
            )
          context.drawImage(image, -crop.x, -crop.y)
        } else context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, width, height).data
      }
      const pa = pixels(
          a,
          typeof exported === 'string' ? undefined : exported.crop
        ),
        pb = pixels(b, visible.crop),
        r = exclude.ratio
      let compared = 0,
        differing = 0,
        total = 0
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          // Native HTML zoom control (top right) and attribution strip (bottom).
          if (x >= width - exclude.right * r && y < exclude.top * r) continue
          if (y >= height - exclude.bottom * r) continue
          const i = (y * width + x) * 4,
            delta =
              (Math.abs(pa[i]! - pb[i]!) +
                Math.abs(pa[i + 1]! - pb[i + 1]!) +
                Math.abs(pa[i + 2]! - pb[i + 2]!)) /
              3
          compared++
          total += delta
          if (delta > 24) differing++
        }
      const corner = ((height - 2) * width + (width - 2)) * 4
      return {
        width,
        height,
        compared,
        differing,
        meanDelta: total / compared,
        attributionLuma: (pa[corner]! + pa[corner + 1]! + pa[corner + 2]!) / 3
      }
    },
    { exported, visible, exclude }
  )
}

async function exportOnce(
  page: Page,
  filename = 'graphora-service-locations.png'
): Promise<string> {
  const download = page.waitForEvent('download')
  await page.locator('#export-map').click()
  const file = await download
  expect(file.suggestedFilename()).toBe(filename)
  const bytes = await readFile((await file.path())!)
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  return `data:image/png;base64,${bytes.toString('base64')}`
}

async function screenshot(page: Page): Promise<VisibleFrame> {
  const canvas = page.locator('.maplibregl-canvas')
  await canvas.scrollIntoViewIfNeeded()
  const crop = await canvas.evaluate((element: HTMLCanvasElement) => {
    const box = element.getBoundingClientRect()
    const left = box.left + window.scrollX
    const top = box.top + window.scrollY
    const ratio = window.devicePixelRatio
    // Playwright encloses the bounds in CSS pixels. Chrome rasterizes the
    // canvas at the nearest device pixel within that screenshot.
    return {
      x: Math.round(left * ratio) - Math.round(Math.floor(left) * ratio),
      y: Math.round(top * ratio) - Math.round(Math.floor(top) * ratio),
      width: element.width,
      height: element.height
    }
  })
  const png = await canvas.screenshot({ animations: 'disabled' })
  return { url: `data:image/png;base64,${png.toString('base64')}`, crop }
}

for (const ratio of [1, 2])
  for (const framework of ['vanilla', 'react'])
    test.describe(`${framework} DPR${ratio}`, () => {
      test.use({ deviceScaleFactor: ratio })
      test(`${framework} DPR${ratio}: exported PNG equals the visible map+graph frame and adds attribution`, async ({
        page
      }) => {
        const errors: string[] = []
        page.on('pageerror', (error) => errors.push(error.message))
        await page.goto(`/${framework}/`)
        await expect(page.locator('#status')).toContainText('Map ready')
        await expect(page.locator('#export-map')).toBeEnabled()
        await expect(page.locator('#export-availability')).toBeEmpty()
        // Select a node first: export must keep selection, camera and source.
        await page.locator('#search').fill('Berlin gateway')
        await page.locator('#results button').first().click()
        const selection = await page.locator('#selection').textContent()
        const before = await screenshot(page)
        const exported = await exportOnce(page)
        await expect(page.locator('#export-status')).toContainText(
          'with basemap, graph and attribution'
        )
        // Provider credits from the style come first; the page's own line is appended.
        await expect(page.locator('#export-status')).toContainText(
          '(OpenFreeMap · © OpenStreetMap contributors · Fictional service data by GraphSpotlight'
        )
        await expect(page.locator('#export-map')).toBeEnabled()
        const after = await screenshot(page)
        const box = (await page.locator('.maplibregl-canvas').boundingBox())!
        const exclude = { right: 48, top: 80, bottom: 48, ratio }
        const result = await compare(page, exported, before, exclude)
        expect(result.width).toBe(Math.round(box.width * ratio))
        expect(result.height).toBe(Math.round(box.height * ratio))
        // Same frame: at most antialiasing noise outside excluded native HTML.
        expect(result.differing / result.compared).toBeLessThan(0.002)
        expect(result.meanDelta).toBeLessThan(1)
        // Attribution strip is drawn into the image.
        expect(result.attributionLuma).toBeGreaterThan(200)
        // Camera/graph unchanged by export.
        const unchanged = await compare(page, after, before, exclude)
        expect(unchanged.differing).toBe(0)
        await expect(page.locator('#selection')).toHaveText(selection!)
        // The graph is really part of the export: hiding the overlay changes pixels.
        await page.locator('#overlay').evaluate((node) => {
          ;(node as HTMLElement).style.opacity = '0'
        })
        const mapOnly = await screenshot(page)
        await page.locator('#overlay').evaluate((node) => {
          ;(node as HTMLElement).style.opacity = ''
        })
        const graphPixels = await compare(page, exported, mapOnly, exclude)
        expect(graphPixels.differing).toBeGreaterThan(200 * ratio * ratio)
        expect(errors).toEqual([])
      })
    })

test('topology and lost WebGL context disable export with a reason; restore re-enables it', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/')
  await expect(page.locator('#status')).toContainText('Map ready')
  await page.locator('#mode').click()
  await expect(page.locator('#scene-title')).toHaveText('Same source topology')
  await expect(page.locator('#export-map')).toBeDisabled()
  await expect(page.locator('#export-availability')).toContainText(
    'requires map mode'
  )
  await page.locator('#mode').click()
  await expect(page.locator('#export-map')).toBeEnabled()
  await page.evaluate(() => {
    const canvas =
      document.querySelector<HTMLCanvasElement>('.maplibregl-canvas')!
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl'))!
    const lose = gl.getExtension('WEBGL_lose_context')!
    ;(window as unknown as { loseExtension: unknown }).loseExtension = lose
    lose.loseContext()
  })
  await expect(page.locator('#export-map')).toBeDisabled()
  await expect(page.locator('#export-availability')).toContainText(
    'same current frame'
  )
  await page.evaluate(() => {
    ;(
      window as unknown as { loseExtension: { restoreContext(): void } }
    ).loseExtension.restoreContext()
  })
  await expect(page.locator('#export-map')).toBeEnabled({ timeout: 15_000 })
  const exported = await exportOnce(page)
  const result = await compare(page, exported, await screenshot(page), {
    right: 48,
    top: 80,
    bottom: 48,
    ratio: 1
  })
  expect(result.differing / result.compared).toBeLessThan(0.002)
  expect(errors).toEqual([])
})

async function expectSourceFailure(page: Page, downloads: unknown[]) {
  const button = page.getByRole('button', { name: 'Export map image (PNG)' })
  await expect(button).toBeDisabled()
  await expect(page.locator('#export-availability')).toContainText(
    'a map source failed to load'
  )
  // Exercise the export guard even when the normal control is disabled.
  await button.dispatchEvent('click')
  await expect(page.locator('#export-status')).toContainText(
    'geo-export-map-error'
  )
  expect(downloads).toEqual([])
}

for (const framework of ['vanilla', 'react']) {
  test(`${framework}: visitor blocks a failed native basemap image`, async ({
    page
  }) => {
    const origin = 'http://127.0.0.1:4189'
    const image = origin + '/missing-native-image.png'
    const downloads: unknown[] = []
    page.on('download', (file) => downloads.push(file))
    await page.route(image, (route) =>
      route.fulfill({ status: 404, body: 'Image unavailable' })
    )
    await page.route(openFreeMapStyle, (route) =>
      route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          version: 8,
          sources: {
            survey: {
              type: 'image',
              url: image,
              coordinates: [
                [-10, 60],
                [20, 60],
                [20, 40],
                [-10, 40]
              ]
            }
          },
          layers: [
            {
              id: 'background',
              type: 'background',
              paint: { 'background-color': '#edf1ea' }
            },
            { id: 'survey', type: 'raster', source: 'survey' }
          ]
        }
      })
    )
    const failed = page.waitForResponse(image)
    await page.goto(`/${framework}/`)
    expect((await failed).status()).toBe(404)
    await expect(page.locator('#basemap-status')).toHaveText(
      'Some map sources are unavailable.'
    )
    await expectSourceFailure(page, downloads)
  })

  test(`${framework}: copied recipe exports real pixels and credits`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 1000, height: 720 })
    await page.goto(`/recipes/${framework}/`)
    const png = await exportOnce(page, 'graphora-map.png')
    await expect(page.locator('#export-status')).toContainText(
      'Local synthetic map image'
    )
    const sample = await page.evaluate(async (url) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const probe = document.createElement('canvas')
      probe.width = image.width
      probe.height = image.height
      const context = probe.getContext('2d')!
      context.drawImage(image, 0, 0)
      const pixel = (x: number, y: number) =>
        Array.from(context.getImageData(x, y, 1, 1).data)
      const creditBand = context.getImageData(
        image.width - 180,
        image.height - 18,
        176,
        16
      ).data
      let creditInk = 0
      for (let index = 0; index < creditBand.length; index += 4)
        if (
          creditBand[index]! < 120 &&
          creditBand[index + 1]! < 120 &&
          creditBand[index + 2]! < 120
        )
          creditInk++
      return {
        image: pixel(
          Math.floor(image.width * 0.62),
          Math.floor(image.height * 0.35)
        ),
        attribution: pixel(image.width - 2, image.height - 2),
        creditInk
      }
    }, png)
    expect(sample.image).toEqual([32, 185, 102, 255])
    expect(
      sample.attribution.slice(0, 3).every((channel) => channel > 200)
    ).toBe(true)
    expect(sample.creditInk).toBeGreaterThan(16)
  })

  test(`${framework}: copied recipe observes a native image failure before attach`, async ({
    page
  }) => {
    const downloads: unknown[] = []
    page.on('download', (file) => downloads.push(file))
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const image = /\/map-source\.png$/
    await page.route(image, async (route) => {
      await held
      await route.fulfill({ status: 404, body: 'Image unavailable' })
    })
    const request = page.waitForRequest(image)
    const response = page.waitForResponse(image)
    try {
      await page.goto(`/recipes/${framework}/`, {
        waitUntil: 'domcontentloaded'
      })
      await request
      await expect(page.locator('canvas[data-graphora-renderer]')).toHaveCount(
        0
      )
      await expect(page.locator('#status')).toHaveText('Preparing consumer…')
    } finally {
      release()
    }
    expect((await response).status()).toBe(404)
    await expect(page.locator('#status')).toHaveText(
      'ready: 2 usable source locations'
    )
    await expectSourceFailure(page, downloads)
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent('pagehide'))
    )
    await expect(page.locator('#map canvas')).toHaveCount(0)
    await page
      .getByRole('button', { name: 'Export map image (PNG)' })
      .dispatchEvent('click')
    expect(downloads).toEqual([])
    await page.unroute(image)
    await page.reload()
    await exportOnce(page, 'graphora-map.png')
    expect(downloads).toHaveLength(1)
  })
}
