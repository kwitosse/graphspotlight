import { expect, test, type Page } from '@playwright/test'

// The clicks below are fractions of the graph area at this size.
test.use({ viewport: { width: 1280, height: 900 } })
async function open(page: Page, id: string) {
  await page.goto(`/storybook/iframe.html?id=${id}&viewMode=story`)
  const surface = page.locator('.surface')
  await expect(surface.locator('canvas').first()).toBeVisible()
  await page.waitForTimeout(800)
  return surface
}

async function point(page: Page, x: number, y: number) {
  const box = (await page.locator('.surface').boundingBox())!
  return [box.x + x * box.width, box.y + y * box.height] as const
}

test('busiest airports: a click flies into a circle and out again', async ({
  page
}) => {
  const surface = await open(page, 'busiest-airports--show-packed-circles')
  const status = page.getByRole('status').first()
  const start = await status.innerText()
  const whole = await surface.screenshot()
  await page.mouse.click(...(await point(page, 0.4, 0.4)))
  await expect(status).not.toHaveText(start)
  await page.waitForTimeout(900)
  expect(await surface.screenshot()).not.toEqual(whole)
  await page.mouse.click(...(await point(page, 0.01, 0.02)))
  await expect(status).toHaveText(start)
})

test('moons on demand: opening Jupiter loads its moons', async ({ page }) => {
  await open(page, 'moons-on-demand--load-when-opened')
  await page.mouse.click(...(await point(page, 0.382, 0.735)))
  await expect(page.getByRole('status').first()).toContainText('Ganymede')
})

test('camp cabins: dragging Tom to Birch brings him to Lea', async ({
  page
}) => {
  await open(page, 'camp-cabins--drag-to-group')
  const status = page.getByRole('status').first()
  await expect(status).toContainText('Lea and Tom')
  const [x, y] = await point(page, 0.407, 0.265)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 100, y + 90, { steps: 8 })
  await page.mouse.move(x - 250, y + 90, { steps: 8 })
  await page.mouse.up()
  await expect(status).toHaveText('Friends still apart: Aisha and Omar.')
})

test('group outlines: Box redraws the outlines', async ({ page }) => {
  const surface = await open(page, 'group-outlines--draw-outlines')
  const soft = await surface.screenshot()
  await page.getByLabel('Box', { exact: true }).check()
  await page.waitForTimeout(500)
  expect(await surface.screenshot()).not.toEqual(soft)
})

test('film crew: every arrangement keeps departments together', async ({
  page
}) => {
  const surface = await open(page, 'film-crew--color-and-sum-up')
  let last = await surface.screenshot()
  for (const name of ['Circle', 'Web']) {
    await page.getByRole('radio', { name }).check()
    await page.waitForTimeout(800)
    const next = await surface.screenshot()
    expect(next).not.toEqual(last)
    last = next
  }
})

test('pizza night: the kitchen turns, moves by its box and goes back', async ({
  page
}) => {
  const surface = await open(page, 'pizza-night--turn-and-move')
  const status = page.locator('p.status')
  // The button of a group sits on the corner of its box.
  const corner = async () =>
    (await page
      .getByRole('button', { name: 'Kitchen', exact: true })
      .boundingBox())!
  const before = await corner()
  const others = await page
    .getByRole('button', { name: 'Street', exact: true })
    .boundingBox()
  const [x, y] = [before.x + 60, before.y + 26]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 10, { steps: 6 })
  await page.mouse.move(x + 90, y + 20, { steps: 6 })
  await page.mouse.up()
  await expect(status).toHaveText('Moved Kitchen.')
  const after = await corner()
  expect(after.x - before.x).toBeCloseTo(90, 0)
  expect(after.y - before.y).toBeCloseTo(20, 0)
  expect(
    await page
      .getByRole('button', { name: 'Street', exact: true })
      .boundingBox()
  ).toEqual(others)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(status).toHaveText('Moved back in one step.')
  await expect.poll(async () => (await corner()).x).toBeCloseTo(before.x, 0)

  const down = await surface.screenshot()
  await page.getByRole('radio', { name: 'Left to right' }).check()
  await page.waitForTimeout(800)
  expect(await surface.screenshot()).not.toEqual(down)
})

test('school trip: closing a group moves its arrows to the closed node', async ({
  page
}) => {
  const surface = await open(page, 'school-trip--connect-to-a-group')
  const status = page.locator('p.status')
  await expect(status).toHaveText('Both groups are open.')
  const before = await surface.screenshot()
  await page.getByRole('button', { name: 'Class 4b', exact: true }).click()
  await expect(status).toHaveText('Closed: Class 4b.')
  await page.waitForTimeout(800)
  expect(await surface.screenshot()).not.toEqual(before)
})

test('summary edges: a click lists the trains behind the edge', async ({
  page
}) => {
  await open(page, 'summary-edges--list-links-behind-edge')
  await page.mouse.click(...(await point(page, 0.651, 0.374)))
  await expect(page.locator('aside h2')).toHaveText('Germany and Austria')
  await expect(page.locator('aside')).toContainText('6 direct trains')
})

test('step inside a group: double-click opens Payments', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=explore-demos--vanilla-group-scope&viewMode=story'
  )
  const frame = page.frameLocator('iframe.catalog-frame')
  await expect(frame.locator('#graph canvas').first()).toBeVisible()
  await expect(frame.getByRole('button', { name: 'Back' })).toBeHidden()
  await page.waitForTimeout(500)
  const box = (await frame.locator('#graph').boundingBox())!
  await page.mouse.dblclick(box.x + box.width * 0.483, box.y + box.height * 0.6)
  await expect(frame.locator('[aria-current="location"]')).toHaveText(
    'Payments'
  )
  await frame.getByRole('button', { name: 'Overview' }).click()
  await expect(frame.locator('[aria-current="location"]')).toHaveText(
    'Overview'
  )
})
