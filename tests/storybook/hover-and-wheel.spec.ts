import { expect, test } from '@playwright/test'

/** A short fingerprint of the drawn pixels. */
function digest(element: Element) {
  let hash = 0
  for (const char of (element as HTMLCanvasElement).toDataURL())
    hash = (hash * 31 + char.charCodeAt(0)) | 0
  return hash
}

test('shows hover feedback, keeps the view and hands the wheel to the page', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=hover-and-wheel--hover-and-wheel&viewMode=story'
  )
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
  let before = 0
  await expect(async () => {
    before = await image()
    await page.waitForTimeout(100)
    expect(await image()).toBe(before)
  }).toPass()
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
