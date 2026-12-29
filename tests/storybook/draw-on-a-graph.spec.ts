import { expect, test, type Page } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test.use({
  viewport: { width: 1280, height: 900 },
  contextOptions: { reducedMotion: 'reduce' }
})

async function open(page: Page) {
  await page.goto(
    '/storybook/iframe.html?id=zoo-walk--draw-and-measure&viewMode=story'
  )
  const canvas = page.locator('.surface canvas').first()
  await expect(canvas).toBeVisible()
  // The tools are ready once the pointer turns into a cross.
  await expect(page.locator('.surface')).toHaveCSS('cursor', 'crosshair')
  const box = (await canvas.boundingBox())!
  return {
    undo: page.getByRole('button', { name: 'Undo' }),
    redo: page.getByRole('button', { name: 'Redo' }),
    choose: (name: string) => page.getByRole('radio', { name }).check(),
    /** A point given in percent of the graph. */
    at: (x: number, y: number) =>
      [box.x + (box.width * x) / 100, box.y + (box.height * y) / 100] as const,
    settled: () => pictureSettled(canvas),
    picture: () =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  }
}

test('draws with the mouse, and undo takes the line back', async ({ page }) => {
  const { at, picture, settled, undo, redo } = await open(page)
  const before = await settled()
  await page.mouse.move(...at(10, 80))
  await page.mouse.down()
  await page.mouse.move(...at(50, 90), { steps: 8 })
  await page.mouse.up()
  await expect(undo).toBeEnabled()
  await expect.poll(picture).not.toBe(before)
  await page.keyboard.press('Control+z')
  await expect(redo).toBeEnabled()
  await expect.poll(picture).toBe(before)
})

test('draws an area corner by corner', async ({ page }) => {
  const { at, choose, undo } = await open(page)
  await choose('Area')
  for (const [x, y] of [
    [5, 5],
    [20, 5],
    [20, 20]
  ])
    await page.mouse.click(...at(x!, y!))
  await expect(undo).toBeDisabled()
  await page.mouse.click(...at(5, 5))
  await expect(undo).toBeEnabled()
})

test('moves, reshapes and deletes a drawing', async ({ page }) => {
  const { at, choose, picture, settled, undo } = await open(page)
  const remove = page.getByRole('button', { name: 'Delete' })
  const drag = async (
    from: readonly [number, number],
    to: readonly [number, number]
  ) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move(...to, { steps: 4 })
    await page.mouse.up()
  }
  const empty = await settled()
  await choose('Ellipse')
  await drag(at(5, 5), at(25, 25))
  const drawn = await settled()
  await choose('Change')
  await expect(remove).toBeDisabled()
  // At the left end of the ellipse, then at its lower right corner.
  await drag(at(5, 15), at(10, 20))
  await expect(remove).toBeEnabled()
  await expect(page.locator('.surface svg rect')).toHaveCount(4)
  await expect.poll(picture).not.toBe(drawn)
  const moved = await settled()
  await drag(at(30, 30), at(35, 35))
  await expect.poll(picture).not.toBe(moved)
  await page.keyboard.press('Delete')
  await expect.poll(picture).toBe(empty)
  await expect(remove).toBeDisabled()
  for (let step = 0; step < 3; step += 1) await undo.click()
  await expect.poll(picture).toBe(drawn)
})

test('the graph moves again after drawing', async ({ page }) => {
  const { at, choose, picture, undo } = await open(page)
  await choose('Move the graph')
  const before = await picture()
  await page.mouse.move(...at(5, 5))
  await page.mouse.down()
  await page.mouse.move(...at(15, 15), { steps: 4 })
  await page.mouse.up()
  await expect.poll(picture).not.toBe(before)
  await expect(undo).toBeDisabled()
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })
  test('draws, and the page stays in place', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Needs the DevTools protocol.')
    const { at, undo } = await open(page)
    const touch = await page.context().newCDPSession(page)
    const send = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      points: readonly (readonly [number, number])[]
    ) =>
      touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y]) => ({ x, y }))
      })
    await send('touchStart', [at(10, 85)])
    for (let step = 1; step <= 8; step += 1)
      await send('touchMove', [at(10 + step, 85 - step * 8)])
    await send('touchEnd', [])
    await expect(undo).toBeEnabled()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })
})
