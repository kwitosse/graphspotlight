import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('largest-size-page.ts')])
})

type Options = Parameters<typeof window.largest.open>[0]

async function open(browser: Browser, options: Options): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate((options) => window.largest.open(options), options)
  await settle(page)
  return page
}

const settle = (page: Page) => page.waitForTimeout(400)

const picture = async (page: Page) =>
  `data:image/png;base64,${(await page.screenshot()).toString('base64')}`

const difference = async (page: Page, other: Page) =>
  page.evaluate(([a, b]) => window.visual.compare(a, b), [
    await picture(page),
    await picture(other)
  ] as const)

for (const nodes of [120, 900])
  for (const own of [false, true])
    test(`held back nodes and their edges look the same everywhere, ${nodes} nodes${own ? ', own drawings' : ''}`, async ({
      browser
    }) => {
      const pages = await Promise.all(
        (['canvas', 'webgl'] as const).flatMap((backend) =>
          [0.5, 3].map((zoom) => open(browser, { backend, zoom, nodes, own }))
        )
      )
      const [canvas, stillCanvas, webgl, stillWebgl] = pages
      for (const page of [canvas, webgl]) {
        await page.evaluate(async () => {
          for (const zoom of [0.7, 1, 1.4, 2, 2.6, 4, 3]) {
            window.largest.zoom(zoom)
            await new Promise(requestAnimationFrame)
          }
        })
        await settle(page)
      }
      expect(await difference(canvas, stillCanvas)).toBeLessThan(0.001)
      expect(await difference(webgl, stillWebgl)).toBeLessThan(0.001)
      expect(await difference(stillCanvas, stillWebgl)).toBeLessThan(0.01)
      // Back out, where no node is held back.
      for (const page of pages) {
        await page.evaluate(() => window.largest.zoom(0.8))
        await settle(page)
      }
      expect(await difference(canvas, stillCanvas)).toBeLessThan(0.001)
      expect(await difference(webgl, stillWebgl)).toBeLessThan(0.001)
      await Promise.all(pages.map((page) => page.close()))
    })
