import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type {} from './cards-page'

let script: string
test.beforeAll(async () => {
  script = await bundle('cards-page.tsx')
})

const screenshot = async (page: Page) =>
  `data:image/png;base64,${(await page.locator('#root').screenshot()).toString('base64')}`

for (const [deviceScaleFactor, edges] of [
  [1, 'plain'],
  [1.5, 'plain'],
  [1, 'rich'],
  [2, 'rich']
] as const) {
  test.describe(`${deviceScaleFactor} pixels per point, ${edges} edges`, () => {
    test.use({ deviceScaleFactor })

    test('cards and edges stay together while the camera moves', async ({
      page
    }) => {
      await page.setContent(
        '<style>body{margin:0}#root{width:640px;height:480px;overflow:hidden}' +
          // An app can style its own drawings like this.
          'svg{width:1em}path,text{stroke:red!important;fill:red!important}</style><div id="root"></div>'
      )
      await page.evaluate((edges) => {
        document.body.dataset.edges = edges
      }, edges)
      await page.addScriptTag({ content: script })
      await page.waitForFunction(() => window.cards)
      await page.evaluate(() => window.cards.look(3, 2, 1))
      await page.evaluate(() => window.cards.rest())
      // Below a zoom of 1, edges have no names, neither moving nor at rest.
      const closer = edges === 'rich' ? 1.15 : 1
      // A picture that grows also has longer dashes and larger names until the
      // camera rests, so only plain edges can be compared after that.
      const growth = edges === 'rich' ? 1 : 1.04
      for (const [x, y, scale] of [
        [40.3, 21.7, 1],
        // At this end, the page shows the margin of the picture.
        [130.4, 80.2, 1],
        [120.9, 71.3, 1.037],
        [97.3, 64.9, 0.913]
      ]) {
        const zoom = scale * closer
        // Between two pixels, names look different from those at rest.
        const steps = edges === 'rich' ? [60 / zoom, 33 / zoom] : [60.5, 33.25]
        // The first step from a rest paints the picture that the next one moves.
        await page.evaluate(
          ([x, y, zoom]) => window.cards.look(x, y, zoom),
          [x - steps[0], y - steps[1], zoom / growth]
        )
        await page.evaluate(
          ([x, y, zoom]) => window.cards.look(x, y, zoom),
          [x, y, zoom]
        )
        expect(await page.evaluate(() => window.cards.isMoving())).toBe(true)
        expect(await page.evaluate(() => window.cards.picture())).toBe(
          'vectors'
        )
        const moving = await screenshot(page)
        await page.evaluate(() => window.cards.rest())
        expect(await page.evaluate(() => window.cards.isMoving())).toBe(false)
        // The canvas itself chooses where names have room.
        expect(await page.evaluate(() => window.cards.picture())).toBe(
          edges === 'rich' ? null : 'vectors'
        )
        const resting = await screenshot(page)
        await page.evaluate(() => window.cards.paint())
        expect(await page.evaluate(() => window.cards.picture())).toBe(null)
        const still = await screenshot(page)
        const [wrong, wrongAtRest] = await page.evaluate(
          async ([a, b, c]) => [
            await window.cards.compare(a, c),
            await window.cards.compare(b, c)
          ],
          [moving, resting, still]
        )
        expect(wrongAtRest).toBeLessThanOrEqual(60)
        // A gap of one missing edge has several hundred. Thick lines and names
        // are smoothed a little differently in vectors.
        expect(wrong).toBeLessThanOrEqual(
          edges === 'rich' ? 200 * deviceScaleFactor ** 2 : 60
        )
      }
    })
  })
}

test.describe('edges that stay vectors after a move', () => {
  test.beforeEach(async ({ page }) => {
    await page.setContent(
      '<style>body{margin:0}#root{width:640px;height:480px;overflow:hidden}</style><div id="root"></div>'
    )
    await page.addScriptTag({ content: script })
    await page.waitForFunction(() => window.cards)
    await page.evaluate(() => window.cards.look(3, 2, 1))
    await page.evaluate(() => window.cards.look(20, 10, 1))
    await page.evaluate(() => window.cards.rest())
  })

  test('show the edge under the pointer like the canvas', async ({ page }) => {
    for (const edge of ['e250', 'e251', null, 'e230']) {
      await page.evaluate((edge) => window.cards.hover(edge), edge)
      expect(await page.evaluate(() => window.cards.picture())).toBe('vectors')
      const vectors = await screenshot(page)
      await page.evaluate(() => window.cards.paint())
      expect(await page.evaluate(() => window.cards.picture())).toBe(null)
      expect(
        await page.evaluate(([a, b]) => window.cards.compare(a, b), [
          vectors,
          await screenshot(page)
        ] as const)
      ).toBeLessThanOrEqual(60)
      // The next move starts with an edge under the pointer.
      await page.evaluate(() => window.cards.look(25, 10, 1))
      await page.evaluate(() => window.cards.look(20, 10, 1))
      await page.evaluate(() => window.cards.rest())
    }
  })

  test('let the wheel and the pointer through', async ({ page }) => {
    // Between two cards, during and after a move.
    await page.mouse.move(320, 3)
    let { zoom } = await page.evaluate(() => window.cards.camera())
    for (let turn = 0; turn < 4; turn++) {
      await page.mouse.wheel(0, 30)
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(resolve))
      )
      await page.waitForTimeout(50)
      const next = await page.evaluate(() => window.cards.camera())
      expect(next.zoom).toBeLessThan(zoom)
      zoom = next.zoom
    }
    const before = await page.evaluate(() => window.cards.camera())
    await page.mouse.down()
    await page.mouse.move(380, 23, { steps: 4 })
    await page.mouse.up()
    const after = await page.evaluate(() => window.cards.camera())
    expect((before.x - after.x) * zoom).toBeCloseTo(60, 0)
  })
})
