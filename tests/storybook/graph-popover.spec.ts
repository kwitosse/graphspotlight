import { expect, test, type Locator, type Page } from '@playwright/test'

async function open(page: Page, story: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}

const option = (graph: Locator, name: string) =>
  graph.getByRole('option', { name, exact: true })

async function expectInside(inner: Locator, outer: Locator) {
  const [a, b] = [(await inner.boundingBox())!, (await outer.boundingBox())!]
  expect(a.x).toBeGreaterThanOrEqual(b.x)
  expect(a.y).toBeGreaterThanOrEqual(b.y)
  expect(a.x + a.width).toBeLessThanOrEqual(b.x + b.width)
  expect(a.y + a.height).toBeLessThanOrEqual(b.y + b.height)
}

test('shows app content at the selected item and follows the camera', async ({
  page
}) => {
  const errors = await open(page, 'popover')
  const graph = page.getByRole('group', {
    name: 'Machines of a coffee roastery'
  })
  const canvas = graph.locator('canvas').first()
  await expect(canvas).toBeVisible()
  await option(graph, 'Roaster').dispatchEvent('click')
  const popover = graph.getByRole('region', { name: 'Roaster', exact: true })
  await expect(popover).toContainText('Hall 2, 7900 hours in use')
  await expectInside(popover, graph)

  // The buttons in it work and the keyboard reaches them.
  await popover.getByRole('button', { name: 'Mark as checked' }).press('Enter')
  await expect(page.getByLabel('Checked machines')).toHaveText(
    '1 of 7 machines checked'
  )
  await expect(popover).toBeVisible()

  // It moves with the graph and stays inside.
  const before = (await popover.boundingBox())!
  const area = (await canvas.boundingBox())!
  const corner = { x: area.x + 12, y: area.y + 12 }
  await page.mouse.move(corner.x, corner.y)
  await page.mouse.down()
  await page.mouse.move(corner.x + 60, corner.y + 30, { steps: 6 })
  await page.mouse.up()
  await expect(async () => {
    const after = (await popover.boundingBox())!
    expect(Math.abs(after.x - before.x - 60)).toBeLessThan(3)
  }).toPass()
  await expectInside(popover, graph)

  // An edge has one too.
  await option(graph, 'Roaster → Cooling tray').dispatchEvent('click')
  const belt = graph.getByRole('region', { name: 'Roaster → Cooling tray' })
  await expect(belt).toContainText('Conveyor belt, 4 metres')
  await expect(popover).toHaveCount(0)
  await belt.getByRole('button', { name: 'Close' }).click()
  await expect(belt).toHaveCount(0)
  await expect(graph.getByRole('option', { selected: true })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('leads through a tour on the side that the app prefers', async ({
  page
}) => {
  const errors = await open(page, 'popover')
  const graph = page.getByRole('group', { name: 'A tour of the roastery' })
  const status = page.getByLabel('Tour', { exact: true })
  await expect(status).toHaveText('The tour shows Roaster.')
  const popover = page.locator('.tour').getByRole('region')
  for (const side of ['bottom', 'left', 'top', 'right']) {
    await page.getByLabel('Side').selectOption(side)
    await expect(popover).toBeVisible()
    await expectInside(popover, graph)
  }
  const next = popover.getByRole('button', { name: 'Next stop' })
  await next.click()
  await expect(status).toHaveText('The tour shows a belt.')
  await next.click()
  await expect(status).toHaveText('The tour shows Packing line.')
  await popover.getByRole('button', { name: 'End the tour' }).focus()
  await page.keyboard.press('Escape')
  await expect(popover).toHaveCount(0)
  await expect(status).toHaveText('The tour shows nothing.')
  await page.getByRole('button', { name: 'Start the tour' }).click()
  await expect(status).toHaveText('The tour shows Roaster.')
  expect(errors).toEqual([])
})

test('fits on a narrow screen and opens with a tap', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    hasTouch: true
  })
  const page = await context.newPage()
  await open(page, 'popover')
  const graph = page.getByRole('group', {
    name: 'Machines of a coffee roastery'
  })
  await option(graph, 'Warehouse').dispatchEvent('click')
  const popover = graph.getByRole('region', { name: 'Warehouse', exact: true })
  await expect(popover).toBeVisible()
  await expectInside(popover, graph)
  await popover.getByRole('button', { name: 'Mark as checked' }).tap()
  await expect(page.getByLabel('Checked machines')).toHaveText(/^1 of 7/)
  await popover.getByRole('button', { name: 'Close' }).tap()
  await expect(popover).toHaveCount(0)
  await context.close()
})

test('says that a large graph is on its way until it is there', async ({
  page
}) => {
  const errors = await open(page, 'loading')
  const graph = page.getByRole('group', { name: 'Members of a network' })
  const text = 'Das Netz wird angeordnet'
  await page.getByLabel('German text').check()
  await page.getByRole('button', { name: 'Load another network' }).click()
  await expect(
    graph.getByRole('status').filter({ hasText: text })
  ).toBeVisible()
  await expect(graph.getByText(text)).toBeHidden({ timeout: 60_000 })
  await expect(graph.getByRole('option').first()).toBeAttached()
  await expect(page.locator('.indicator strong')).toBeHidden()
  expect(errors).toEqual([])
})

test('works without React and places an own element', async ({ page }) => {
  const errors = await open(page, 'popover-without-react')
  const graph = page.getByRole('group', { name: 'Weather stations' })
  await expect(graph.getByText('❄')).toBeVisible()
  await expectInside(graph.getByText('❄'), graph)
  await page.getByRole('button', { name: 'Show the summit' }).click()
  const popover = graph.getByRole('region', { name: 'Summit' })
  await expect(popover).toContainText('-2')
  await expectInside(popover, graph)
  await page.getByRole('button', { name: 'Translate' }).click()
  await popover.getByRole('button', { name: 'Schließen' }).click()
  await expect(page.getByLabel('Popover state')).toHaveText('Closed')
  await expect(popover).toHaveCount(0)
  expect(errors).toEqual([])
})
