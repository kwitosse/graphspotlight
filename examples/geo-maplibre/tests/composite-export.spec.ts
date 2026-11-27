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

/** Pixel comparison in the page; regions not part of the export contract are excluded. */
async function compare(
  page: Page,
  exported: string,
  visible: string,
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
      const [a, b] = await Promise.all([load(exported), load(visible)])
      const pixels = (image: HTMLImageElement) => {
        const canvas = document.createElement('canvas')
        canvas.width = a.naturalWidth
        canvas.height = a.naturalHeight
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        return context.getImageData(0, 0, canvas.width, canvas.height).data
      }
      const pa = pixels(a),
        pb = pixels(b),
        width = a.naturalWidth,
        height = a.naturalHeight,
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

const screenshot = async (page: Page) =>
  `data:image/png;base64,${(
    await page
      .locator('.maplibregl-canvas')
      .screenshot({ animations: 'disabled' })
  ).toString('base64')}`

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
