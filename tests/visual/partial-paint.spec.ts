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

for (const shape of ['line', 'mixed'] as const)
  for (const raise of [false, true])
    test(`new items leave no trace: ${shape}, ${raise ? 'raised' : 'in place'}`, async ({
      page
    }) => {
      await page.setContent(
        '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
      )
      await page.addScriptTag({ content: script })
      for (const [seed, pixelRatio] of [
        [4, 1],
        [5, 1.5]
      ] as const) {
        const result = await page.evaluate(
          (options) => window.partialPaint(options),
          { seed, shape, raise, labels: true, pixelRatio, grow: true }
        )
        expect(result.partial).toBeGreaterThan(result.steps / 3)
        expect(result.wrong).toBeLessThanOrEqual(5)
      }
    })

for (const shape of ['line', 'mixed'] as const)
  for (const grow of [false, true])
    test(`removed items leave no trace: ${shape}${grow ? ', while others arrive' : ''}`, async ({
      page
    }) => {
      await page.setContent(
        '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
      )
      await page.addScriptTag({ content: script })
      for (const [seed, pixelRatio, raise] of [
        [6, 1, false],
        [7, 1.5, true]
      ] as const) {
        const result = await page.evaluate(
          (options) => window.partialPaint(options),
          { seed, shape, raise, labels: true, pixelRatio, grow, shrink: true }
        )
        expect(result.partial).toBeGreaterThan(result.steps / 3)
        expect(result.wrong).toBeLessThanOrEqual(5)
      }
    })

for (const [name, options] of [
  [
    'drawings of the app stay whole while the shapes of edges are reused',
    { own: true }
  ],
  [
    'partial paint follows measured sizes below an HTML layer',
    { measured: true }
  ]
] as const)
  test(name, async ({ page }) => {
    await page.setContent(
      '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
    )
    await page.addScriptTag({ content: script })
    const result = await page.evaluate(
      (options) =>
        window.partialPaint({
          seed: 3,
          shape: 'line',
          raise: false,
          labels: false,
          pixelRatio: 1,
          ...options
        }),
      options
    )
    expect(result.partial).toBeGreaterThan(result.steps / 3)
    expect(result.wrong).toBeLessThanOrEqual(5)
  })
