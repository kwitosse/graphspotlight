import { expect, test, type Page } from '@playwright/test'

test.use({
  viewport: { width: 1280, height: 900 },
  contextOptions: { reducedMotion: 'reduce' }
})

async function open(page: Page) {
  await page.goto(
    '/storybook/iframe.html?id=lane-editing--plan-a-cafe&viewMode=story'
  )
  const header = (name: string) =>
    page.getByRole('application').getByRole('button', {
      name: new RegExp(`^${name}, (row|column)`)
    })
  await expect(header('Guests')).toBeVisible()
  const place = async (name: string) => (await header(name).boundingBox())!
  const drag = async (
    from: readonly [number, number],
    to: readonly [number, number]
  ) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move(...to, { steps: 6 })
    await page.mouse.up()
  }
  return {
    header,
    place,
    drag,
    status: page.locator('p.status'),
    undo: page.getByRole('button', { name: 'Undo' })
  }
}

test('moves a row by its title, and undo brings it back', async ({ page }) => {
  const { header, place, drag, undo } = await open(page)
  const from = await place('Guests')
  const to = await place('Building')
  await drag([from.x + 20, from.y + 20], [from.x + 20, to.y + 5])
  await expect(header('Guests')).toHaveAccessibleName('Guests, row 1 of 3')
  await undo.click()
  await expect(header('Guests')).toHaveAccessibleName('Guests, row 3 of 3')
  await expect(undo).toBeDisabled()
})

test('resizes a column at its border', async ({ page }) => {
  const { place, drag, undo } = await open(page)
  const before = await place('April')
  const other = await place('March')
  const edge = before.x + before.width
  await drag([edge, before.y + 10], [edge + 80, before.y + 10])
  await expect(undo).toBeEnabled()
  // The plan is fitted again, so only the proportion is certain.
  const ratio = before.width / other.width
  await expect
    .poll(
      async () => (await place('April')).width / (await place('March')).width
    )
    .toBeGreaterThan(ratio * 1.15)
})

test('gives a dropped node its new lane as one step', async ({ page }) => {
  const { place, drag, status, undo } = await open(page)
  const april = await place('April')
  const may = await place('May')
  const building = await place('Building')
  const kitchen = await place('Kitchen')
  await drag(
    [april.x + 72, building.y + building.height / 2],
    [may.x + 80, kitchen.y + kitchen.height / 2]
  )
  await expect(status).toHaveText('Paint walls: kitchen, may')
  await page.keyboard.press('Control+z')
  await expect(status).toHaveText('Paint walls: build, april')
  await expect(undo).toBeDisabled()
})

test('works with the keyboard alone', async ({ page }) => {
  const { header } = await open(page)
  await header('Kitchen').focus()
  await page.keyboard.press('ArrowUp')
  await expect(header('Kitchen')).toHaveAccessibleName('Kitchen, row 1 of 3')
  await expect(header('Kitchen')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Bakery')
  await page.keyboard.press('Enter')
  await expect(header('Bakery')).toBeFocused()
  await page.keyboard.press('+')
  await expect(page.getByRole('textbox')).toHaveValue('New row')
  await page.keyboard.press('Escape')
  await expect(header('New row')).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(header('New row')).toHaveCount(0)
  await expect(header('Bakery')).toBeFocused()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 340, height: 700 }, hasTouch: true })
  test('shows the whole field for a title at the right end', async ({
    page
  }) => {
    const { header } = await open(page)
    await header('May').focus()
    await page.keyboard.press('Enter')
    const field = page.getByRole('textbox', { name: 'Change title' })
    await expect(field).toBeFocused()
    const inner = (await field.boundingBox())!
    const outer = (await page
      .getByRole('group', { name: /^Plan for a new/ })
      .boundingBox())!
    expect(inner.width).toBeGreaterThanOrEqual(120)
    expect(inner.x + inner.width).toBeLessThanOrEqual(
      outer.x + outer.width + 0.5
    )
  })
})
