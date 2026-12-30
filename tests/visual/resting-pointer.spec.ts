import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type {} from './card-list-page'
import type {} from './input-page'

let inputScript: string
let cardScript: string
test.beforeAll(async () => {
  ;[inputScript, cardScript] = await Promise.all([
    bundle('input-page.ts'),
    bundle('card-list-page.tsx')
  ])
})

async function openInput(
  page: Page,
  policy: Parameters<typeof window.mountInput>[0] = {}
) {
  await page.setContent('<!doctype html><title>Resting pointer</title>')
  await page.addScriptTag({ content: inputScript })
  await page.evaluate((options) => window.mountInput(options), policy)
  return () => page.evaluate(() => window.inputState())
}
async function openCards(page: Page) {
  await page.setContent('<!doctype html><title>Card with a list</title>')
  await page.addScriptTag({ content: cardScript })
  await expect(page.locator('#list')).toBeVisible()
  return {
    zoom: () => page.evaluate(() => window.cardList.zoom()),
    scroll: () => page.locator('#list').evaluate((list) => list.scrollTop)
  }
}
/** Where nothing more happens. */
const settled = (page: Page) => page.waitForTimeout(400)

// The nodes are at (200, 200) and (400, 200) on the page.
test.describe('the hover follows a graph that moves under a resting mouse', () => {
  test('after new places, a camera move and a layout', async ({ page }) => {
    const state = await openInput(page)
    const hovered = async () => (await state()).hovered
    await page.mouse.move(200, 200)
    expect(await hovered()).toBe('a')

    await page.evaluate(() => window.moveGraph.node('a', { x: -100, y: 120 }))
    await expect.poll(hovered).toBe(null)
    await page.evaluate(() => window.moveGraph.node('a', { x: -100, y: 0 }))
    await expect.poll(hovered).toBe('a')

    await page.evaluate(() => window.moveGraph.camera({ x: 200, y: 0 }))
    await expect.poll(hovered).toBe('b')

    await page.evaluate(() =>
      window.moveGraph.layout([
        { id: 'a', position: { x: 100, y: 0 } },
        { id: 'b', position: { x: -100, y: 0 } }
      ])
    )
    await expect.poll(hovered).toBe('a')

    // A pointer that left the graph hovers nothing.
    await page.mouse.move(620, 460)
    await page.evaluate(() => window.moveGraph.camera({ x: 0, y: 0 }))
    await settled(page)
    expect(await hovered()).toBe(null)
  })

  test('after moving the graph with the wheel', async ({ page }) => {
    const state = await openInput(page, { wheelAction: 'pan' })
    await page.mouse.move(200, 200)
    expect((await state()).hovered).toBe('a')
    await page.mouse.wheel(200, 0)
    await expect.poll(async () => (await state()).hovered).toBe('b')
    await page.mouse.wheel(0, 100)
    await expect.poll(async () => (await state()).hovered).toBe(null)
  })
})

test('a trackpad pinch to twice the size zooms to about twice', async ({
  page
}) => {
  const state = await openInput(page)
  const session = await page.context().newCDPSession(page)
  await session.send('Input.synthesizePinchGesture', {
    x: 300,
    y: 200,
    scaleFactor: 2,
    relativeSpeed: 400,
    gestureSourceType: 'mouse'
  })
  await expect.poll(async () => (await state()).zoom).toBeGreaterThan(1.85)
  expect((await state()).zoom).toBeLessThan(2.15)
})

test('one notch with Ctrl zooms about as far as one without', async ({
  page
}) => {
  const state = await openInput(page)
  await page.mouse.move(300, 200)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -120)
  await expect.poll(async () => (await state()).zoom).toBeCloseTo(1.284, 2)
})

test('the wheel scrolls a list in a card and zooms everywhere else', async ({
  page
}) => {
  const { zoom, scroll } = await openCards(page)
  const { mouse, keyboard } = page
  // Over the list.
  await mouse.move(190, 240)
  await mouse.wheel(0, 100)
  await expect.poll(scroll).toBe(100)
  expect(await zoom()).toBe(1)

  // The movement that reaches the end does not zoom, the next one does.
  await mouse.wheel(0, 2000)
  await mouse.wheel(0, 100)
  await settled(page)
  expect(await zoom()).toBe(1)
  await page.waitForTimeout(1000)
  await mouse.wheel(0, 100)
  await expect.poll(zoom).toBeLessThan(1)

  // Ctrl always zooms.
  const before = await zoom()
  await keyboard.down('Control')
  await mouse.wheel(0, -100)
  await expect.poll(zoom).toBeGreaterThan(before)
  await keyboard.up('Control')

  // A card without a list.
  await mouse.move(450, 240)
  await settled(page)
  const plain = await zoom()
  await mouse.wheel(0, -20)
  await expect.poll(zoom).toBeGreaterThan(plain)
})

test('zooming goes on when the pointer gets over a list', async ({ page }) => {
  const { zoom, scroll } = await openCards(page)
  // From the background onto the card, without a break.
  for (const x of [90, 100, 150, 170, 190]) {
    await page.mouse.move(x, 240)
    await page.mouse.wheel(0, 40)
    await page.waitForTimeout(60)
  }
  await expect.poll(zoom).toBeCloseTo(Math.exp(-0.4), 2)
  expect(await scroll()).toBe(0)
})

for (const kind of ['engine', 'React'] as const)
  test(`the right button opens no menu while a node is dragged (${kind})`, async ({
    page
  }) => {
    if (kind === 'engine') await openInput(page)
    else await openCards(page)
    const [x, y] = kind === 'engine' ? [200, 200] : [450, 240]
    await page.evaluate(() => {
      const events: MouseEvent[] = []
      window.addEventListener('contextmenu', (event) => events.push(event), {
        capture: true
      })
      Object.assign(window, {
        openedMenus: () => events.map((event) => !event.defaultPrevented)
      })
    })
    const opened = () =>
      page.evaluate(() =>
        (window as unknown as { openedMenus(): boolean[] }).openedMenus()
      )
    const { mouse } = page
    await mouse.move(x, y)
    await mouse.down()
    await mouse.move(x + 20, y, { steps: 3 })
    await mouse.down({ button: 'right' })
    await mouse.up({ button: 'right' })
    await mouse.move(x + 40, y, { steps: 3 })
    await mouse.up()
    expect(await opened()).toEqual([false])
    if (kind === 'React') {
      expect(await page.evaluate(() => window.cardList.menus())).toBe(0)
      // The next right click opens the menu of the app again.
      await mouse.click(x + 40, y, { button: 'right' })
      expect(await page.evaluate(() => window.cardList.menus())).toBe(1)
    }
  })
