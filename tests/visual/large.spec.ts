import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('large-page.ts')])
})

async function open(browser: Browser, all: boolean): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate((value) => window.large.draw(value), all)
  return page
}

/** Waits until the image with all lines is there, which takes many frames. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => void window.large.draws())
  await expect(async () => {
    await page.waitForTimeout(400)
    const draws = await page.evaluate(() => window.large.draws())
    expect(draws).toHaveLength(0)
  }).toPass({ timeout: 45_000 })
}

const difference = async (page: Page, other: Page) => {
  const [a, b] = await Promise.all(
    [page, other].map(
      async (each) =>
        `data:image/png;base64,${(await each.screenshot()).toString('base64')}`
    )
  )
  return page.evaluate(([one, two]) => window.visual.compare(one, two), [
    a,
    b
  ] as const)
}

test('a large graph moves without most long edges and shows all at rest', async ({
  browser
}) => {
  test.setTimeout(180_000)
  const pages = await Promise.all([open(browser, false), open(browser, true)])
  const [page, complete] = pages
  // Canvas paints until the code for dashes is there.
  await page.waitForFunction(() => window.large.first(), null, {
    timeout: 45_000
  })
  expect(await page.evaluate(() => window.large.first())).toMatchObject({
    thinned: true
  })
  await Promise.all(pages.map(settle))
  expect(await difference(page, complete)).toBeLessThan(0.002)

  for (const each of pages) {
    const thinned = await each.evaluate(async () => {
      for (let step = 1; step <= 10; step++) {
        window.large.camera(step * 20, 0, 0.1 + step / 200)
        await new Promise(requestAnimationFrame)
      }
      return window.large.draws().some(({ thinned }) => thinned)
    })
    expect(thinned).toBe(each === page)
  }
  await Promise.all(pages.map(settle))
  expect(await difference(page, complete)).toBeLessThan(0.002)

  // Items that change are painted over the image, not with everything else.
  await page.evaluate(() => {
    window.large.draws()
    window.large.hover(17)
  })
  await page.waitForTimeout(400)
  const hover = await page.evaluate(() => window.large.draws())
  expect(hover.reduce((sum, { count }) => sum + count, 0)).toBeLessThan(1_000)
  await complete.evaluate(() => window.large.hover(17))
  for (const each of pages)
    await each.evaluate(() => window.large.drag(400, 300, 200))
  await Promise.all(pages.map(settle))
  expect(await difference(page, complete)).toBeLessThan(0.002)
  await Promise.all(pages.map((each) => each.close()))
})
