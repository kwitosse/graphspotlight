import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('many-labels-page.ts')])
})

async function open(browser: Browser, pixelRatio: number): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: pixelRatio
  })
  await page.setContent(
    '<style>body{margin:0}#graph{width:1920px;height:1080px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  return page
}

const picture = async (page: Page) =>
  `data:image/png;base64,${(await page.screenshot()).toString('base64')}`

// Text lies between pixels, a texture never does, so it can be one pixel off.
const LIMIT = 0.05

for (const pixelRatio of [1, 2])
  test(`labels from textures look like text, ${pixelRatio} pixels per CSS pixel`, async ({
    browser
  }) => {
    const page = await open(browser, pixelRatio)
    const difference = (one: string, two: string) =>
      page.evaluate(([a, b]) => window.visual.compare(a, b), [
        one,
        two
      ] as const)

    // The first frame paints text. The textures are made while it rests.
    await page.evaluate((ratio) => window.manyLabels.draw(ratio), pixelRatio)
    const text = await picture(page)
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      window.manyLabels.repaint()
      window.manyLabels.hideText()
    })
    await page.waitForTimeout(100)
    expect(await difference(text, await picture(page))).toBeLessThan(LIMIT)

    // On the way, labels appear, and a hovered one changes its look.
    for (let step = 1; step <= 10; step++)
      await page.evaluate((x) => window.manyLabels.move(x, x / 2), step * 48)
    await page.evaluate(() => window.manyLabels.hover('n2410'))
    await page.waitForTimeout(400)
    const moved = await picture(page)

    const other = await open(browser, pixelRatio)
    await other.evaluate((ratio) => {
      window.manyLabels.draw(ratio, { x: 480, y: 240 })
      window.manyLabels.hover('n2410')
    }, pixelRatio)
    await other.waitForTimeout(400)
    expect(await difference(await picture(other), moved)).toBeLessThan(LIMIT)
    await Promise.all([page.close(), other.close()])
  })

test('one long name does not turn the textures off', async ({ browser }) => {
  const page = await open(browser, 1)
  const difference = (one: string, two: string) =>
    page.evaluate(([a, b]) => window.visual.compare(a, b), [one, two] as const)
  await page.evaluate(() => window.manyLabels.draw(1, { x: 0, y: 0 }, true))
  const text = await picture(page)
  await page.waitForTimeout(500)
  await page.evaluate(() => window.manyLabels.repaint())
  await page.waitForTimeout(100)
  const mixed = await picture(page)
  expect(await difference(text, mixed)).toBeLessThan(LIMIT)

  // Only the long ones, and names that lie on them, are still text.
  await page.evaluate(() => window.manyLabels.hideText())
  const textures = await picture(page)
  expect(await difference(mixed, textures)).toBeGreaterThan(0)
  const empty = await open(browser, 1)
  expect(await difference(await picture(empty), textures)).toBeGreaterThan(
    2 * (await difference(mixed, textures))
  )
  await Promise.all([page.close(), empty.close()])
})

test('names stay at their nodes on a very large canvas', async ({
  browser
}) => {
  const page = await open(browser, 2)
  // More pixels than the browser gives a WebGL canvas.
  await page.addStyleTag({
    content: '#graph{width:3000px!important;height:3000px!important}'
  })
  await page.evaluate(() => window.manyLabels.draw(2))
  const text = await picture(page)
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.manyLabels.repaint())
  await page.waitForTimeout(500)
  const difference = await page.evaluate(
    ([a, b]) => window.visual.compare(a, b),
    [text, await picture(page)] as const
  )
  expect(difference).toBeLessThan(LIMIT)
  await page.close()
})
