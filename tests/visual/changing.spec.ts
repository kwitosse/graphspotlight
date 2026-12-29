import { expect, test } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('changing-page.ts')])
})

for (const look of ['own', 'shared', 'icons', 'plain'] as const)
  for (const sizes of [false, true])
    test(`nodes that change leave no trace in the kept image: ${look}${sizes ? ', with new sizes' : ''}`, async ({
      browser
    }) => {
      test.setTimeout(120_000)
      const page = await browser.newPage({
        viewport: { width: 640, height: 480 },
        deviceScaleFactor: 1.5
      })
      await page.setContent(
        '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
      )
      for (const content of scripts) await page.addScriptTag({ content })
      const picture = async () => {
        await page.waitForTimeout(700)
        return `data:image/png;base64,${(await page.screenshot()).toString('base64')}`
      }
      const counts = await page.evaluate(
        ([look, sizes]) => window.changing.change(look, 30, 1.5, sizes),
        [look, sizes] as const
      )
      const resting = await picture()
      const { all, wrong } = await page.evaluate(() =>
        window.changing.repaint()
      )
      expect(all).toBeGreaterThan(20_000)
      // Otherwise this would compare complete paints.
      expect(counts.filter((count) => count < all / 3).length).toBeGreaterThan(
        20
      )
      // Changed lines are above all nodes until nothing changes any more.
      if (!sizes) expect(wrong).toBe(0)
      expect(
        await page.evaluate(([one, two]) => window.visual.compare(one, two), [
          resting,
          await picture()
        ] as const)
      ).toBe(0)
      await page.close()
    })
