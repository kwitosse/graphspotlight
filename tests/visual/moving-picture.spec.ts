import { expect, test, type Browser, type Page } from '@playwright/test'

import { bundle } from './bundle'

let scripts: string[]
test.beforeAll(async () => {
  scripts = await Promise.all([bundle(), bundle('moving-page.ts')])
})

async function open(
  browser: Browser,
  x: number,
  zoom: number,
  nodes?: number
): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  for (const content of scripts) await page.addScriptTag({ content })
  await page.evaluate(
    ([x, zoom, nodes]) => window.moving.open(x, zoom, nodes),
    [x, zoom, nodes] as const
  )
  await page.waitForTimeout(400)
  return page
}

/** Moves in small steps, one per frame, and stays there. */
const drag = (page: Page, from: number, to: number, zoom = 1, steps = 20) =>
  page.evaluate(
    async ([from, to, zoom, steps]) => {
      const before = window.moving.paints()
      for (let step = 1; step <= steps; step++) {
        window.moving.move(from + ((to - from) * step) / steps, zoom)
        await new Promise(requestAnimationFrame)
      }
      return window.moving.paints() - before
    },
    [from, to, zoom, steps] as const
  )

const picture = async (page: Page, border = 0) => {
  const clip = { x: border, y: 0, width: 640 - 2 * border, height: 480 }
  return `data:image/png;base64,${(await page.screenshot({ clip })).toString('base64')}`
}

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

test('a picture painted in parts shows the same as one painted at once', async ({
  browser
}) => {
  const [page, still] = await Promise.all([
    open(browser, 0, 2),
    open(browser, 350, 2)
  ])
  // At this zoom all names fit, so each picture shows the same ones.
  await drag(page, 0, 350, 2, 70)
  // At the border, only a page at rest moves names to where they fit.
  const moving = await picture(page, 80)
  expect(await difference(page, moving, await picture(still, 80))).toBeLessThan(
    0.01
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

test('a smaller graph moves as a picture only where painting is slow', async ({
  browser
}) => {
  const page = await open(browser, 0, 1, 1_000)
  // As sharp as at rest while there is time for it.
  expect(
    await page.evaluate(() => window.moving.paintsAt(12))
  ).toBeGreaterThanOrEqual(19)
  await page.waitForTimeout(400)
  expect(await page.evaluate(() => window.moving.paintsAt(40))).toBeLessThan(12)
  await page.close()
})

for (const [action, zoom, tolerance] of [
  ['a pan', 1, 1],
  // The gap to the node grows with the picture.
  ['a zoom', 1.2, 8]
] as const)
  test(`reports the names of the picture where they are after ${action}`, async ({
    browser
  }) => {
    const [page, still] = await Promise.all([
      open(browser, 0, 1),
      open(browser, 60, zoom)
    ])
    const expected = await still.evaluate(() => window.moving.names(10_000))
    const moving = await page.evaluate(async (zoom) => {
      for (let step = 1; step <= 6; step++) {
        window.moving.move(step * 10, 1 + ((zoom - 1) * step) / 6)
        await new Promise(requestAnimationFrame)
      }
      return window.moving.names(10_000)
    }, zoom)
    const pairs = moving.flatMap(({ text, bounds }) => {
      const same = expected.find((name) => name.text === text)
      return same ? [[bounds, same.bounds] as const] : []
    })
    // Which names win a place can differ at the border of the page.
    expect(pairs.length).toBeGreaterThan(expected.length * 0.6)
    for (const [a, b] of pairs) {
      // At the border, only a page at rest moves names to where they fit.
      if (a.left < 4 || a.right > 636) continue
      expect(Math.abs((a.left + a.right - b.left - b.right) / 2)).toBeLessThan(
        tolerance
      )
      expect(Math.abs((a.top + a.bottom - b.top - b.bottom) / 2)).toBeLessThan(
        tolerance
      )
    }
    await Promise.all([page.close(), still.close()])
  })

test.describe('a picture that waits for the next move', () => {
  /** What the first frames of a move paint. */
  const start = (page: Page) => drag(page, 0, 24, 1, 4)

  test('is painted at rest, and nobody sees it', async ({ browser }) => {
    const page = await open(browser, 0, 1)
    const before = await picture(page)
    await page.waitForTimeout(1500)
    expect(await difference(page, before, await picture(page))).toBe(0)
    expect(await start(page)).toBe(0)
    // Again after the camera came to rest.
    await page.waitForTimeout(1500)
    expect(await drag(page, 24, 40, 1, 4)).toBe(0)
    await page.close()
  })

  test('is good enough after the pointer was over a node', async ({
    browser
  }) => {
    const [page, still] = await Promise.all([
      open(browser, 0, 1),
      open(browser, 24, 1)
    ])
    await page.waitForTimeout(1500)
    await page.evaluate(() => window.moving.hover('n5050'))
    await page.waitForTimeout(400)
    await page.evaluate(() => window.moving.hover(null))
    await page.waitForTimeout(100)
    expect(await start(page)).toBe(0)
    expect(
      await difference(page, await picture(page), await picture(still))
    ).toBeLessThan(0.01)
    await Promise.all([page.close(), still.close()])
  })

  for (const [when, wait] of [
    ['soon', 0],
    ['after a while', 1500]
  ] as const)
    test(`does not show old data, ${when} after a change`, async ({
      browser
    }) => {
      const [page, still] = await Promise.all([
        open(browser, 0, 1),
        open(browser, 24, 1)
      ])
      await page.waitForTimeout(1500)
      for (const each of [page, still])
        await each.evaluate(() => {
          for (let index = 5030; index < 5070; index++)
            window.moving.put(`n${index}`, (index - 5050) * 60 + 20, 95)
        })
      await page.waitForTimeout(wait)
      await start(page)
      const moving = await picture(page)
      await still.waitForTimeout(400)
      expect(await difference(page, moving, await picture(still))).toBeLessThan(
        0.01
      )
      await Promise.all([page.close(), still.close()])
    })
})
