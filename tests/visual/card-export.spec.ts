import { expect, test } from '@playwright/test'

import { bundle } from './bundle'

let script: string
test.beforeAll(async () => {
  script = await bundle('card-export-page.tsx')
})
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 440 })
  await page.setContent(
    '<style>body{margin:0;font-family:sans-serif}</style><div id="graph"></div>'
  )
  await page.addScriptTag({ content: script })
})

test('files show a box with a name for each component', async ({ page }) => {
  await page.evaluate(() => window.cardExport.cards())
  const svg = await page.evaluate(() => window.cardExport.svg())
  // The last one has no name, so its id stands there.
  for (const text of ['Web shop', 'long history', 'database', '7'])
    expect(svg).toMatch(new RegExp(`>[^<]*${text}<`))
  const ink = await page.evaluate(() => window.cardExport.inkOfNodes())
  expect(ink).toHaveLength(3)
  for (const pixels of ink) expect(pixels).toBeGreaterThan(50)
  // The page itself stays as it was.
  await expect(page.getByText('3 instances')).toHaveCount(3)
})

test('a graph that starts in a hidden tab is shown as a whole', async ({
  page
}) => {
  const open = (count: number, isHidden: boolean) =>
    page.evaluate(
      ([count, isHidden]) => window.cardExport.hiddenTab(count, isHidden),
      [count, isHidden] as const
    )
  for (const count of [3, 40]) {
    const hidden = await open(count, true)
    expect(hidden.inView).toBe(count)
    expect(hidden).toEqual(await open(count, false))
  }
})
