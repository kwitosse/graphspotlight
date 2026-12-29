import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('node-pictures-page.ts')])
})

type Draw = Parameters<typeof window.pictures.draw>

async function open(browser: Browser, ...options: Draw): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width: 640, height: 480 },
    deviceScaleFactor: options[1]
  })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate((all) => window.pictures.draw(...all), options)
  await settle(page)
  return page
}

/** Images load, and pictures get their best size once the camera rests. */
const settle = (page: Page) => page.waitForTimeout(400)

const picture = async (page: Page) =>
  `data:image/png;base64,${(await page.screenshot()).toString('base64')}`

const difference = async (page: Page, other: Page) =>
  page.evaluate(([a, b]) => window.visual.compare(a, b), [
    await picture(page),
    await picture(other)
  ] as const)

const LIMIT = 0.01
/** With few pixels per node, most of them are smoothed borders. */
const SMALL_LIMIT = 0.03

for (const [pixelRatio, zoom] of [
  [1, 1],
  [2, 1],
  [1, 0.4],
  [1, 0.1],
  [1, 2.7],
  [2, 6]
])
  test(`icons, images and badges look the same in WebGL, ratio ${pixelRatio}, zoom ${zoom}`, async ({
    browser
  }) => {
    const [canvas, webgl] = await Promise.all([
      open(browser, 'canvas', pixelRatio, zoom),
      open(browser, 'webgl', pixelRatio, zoom)
    ])
    expect(await webgl.evaluate(() => window.pictures.usesCanvas())).toBe(false)
    expect(await difference(canvas, webgl)).toBeLessThan(
      zoom < 1 ? SMALL_LIMIT : LIMIT
    )
    await Promise.all([canvas.close(), webgl.close()])
  })

test('they stay right while the camera and nodes move', async ({ browser }) => {
  const pages = await Promise.all([
    open(browser, 'canvas', 1, 1),
    open(browser, 'webgl', 1, 1)
  ])
  for (const page of pages) {
    for (let step = 1; step <= 12; step++)
      await page.evaluate((zoom) => window.pictures.zoom(zoom), 1 + step / 4)
    await page.evaluate(() => {
      window.pictures.move(40, -20)
      window.pictures.hover('n27')
      window.pictures.drag('n40', 20, 10)
    })
    await settle(page)
  }
  expect(await pages[1].evaluate(() => window.pictures.usesCanvas())).toBe(
    false
  )
  expect(await difference(...(pages as [Page, Page]))).toBeLessThan(LIMIT)
  await Promise.all(pages.map((page) => page.close()))
})

test('Canvas takes over close up and with less detail, then hands back', async ({
  browser
}) => {
  const pages = await Promise.all([
    open(browser, 'canvas', 1, 60),
    open(browser, 'webgl', 1, 60)
  ])
  const [, webgl] = pages
  const usesCanvas = () => webgl.evaluate(() => window.pictures.usesCanvas())
  for (const page of pages)
    await page.evaluate(() => window.pictures.move(-275, -85))
  await settle(webgl)
  expect(await usesCanvas()).toBe(true)
  expect(await difference(...(pages as [Page, Page]))).toBeLessThan(LIMIT)
  for (const page of pages)
    await page.evaluate(() => {
      window.pictures.move(0, 0)
      window.pictures.zoom(1)
    })
  await settle(webgl)
  expect(await usesCanvas()).toBe(false)
  expect(await difference(...(pages as [Page, Page]))).toBeLessThan(LIMIT)
  await Promise.all(pages.map((page) => page.close()))

  const reduced = await Promise.all([
    open(browser, 'canvas', 1, 1, { important: true }),
    open(browser, 'webgl', 1, 1, { important: true })
  ])
  for (const page of reduced)
    await page.evaluate(() => window.pictures.hover('n27'))
  await settle(reduced[1])
  expect(await difference(...(reduced as [Page, Page]))).toBeLessThan(LIMIT)
  await Promise.all(reduced.map((page) => page.close()))
})

test('nothing of them is used after the last one is gone', async ({
  browser
}) => {
  const page = await open(browser, 'webgl', 1, 1)
  const warnings: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('INVALID')) warnings.push(message.text())
  })
  await page.evaluate(() => window.pictures.withoutPictures())
  await settle(page)
  expect(warnings).toEqual([])
  await page.close()
})
