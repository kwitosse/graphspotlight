import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type {} from './cards-page'

let script: string
test.beforeAll(async () => {
  script = await bundle('cards-page.tsx')
})

const screenshot = async (page: Page) =>
  `data:image/png;base64,${(await page.locator('#root').screenshot()).toString('base64')}`

for (const deviceScaleFactor of [1, 1.5]) {
  test.describe(`${deviceScaleFactor} pixels per point`, () => {
    test.use({ deviceScaleFactor })

    test('cards and edges stay together while the camera moves', async ({
      page
    }) => {
      await page.setContent(
        '<style>body{margin:0}#root{width:640px;height:480px;overflow:hidden}</style><div id="root"></div>'
      )
      await page.addScriptTag({ content: script })
      await page.waitForFunction(() => window.cards)
      await page.evaluate(() => window.cards.look(3, 2, 1))
      await page.evaluate(() => window.cards.rest())
      for (const [x, y, zoom] of [
        [40.3, 21.7, 1],
        // At this end, the page shows the margin of the picture.
        [130.4, 80.2, 1],
        [120.9, 71.3, 1.037],
        [97.3, 64.9, 0.913]
      ]) {
        // The first step from a rest paints the picture that the next one moves.
        await page.evaluate(
          ([x, y, zoom]) => window.cards.look(x - 60.5, y - 33.25, zoom / 1.04),
          [x, y, zoom]
        )
        await page.evaluate(
          ([x, y, zoom]) => window.cards.look(x, y, zoom),
          [x, y, zoom]
        )
        expect(await page.evaluate(() => window.cards.isMoving())).toBe(true)
        const moving = await screenshot(page)
        await page.evaluate(() => window.cards.rest())
        expect(await page.evaluate(() => window.cards.isMoving())).toBe(false)
        const wrong = await page.evaluate(
          ([a, b]) => window.cards.compare(a, b),
          [moving, await screenshot(page)]
        )
        // A gap of one missing edge has several hundred.
        expect(wrong).toBeLessThanOrEqual(60)
      }
    })
  })
}
