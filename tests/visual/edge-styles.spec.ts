import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('edge-styles-page.ts')])
})

type Draw = Parameters<typeof window.styles.draw>

async function open(
  browser: Browser,
  options: Draw,
  reducedMotion: 'reduce' | 'no-preference' = 'reduce'
): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width: 640, height: 480 },
    deviceScaleFactor: options[1],
    reducedMotion
  })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate((all) => window.styles.draw(...all), options)
  if (options[0] === 'webgl')
    await expect.poll(() => backend(page)).toBe('webgl')
  await page.waitForTimeout(250)
  return page
}

const backend = (page: Page) =>
  page.evaluate(() => window.styles.report()?.backend)

const picture = async (page: Page) =>
  `data:image/png;base64,${(await page.screenshot()).toString('base64')}`

const difference = async (page: Page, other: Page) =>
  page.evaluate(([a, b]) => window.visual.compare(a, b), [
    await picture(page),
    await picture(other)
  ] as const)

for (const moves of [false, true])
  for (const [pixelRatio, zoom] of [
    [1, 1],
    [2, 1],
    [1, 0.4],
    [2, 2]
  ])
    test(`${moves ? 'moving' : 'still'} edge styles look the same in WebGL, ratio ${pixelRatio}, zoom ${zoom}`, async ({
      browser
    }) => {
      const pages = await Promise.all([
        open(browser, ['canvas', pixelRatio, zoom, moves]),
        open(browser, ['webgl', pixelRatio, zoom, moves])
      ])
      if (process.env.KEEP)
        for (const [index, page] of pages.entries())
          await page.screenshot({
            path: `${process.env.KEEP}/${moves}-${pixelRatio}-${zoom}-${index}.png`
          })
      const share = await difference(pages[0], pages[1])
      expect(share).toBeLessThan(0.05)
      await Promise.all(pages.map((page) => page.close()))
    })

test('edge styles stay right while the graph changes', async ({ browser }) => {
  const pages = await Promise.all([
    open(browser, ['canvas', 1, 1, false]),
    open(browser, ['webgl', 1, 1, false])
  ])
  const steps = [
    () => {
      for (let step = 1; step <= 5; step++) window.styles.zoom(1 + step / 6)
    },
    () => window.styles.hover('gradient-1'),
    () => window.styles.drag('wave1', -200, 60),
    // A blend shows the color of its nodes.
    () => {
      window.styles.hover(null)
      window.styles.recolor('gradient2', '#facc15')
      window.styles.recolor('gradient3', '#16a34a')
    },
    () => window.styles.zoom(0.7)
  ]
  for (const step of steps) {
    for (const page of pages) await page.evaluate(step)
    await pages[1].waitForTimeout(250)
    expect(await backend(pages[1])).toBe('webgl')
    expect(await difference(pages[0], pages[1])).toBeLessThan(0.05)
  }
  await Promise.all(pages.map((page) => page.close()))
})

test('moving edge styles move, unless people want less motion', async ({
  browser
}) => {
  const moves = async (reducedMotion: 'reduce' | 'no-preference') => {
    const page = await open(browser, ['webgl', 1, 1, true], reducedMotion)
    const before = await picture(page)
    await page.waitForTimeout(300)
    const after = await picture(page)
    expect(await backend(page)).toBe('webgl')
    const share = await page.evaluate(([a, b]) => window.visual.compare(a, b), [
      before,
      after
    ] as const)
    await page.close()
    return share
  }
  expect(await moves('no-preference')).toBeGreaterThan(0.02)
  expect(await moves('reduce')).toBe(0)
})
