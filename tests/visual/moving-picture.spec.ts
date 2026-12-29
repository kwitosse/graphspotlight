import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('moving-page.ts')])
})

async function open(browser: Browser, x: number, zoom: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate(([x, zoom]) => window.moving.open(x, zoom), [
    x,
    zoom
  ] as const)
  await page.waitForTimeout(400)
  return page
}

/** Moves in small steps, one per frame, and stays there. */
const drag = (page: Page, from: number, to: number, zoom = 1) =>
  page.evaluate(
    async ([from, to, zoom]) => {
      const before = window.moving.paints()
      for (let step = 1; step <= 20; step++) {
        window.moving.move(from + ((to - from) * step) / 20, zoom)
        await new Promise(requestAnimationFrame)
      }
      return window.moving.paints() - before
    },
    [from, to, zoom] as const
  )

const picture = async (page: Page) =>
  `data:image/png;base64,${(await page.screenshot()).toString('base64')}`

const difference = async (page: Page, a: string, b: string) =>
  page.evaluate(([a, b]) => window.visual.compare(a, b), [a, b] as const)

test('a graph with 10,000 names moves as one picture without gaps', async ({
  browser
}) => {
  const [page, still] = await Promise.all([
    open(browser, 0, 1),
    open(browser, 140, 1)
  ])
  const paints = await drag(page, 0, 140)
  const moving = await picture(page)
  // One picture, and maybe the exact paint of a slow computer at rest.
  expect(paints).toBeLessThanOrEqual(3)
  const expected = await picture(still)
  // The border shows what was outside the page before.
  expect(await difference(page, moving, expected)).toBeLessThan(0.01)
  await page.waitForTimeout(400)
  expect(await difference(page, await picture(page), expected)).toBeLessThan(
    0.002
  )
  await Promise.all([page.close(), still.close()])
})

test('names are sharp again after a zoom', async ({ browser }) => {
  const [page, still] = await Promise.all([
    open(browser, 0, 1),
    open(browser, 0, 1.3)
  ])
  await drag(page, 0, 0, 1.3)
  await page.waitForTimeout(400)
  expect(
    await difference(page, await picture(page), await picture(still))
  ).toBeLessThan(0.002)
  await Promise.all([page.close(), still.close()])
})
