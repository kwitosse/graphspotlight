import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('own-drawings-page.ts')])
})

type Draw = Parameters<typeof window.drawings.draw>

async function open(browser: Browser, ...options: Draw): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width: 640, height: 480 },
    deviceScaleFactor: options[1]
  })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate((all) => window.drawings.draw(...all), options)
  if (options[0] === 'webgl' && !options[4]) await onGpu(page)
  await rest(page)
  return page
}

const backend = (page: Page) =>
  page.evaluate(() => window.drawings.report()?.backend)
/** The code for pictures loads after the first frame. */
const onGpu = (page: Page) => expect.poll(() => backend(page)).toBe('webgl')
/** Pictures get their best size once the camera rests. */
const rest = (page: Page) => page.waitForTimeout(250)

const picture = async (page: Page) =>
  `data:image/png;base64,${(await page.screenshot()).toString('base64')}`

const difference = async (page: Page, other: Page) =>
  page.evaluate(([a, b]) => window.visual.compare(a, b), [
    await picture(page),
    await picture(other)
  ] as const)

/** Smoothed borders of the plain nodes and edges alone differ by 0.008. */
const LIMIT = 0.02
/** The same at a zoom of 0.4, where plain nodes and edges differ by 0.04. Very
 * short edges with a pattern also end a little sooner in WebGL. */
const SMALL_LIMIT = 0.07

for (const what of ['dashes', 'patterns', 'nodes'] as const)
  for (const [pixelRatio, zoom] of [
    [1, 1],
    [2, 1],
    [1, 0.4],
    [2, 3]
  ])
    test(`own ${what} look the same in WebGL, ratio ${pixelRatio}, zoom ${zoom}`, async ({
      browser
    }) => {
      const [canvas, webgl] = await Promise.all([
        open(browser, 'canvas', pixelRatio, zoom, [what]),
        open(browser, 'webgl', pixelRatio, zoom, [what])
      ])
      expect(await difference(canvas, webgl)).toBeLessThan(
        zoom < 1 ? SMALL_LIMIT : LIMIT
      )
      await Promise.all([canvas.close(), webgl.close()])
    })

test('own drawings stay right while the camera and nodes move', async ({
  browser
}) => {
  const all = ['dashes', 'patterns', 'nodes'] as const
  const pages = await Promise.all([
    open(browser, 'canvas', 1, 1, all),
    open(browser, 'webgl', 1, 1, all)
  ])
  const [, webgl] = pages
  const compare = async () => {
    await rest(webgl)
    expect(await backend(webgl)).toBe('webgl')
    expect(await difference(...(pages as [Page, Page]))).toBeLessThan(LIMIT)
  }
  for (const page of pages) {
    for (let step = 1; step <= 8; step++)
      await page.evaluate((zoom) => window.drawings.zoom(zoom), 1 + step / 8)
    await page.evaluate(() => {
      window.drawings.move(40, -20)
      window.drawings.hover('n17')
      window.drawings.drag('n20', 20, 10)
      window.drawings.drag('n21', 90, 40)
    })
  }
  await compare()
  for (const page of pages)
    await page.evaluate(() => window.drawings.hover(null))
  await compare()
  for (const page of pages)
    await page.evaluate(() => window.drawings.setVisuals(true))
  await compare()
  for (const page of pages)
    await page.evaluate(() => window.drawings.setVisuals(false))
  await compare()
  await Promise.all(pages.map((page) => page.close()))
})

test('nodes with the same key share a drawing, and moving ones stay on Canvas', async ({
  browser
}) => {
  const shared = await open(browser, 'webgl', 1, 1, ['nodes'])
  await shared.evaluate(() => window.drawings.zoom(1.5))
  await rest(shared)
  const before = await shared.evaluate(() => window.drawings.draws())
  await shared.evaluate(() => window.drawings.zoom(3))
  await rest(shared)
  // Three colors with two opacities, of ten nodes.
  expect(
    (await shared.evaluate(() => window.drawings.draws())) - before
  ).toBeLessThanOrEqual(12)
  await shared.close()

  const moving = await open(browser, 'webgl', 1, 1, ['nodes'], true)
  expect(await moving.evaluate(() => window.drawings.report())).toMatchObject({
    backend: 'canvas',
    fallbackReason: 'custom-visual'
  })
  await moving.close()
})
