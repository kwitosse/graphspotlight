import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type {} from './grid-page'

let script: string
test.beforeAll(async () => {
  script = await bundle('grid-page.ts')
})

type Color = readonly number[]
const PAPER = [255, 247, 224]
const RED = [255, 0, 0]

/** Colors at some points of a picture that is 600 by 400 CSS pixels large. */
async function colorsAt(
  page: Page,
  url: string,
  points: readonly (readonly [number, number])[]
): Promise<Color[]> {
  return page.evaluate(
    async ([url, points]) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 600
      canvas.height = 400
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return points.map(([x, y]) => [
        ...context.getImageData(x, y, 1, 1).data.slice(0, 3)
      ])
    },
    [url, points] as const
  )
}
const onPage = async (
  page: Page,
  points: readonly (readonly [number, number])[]
) =>
  colorsAt(
    page,
    `data:image/png;base64,${(await page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 400 } })).toString('base64')}`,
    points
  )

for (const kind of ['canvas', 'webgl'] as const)
  test.describe(kind, () => {
    test.beforeEach(async ({ page }) => {
      await page.setContent('<!doctype html><title>Grid</title>')
      await page.addScriptTag({ content: script })
    })
    // The point 0 lies at (300, 200), and the nodes at (200, 200) and (400, 200).
    test('shows the grid behind nodes and edges', async ({ page }) => {
      await page.evaluate((kind) => window.showGrid(kind, 'dots'), kind)
      expect(await page.evaluate(() => window.grid.backend())).toBe(kind)
      const [dot, gap, node, edge] = await onPage(page, [
        [340, 120],
        [320, 140],
        [200, 200],
        [300, 200]
      ])
      expect(dot).toEqual(RED)
      expect(gap).toEqual(PAPER)
      expect(node).not.toEqual(RED)
      expect(node).not.toEqual(PAPER)
      // A dot lies under the middle of the edge.
      expect(edge).not.toEqual(RED)

      await page.evaluate(() => window.grid.move(-10, 2))
      const [moved, before] = await onPage(page, [
        // 10 units, or 20 pixels, further right, and twice as far apart.
        [320 + 80, 200 - 80],
        [340, 120]
      ])
      expect(moved).toEqual(RED)
      expect(before).toEqual(PAPER)

      await page.evaluate(() => {
        window.grid.move(0, 1)
        window.grid.remove()
      })
      expect(await onPage(page, [[340, 120]])).toEqual([PAPER])
      expect(await page.locator('#graph > *').count()).toBe(1)
    })

    test('stays with a large graph while the camera moves', async ({
      page
    }) => {
      await page.evaluate(
        (kind) => window.showGrid(kind, 'dots', 100_000),
        kind
      )
      const at = [
        [340, 120],
        [350, 120],
        [360, 120]
      ] as const
      expect(await onPage(page, at)).toEqual([RED, PAPER, PAPER])
      // Shown from the last picture first, then drawn again at rest.
      await page.evaluate(() => {
        window.grid.move(-10, 1)
        window.grid.move(-20, 1)
      })
      expect(await onPage(page, at)).toEqual([PAPER, PAPER, RED])
      await page.waitForTimeout(400)
      expect(await onPage(page, at)).toEqual([PAPER, PAPER, RED])
    })

    test('is in an export only when asked for', async ({ page }) => {
      await page.evaluate((kind) => window.showGrid(kind, 'lines'), kind)
      const at = [
        [340, 130],
        [320, 130]
      ] as const
      for (const format of ['png', 'svg'] as const) {
        const [without, included] = await page.evaluate(
          (format) => [
            window.grid[format](),
            window.grid[format]({ backdrop: true })
          ],
          format
        )
        expect(await colorsAt(page, without!, at)).toEqual([PAPER, PAPER])
        expect(await colorsAt(page, included!, at)).toEqual([RED, PAPER])
      }
      expect(await page.evaluate(() => window.grid.pdf())).toBeGreaterThan(500)
    })
  })
