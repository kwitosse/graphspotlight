import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type {} from './input-page'

test.use({ hasTouch: true })

let script: string
test.beforeAll(async () => {
  script = await bundle('input-page.ts')
})

type Policy = Parameters<typeof window.mountInput>[0]

async function open(page: Page, policy: Policy = {}) {
  await page.setContent('<!doctype html><title>Input</title>')
  await page.addScriptTag({ content: script })
  await page.evaluate((options) => window.mountInput(options), policy)
  const session = await page.context().newCDPSession(page)
  return {
    state: () => page.evaluate(() => window.inputState()),
    touch: (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: number[][]) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: at.map(([x, y], id) => ({ x, y, id }))
      })
  }
}

// The nodes are at (200, 200) and (400, 200) on the page.
test('a mouse selects, drags, moves and zooms, and the page stays', async ({
  page
}) => {
  const { state } = await open(page)
  const { mouse } = page
  await mouse.click(200, 200)
  expect((await state()).selected).toEqual(['a'])

  await mouse.move(200, 200)
  await mouse.down()
  await mouse.move(230, 220, { steps: 4 })
  // The wheel must not pull the page away under the held node.
  await mouse.wheel(0, 200)
  await page.waitForTimeout(200)
  expect(await state()).toMatchObject({ a: { x: -70, y: 20 }, scroll: 0 })
  await mouse.up()

  await mouse.move(300, 350)
  await mouse.down()
  await mouse.move(340, 330, { steps: 4 })
  await mouse.up()
  expect(await state()).toMatchObject({ x: -40, y: 20, zoom: 1 })

  await mouse.wheel(0, -200)
  await expect.poll(async () => (await state()).zoom).toBeGreaterThan(1.3)
  expect((await state()).scroll).toBe(0)
})

test('fingers select, drag, move and zoom, and the page stays', async ({
  page
}) => {
  const { state, touch } = await open(page)
  await touch('touchStart', [200, 200])
  await touch('touchEnd')
  expect((await state()).selected).toEqual(['a'])

  await touch('touchStart', [200, 200])
  for (const step of [10, 20, 30]) await touch('touchMove', [200 + step, 200])
  await touch('touchEnd')
  expect((await state()).a).toEqual({ x: -70, y: 0 })

  // A finger on the background moves the graph and keeps the selection.
  await touch('touchStart', [300, 300])
  for (const step of [20, 40, 60]) await touch('touchMove', [300, 300 - step])
  await touch('touchEnd')
  expect(await state()).toMatchObject({ y: 60, scroll: 0, selected: ['a'] })

  await touch('touchStart', [250, 300], [350, 300])
  for (const step of [20, 40])
    await touch('touchMove', [250 - step, 300], [350 + step, 300])
  await touch('touchEnd')
  expect((await state()).zoom).toBeCloseTo(1.8)
  expect((await state()).scroll).toBe(0)
})

test('a dragged node lines up with its neighbor and shows a line', async ({
  page
}) => {
  const { state } = await open(page, { snapDrag: true })
  const { mouse } = page
  await mouse.move(200, 200)
  await mouse.down()
  await mouse.move(396, 300, { steps: 5 })
  const guides = page.locator('[data-graphspotlight-guides] path')
  await expect(guides).toHaveAttribute('d', /^M400\.0 /)
  expect((await state()).a).toEqual({ x: 100, y: 100 })
  expect(
    await page.locator('[data-graphspotlight-guides]').boundingBox()
  ).toEqual({ x: 0, y: 0, width: 600, height: 400 })
  await mouse.up()
  await expect(guides).toHaveCount(0)
  expect((await state()).a).toEqual({ x: 100, y: 100 })
})

test('tools: the background selects, and the space bar or two fingers move', async ({
  page
}) => {
  const { state, touch } = await open(page, 'tools')
  const { mouse, keyboard } = page
  // The rectangle loads on demand.
  await expect
    .poll(async () => {
      await mouse.move(100, 100)
      await mouse.down()
      await mouse.move(300, 300, { steps: 4 })
      await mouse.up()
      return (await state()).selected
    })
    .toEqual(['a'])
  expect(await state()).toMatchObject({ x: 0, y: 0, a: { x: -100, y: 0 } })

  await mouse.click(500, 350)
  await keyboard.down('Space')
  await mouse.move(200, 200)
  await mouse.down()
  await mouse.move(240, 210, { steps: 4 })
  await keyboard.up('Space')
  await mouse.move(250, 220)
  await mouse.up()
  expect(await state()).toMatchObject({
    x: -50,
    y: -20,
    a: { x: -100, y: 0 },
    selected: [],
    scroll: 0
  })

  // The graph is 50 pixels further right and 20 lower now.
  await touch('touchStart', [350, 120])
  for (const step of [50, 100, 200])
    await touch('touchMove', [350 + step, 120 + step])
  await touch('touchEnd')
  expect((await state()).selected).toEqual(['b'])
  await touch('touchStart', [250, 300], [350, 300])
  for (const step of [20, 40])
    await touch('touchMove', [250, 300 - step], [350, 300 - step])
  await touch('touchEnd')
  expect(await state()).toMatchObject({ x: -50, y: 20, scroll: 0 })
})

test('keys focus, select and move', async ({ page }) => {
  const { state } = await open(page)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  expect((await state()).selected).toEqual(['a'])
  await page.keyboard.press('Shift+ArrowRight')
  expect((await state()).a!.x).toBeGreaterThan(-100)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  expect((await state()).selected).toEqual(['b'])
})

for (const input of ['mouse', 'touch'] as const)
  test(`the graph glides on after a quick ${input} pan`, async ({ page }) => {
    const { state, touch } = await open(page, { panInertia: true })
    const swipe = async () => {
      if (input === 'mouse') {
        await page.mouse.move(200, 330)
        await page.mouse.down()
      } else await touch('touchStart', [200, 330])
      for (let x = 220; x <= 400; x += 20) {
        if (input === 'mouse') await page.mouse.move(x, 330)
        else await touch('touchMove', [x, 330])
        await page.waitForTimeout(10)
      }
      if (input === 'mouse') await page.mouse.up()
      else await touch('touchEnd')
    }
    await swipe()
    await expect.poll(async () => (await state()).x).toBeLessThan(-205)
    await page.waitForTimeout(1300)
    const rest = await state()
    await page.waitForTimeout(100)
    expect(await state()).toEqual(rest)
  })

test.describe('with less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('the graph stops where the hand stops', async ({ page }) => {
    const { state } = await open(page, { panInertia: true })
    await page.mouse.move(200, 330)
    await page.mouse.down()
    await page.mouse.move(400, 330, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect((await state()).x).toBe(-200)
  })
})

/** Each kind of input can be turned off without the others. */
for (const [off, changes] of [
  ['selection', { drags: true, moves: true, zooms: true }],
  ['drag', { selects: true, moves: true, zooms: true }],
  ['pan', { selects: true, drags: true, zooms: true }],
  ['zoom', { selects: true, drags: true, moves: true }]
] as const)
  test(`everything but ${off} works without ${off}`, async ({ page }) => {
    const { state } = await open(page, { [off]: false })
    const { mouse } = page
    const wanted = {
      selects: false,
      drags: false,
      moves: false,
      zooms: false,
      ...changes
    }
    await mouse.click(200, 200)
    expect((await state()).selected.length > 0).toBe(wanted.selects)
    await mouse.move(300, 350)
    await mouse.down()
    await mouse.move(320, 350, { steps: 3 })
    await mouse.up()
    expect((await state()).x !== 0).toBe(wanted.moves)
    const at = wanted.moves ? 220 : 200
    await mouse.move(at, 200)
    await mouse.down()
    await mouse.move(at, 230, { steps: 3 })
    await mouse.up()
    expect((await state()).a!.y !== 0).toBe(wanted.drags)
    await mouse.wheel(0, -100)
    await page.waitForTimeout(150)
    expect((await state()).zoom !== 1).toBe(wanted.zooms)
  })
