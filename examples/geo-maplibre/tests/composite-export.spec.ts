import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { stubOpenFreeMap } from './openfreemap-stub.js'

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

async function exportOnce(page: Page): Promise<string> {
  const download = page.waitForEvent('download')
  await page.locator('#export-map').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('graphora-service-locations.png')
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
          '(OpenFreeMap · © OpenStreetMap contributors · Fictional service data by Graphora'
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
