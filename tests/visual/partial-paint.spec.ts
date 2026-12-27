import { expect, test } from '@playwright/test'

import { bundle } from './bundle'

let script: string
test.beforeAll(async () => {
  script = await bundle('partial-page.ts')
})

for (const shape of ['line', 'mixed'] as const)
  for (const raise of [false, true])
    test(`partial paint leaves no trace: ${shape}, ${raise ? 'raised' : 'in place'}`, async ({
      page
    }) => {
      await page.setContent(
        '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
      )
      await page.addScriptTag({ content: script })
      for (const [seed, pixelRatio, labels] of [
        [1, 1, false],
        [2, 1.5, true]
      ] as const) {
        const result = await page.evaluate(
          (options) => window.partialPaint(options),
          { seed, shape, raise, labels, pixelRatio }
        )
        // Otherwise this would compare complete paints.
        expect(result.partial).toBeGreaterThan(result.steps / 3)
        // Clipping can change how single pixels of a thin line are smoothed.
        // The smallest node that stays behind covers more than 30.
        expect(result.wrong).toBeLessThanOrEqual(5)
      }
    })
