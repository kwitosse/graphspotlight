import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

/** A short fingerprint of the drawn pixels. */
function digest(element: Element) {
  let hash = 0
  for (const char of (element as HTMLCanvasElement).toDataURL())
    hash = (hash * 31 + char.charCodeAt(0)) | 0
  return hash
}

// The page has to be able to scroll on, also after the graph was brought into
// view at its very end.
const roomBelow = 'body { padding-bottom: 400px !important }'

test('shows hover feedback, keeps the view and hands the wheel to the page', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=hover-and-wheel--hover-and-wheel&viewMode=story'
  )
  await page.addStyleTag({ content: roomBelow })
  const graph = page.getByRole('group', { name: 'Services' })
  await graph.scrollIntoViewIfNeeded()
  await expect(graph.locator('canvas').first()).toBeVisible()
  const tooltip = page.locator('.graphspotlight-tooltip')
  const image = () => graph.locator('canvas').first().evaluate(digest)

  // The gateway sits at the right end of the circle, at mid height.
  let found = 0
  await expect(async () => {
    const { width, height } = (await graph.boundingBox())!
    for (let x = width - 20; x > width / 2 + 20; x -= 10) {
      await graph.hover({ position: { x, y: height / 2 } })
      if (await graph.evaluate((node) => node.style.cursor === 'pointer')) {
        found = x
        break
      }
    }
    expect(found).toBeGreaterThan(0)
  }).toPass()
  await expect(tooltip).toHaveText(/Gateway\s*Team: Platform/)
  await expect(graph).toHaveCSS('cursor', 'pointer')
  const box = (await graph.boundingBox())!
  const tip = (await tooltip.boundingBox())!
  // Beside the node and at its height, so the node and its name stay visible.
  expect(tip.x).toBeGreaterThan(box.x + found)
  expect(
    Math.abs(tip.y + tip.height / 2 - box.y - box.height / 2)
  ).toBeLessThan(16)
  await page.keyboard.press('Escape')
  await expect(tooltip).toHaveCount(0)

  const { height } = (await graph.boundingBox())!
  await graph.hover({ position: { x: 20, y: height - 20 } })
  await expect(graph).toHaveCSS('cursor', 'auto')
  const scroll = () => page.evaluate(() => window.scrollY)
  // The hover colors fade out first.
  let still = 0
  await expect(async () => {
    const last = still
    still = await image()
    expect(still).toBe(last)
  }).toPass({ intervals: [200] })
  const before = { image: still, scroll: await scroll() }
  await page.mouse.wheel(0, 60)
  await expect.poll(scroll).toBeGreaterThan(before.scroll)
  expect(await image()).toBe(before.image)

  await page.getByLabel('Mouse wheel').selectOption('pan')
  await graph.hover({ position: { x: 20, y: height - 20 } })
  const top = await scroll()
  await page.mouse.wheel(40, 0)
  await expect.poll(image).not.toBe(before.image)
  expect(await scroll()).toBe(top)

  // Each toggle renders a new inline layout and theme. The camera stays.
  const moved = await image()
  await page.getByLabel('Dark background').check()
  await expect.poll(image).not.toBe(moved)
  await page.getByLabel('Dark background').uncheck()
  await expect.poll(image).toBe(moved)
})

test('keeps the neighbors of the selected node highlighted', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=hover-and-wheel--hover-and-wheel&viewMode=story'
  )
  const graph = page.getByRole('group', { name: 'Services' })
  await graph.scrollIntoViewIfNeeded()
  const image = () => graph.locator('canvas').first().evaluate(digest)
  const settled = async () => {
    let last = 0
    await expect(async () => {
      const previous = last
      last = await image()
      expect(last).toBe(previous)
    }).toPass({ intervals: [250] })
    return last
  }
  const neighbors = page.getByLabel('Highlight neighbors')
  await neighbors.selectOption('never')
  await expect(async () => {
    const { width, height } = (await graph.boundingBox())!
    for (let x = width - 20; x > width / 2 + 20; x -= 10) {
      await graph.hover({ position: { x, y: height / 2 } })
      if (await graph.evaluate((node) => node.style.cursor === 'pointer'))
        return
    }
    throw new Error('No service under the pointer.')
  }).toPass()
  await page.mouse.down()
  await page.mouse.up()
  await page.getByRole('heading', { level: 1 }).hover()
  const selected = await settled()

  await neighbors.selectOption('selection')
  await expect.poll(image).not.toBe(selected)
  await neighbors.selectOption('hover')
  await expect.poll(image).toBe(selected)
})

test('reuses hover feedback in a custom adapter', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=hover-and-wheel--hover-adapter&viewMode=story'
  )
  const graph = page.getByRole('region', { name: 'Service graph' })
  const status = page.getByRole('status')
  await expect(status).toHaveText('Point at a service.')
  const find = async () => {
    const { width, height } = (await graph.boundingBox())!
    for (let x = width - 20; x > width / 2; x -= 10) {
      await graph.hover({ position: { x, y: height / 2 } })
      if (await graph.evaluate((node) => node.style.cursor === 'pointer'))
        return
    }
  }
  await expect(async () => {
    await find()
    await expect(status).toHaveText('Website', { timeout: 500 })
  }).toPass()
  await page.mouse.wheel(30, 0)
  await expect(status).toHaveText('Point at a service.')
  await page.getByRole('heading', { level: 1 }).hover()
  await expect(graph).toHaveCSS('cursor', 'auto')
  const list = graph.getByRole('listbox')
  await list.focus()
  await expect(status).toHaveText('Website')
  await list.press('ArrowRight')
  await expect(status).toHaveText('Orders')
  await list.blur()
  await expect(status).toHaveText('Point at a service.')
  const image = () => graph.locator('canvas').first().evaluate(digest)
  // The status changes a frame before the focus ring is gone from the canvas.
  await pictureSettled(graph.locator('canvas').first())
  const before = await image()
  await page.getByLabel('Dark background').check()
  await expect.poll(image).not.toBe(before)
  await page.getByLabel('Dark background').uncheck()
  await expect.poll(image).toBe(before)
  await page.getByRole('button', { name: 'Move right' }).click()
  await expect.poll(image).not.toBe(before)
  const moved = await image()
  await page.getByLabel('Arrange in a grid').check()
  await expect.poll(image).not.toBe(moved)
})

test('lists which layout changes run again', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=hover-and-wheel--when-layouts-run-again&viewMode=story'
  )
  await expect(page.getByRole('cell')).toHaveText(['No', 'Yes', 'Yes', 'No'])
  await expect(page.getByRole('status')).toHaveText(/^9 of 9 layouts/)
})

test.describe('shared scrolling', () => {
  test('hints at Ctrl for the wheel and takes two fingers', async ({
    page,
    browserName
  }) => {
    await page.goto(
      '/storybook/iframe.html?id=hover-and-wheel--hover-and-wheel&viewMode=story'
    )
    await page.addStyleTag({ content: roomBelow })
    await page.getByLabel('Mouse wheel').selectOption('shared')
    const graph = page.getByRole('group', { name: 'Services' })
    await graph.scrollIntoViewIfNeeded()
    await expect(graph).toHaveCSS('touch-action', 'pan-x pan-y')
    const canvas = graph.locator('canvas').first()
    const image = () => canvas.evaluate(digest)
    await graph.hover({ position: { x: 20, y: 340 } })
    await pictureSettled(canvas)
    const before = await image()
    const scroll = () => page.evaluate(() => window.scrollY)
    const top = await scroll()
    await page.mouse.wheel(0, 60)
    await expect.poll(scroll).toBeGreaterThan(top)
    const hint = page.locator('.graphspotlight-scroll-hint')
    await expect(hint).toHaveText(
      'Hold Ctrl or ⌘ and scroll to zoom the services'
    )
    expect(await image()).toBe(before)
    await expect(hint).toHaveCount(0)

    // Only Chromium lets a test send real touches with two fingers.
    if (browserName !== 'chromium') return
    const client = await page.context().newCDPSession(page)
    const box = (await graph.boundingBox())!
    const at = (x: number, id: number) => ({
      x: box.x + x,
      y: box.y + box.height / 2,
      id
    })
    const send = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      touchPoints: ReturnType<typeof at>[]
    ) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
    const middle = box.width / 2
    const from = await scroll()
    await send('touchStart', [at(middle - 40, 1)])
    await send('touchStart', [at(middle - 40, 1), at(middle + 40, 2)])
    for (const step of [20, 40, 60, 80])
      await send('touchMove', [
        at(middle - 40 - step, 1),
        at(middle + 40 + step, 2)
      ])
    await send('touchEnd', [])
    await expect.poll(image).not.toBe(before)
    expect(await scroll()).toBe(from)
  })
})

test('the graph glides on after a quick move', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=hover-and-wheel--hover-and-wheel&viewMode=story'
  )
  const graph = page.getByRole('group', { name: 'Services' })
  await page.getByLabel('Glide on after moving the graph').check()
  await graph.scrollIntoViewIfNeeded()
  const canvas = graph.locator('canvas').first()
  await pictureSettled(canvas)
  const box = (await graph.boundingBox())!
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  for (let x = 40; x <= 200; x += 20) {
    await page.mouse.move(box.x + x, box.y + 20)
    await page.waitForTimeout(8)
  }
  // The hand rests nowhere: the picture goes on moving after the release.
  await page.mouse.up()
  const released = await canvas.evaluate(digest)
  await expect.poll(() => canvas.evaluate(digest)).not.toBe(released)
  await pictureSettled(canvas)
})
