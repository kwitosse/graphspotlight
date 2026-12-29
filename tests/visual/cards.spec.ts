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
        expect(await page.evaluate(() => window.cards.picture())).toBe(null)
        const still = await screenshot(page)
        const wrong = await page.evaluate(
          ([a, b]) => window.cards.compare(a, b),
          [moving, still]
        )
        // A gap of one missing edge has several hundred. Thick lines and names
        // are smoothed a little differently in vectors.
        expect(wrong).toBeLessThanOrEqual(
          edges === 'rich' ? 200 * deviceScaleFactor ** 2 : 60
        )
      }
    })
  })
}
