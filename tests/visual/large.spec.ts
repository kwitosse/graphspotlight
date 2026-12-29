import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('large-page.ts')])
})

async function open(
  browser: Browser,
  all: boolean,
  busy = false
): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate(
    ([all, busy]) => (busy ? window.large.drawBusy() : window.large.draw(all)),
    [all, busy] as const
  )
  return page
}

/** Waits until the image with all lines is there, which takes many frames. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => void window.large.draws())
  await expect(async () => {
    // Frames and not only time, because a busy page draws nothing for a while.
    const draws = await page.evaluate(async () => {
      const start = performance.now()
      for (
        let frame = 0;
        frame < 30 || performance.now() - start < 400;
        frame++
      )
        await new Promise(requestAnimationFrame)
      return window.large.draws()
    })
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
      await window.large.move()
      return window.large.draws().some(({ thinned }) => thinned)
    })
    expect(thinned).toBe(each === page)
  }
  await Promise.all(pages.map(settle))
  expect(await difference(page, complete)).toBeLessThan(0.002)

  await Promise.all(pages.map((each) => each.close()))
})

test('a drag in a large graph shows all lines again at rest', async ({
  browser
}) => {
  test.setTimeout(180_000)
  const pages = await Promise.all([open(browser, false), open(browser, true)])
  const [page, complete] = pages
  // Canvas paints until the code for dashes is there.
  await page.waitForFunction(() => window.large.first(), null, {
    timeout: 45_000
  })
  await Promise.all(pages.map(settle))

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

test('many long edges move in parts without an empty border', async ({
  browser
}) => {
  test.setTimeout(180_000)
  const page = await open(browser, false, true)
  // Canvas paints until the code for dashes is there.
  await page.waitForFunction(() => window.large.first(), null, {
    timeout: 45_000
  })
  await settle(page)
  for (const camera of [
    (step: number) => [step * 60, step * -20, 0.1],
    (step: number) => [0, 0, 0.1 * 0.985 ** step],
    (step: number) => [0, 0, 0.1 * 1.015 ** step]
  ]) {
    const cameras = Array.from(
      { length: 30 },
      (_, step) => camera(step) as [number, number, number]
    )
    await page.evaluate((camera) => window.large.camera(...camera), cameras[0])
    await settle(page)
    const frames = await page.evaluate(
      (cameras) => window.large.film(cameras),
      cameras
    )
    const counts = frames.map(({ count }) => count).sort((a, b) => a - b)
    // Most frames paint a small part of about 55,000.
    expect(counts[15]).toBeLessThan(15_000)
    for (const step of [6, 29]) {
      await page.evaluate(
        (camera) => window.large.camera(...camera),
        cameras[step]
      )
      await settle(page)
      const still = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`
      const wrong = await page.evaluate(
        ([one, two]) => window.visual.compare(one, two),
        [frames[step].picture, still] as const
      )
      expect(wrong).toBeLessThan(0.02)
    }
  }
  await page.close()
})
