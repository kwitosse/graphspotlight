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
const center = async (element: Locator) => {
  const { x, y, width, height } = (await element.boundingBox())!
  return { x: x + width / 2, y: y + height / 2, width }
}

test('puts a field on a line, and it follows the camera', async ({ page }) => {
  const errors = await open(page, 'edge-content')
  const graph = page.getByRole('group', { name: 'How a bicycle gets repaired' })
  const rule = graph.getByRole('combobox', { name: 'Rule from look to ask' })
  await expect(rule).toHaveValue('over 50 €')
  await rule.selectOption('over 100 €')
  await expect(rule).toHaveValue('over 100 €')

  const area = (await graph.locator('canvas').first().boundingBox())!
  const before = await center(rule)
  await page.mouse.move(area.x + 12, area.y + 12)
  await page.mouse.down()
  await page.mouse.move(area.x + 52, area.y + 42, { steps: 5 })
  await page.mouse.up()
  await expect(async () => {
    const after = await center(rule)
    expect(Math.abs(after.x - before.x - 40)).toBeLessThan(2)
    expect(Math.abs(after.y - before.y - 30)).toBeLessThan(2)
  }).toPass()
  // Ordinary content grows with the graph.
  await graph.getByRole('button', { name: 'Zoom in' }).click()
  await expect
    .poll(async () => (await center(rule)).width / before.width)
    .toBeGreaterThan(1.1)
  expect(errors).toEqual([])
})

test('shows a button on the selected line', async ({ page }) => {
  const errors = await open(page, 'edge-content')
  const graph = page.getByRole('group', { name: 'How a bicycle gets repaired' })
  const add = graph.getByRole('button', { name: /^Add a step between/ })
  await expect(graph.getByRole('combobox')).toHaveCount(2)
  await expect(add).toHaveCount(0)

  // The keyboard selects a line, and Tab reaches its button.
  await graph
    .getByRole('option', { name: /Repair it.*Test ride/ })
    .dispatchEvent('click')
  await expect(add).toHaveAccessibleName('Add a step between repair and ride')
  const { x, y } = await center(add)
  await page.mouse.move(x, y)
  await expect(add).toBeVisible()
  await add.press('Enter')
  await expect(page.getByLabel('Steps')).toHaveText('7 steps')
  await expect(
    graph.getByRole('option', { name: 'New step', exact: true })
  ).toBeAttached()
  expect(errors).toEqual([])
})

test('draws own edges, and they follow a node', async ({ page }) => {
  const errors = await open(page, 'edge-line')
  const graph = page.getByRole('group', { name: 'Connections between towns' })
  const railways = graph.locator('path[stroke="#334155"]')
  await expect(railways).toHaveCount(3)
  await expect(graph.locator('path[stroke="#0284c7"]')).toHaveCount(2)
  await graph.getByRole('button', { name: 'Take Altsee to Birkow' }).click()
  await expect(page.getByLabel('Trip')).toHaveText(
    'Altsee to Birkow: 42 minutes'
  )

  // The pointer finds an own line below the canvas.
  await graph
    .getByRole('option', { name: /^Birkow.*Dorna/ })
    .dispatchEvent('click')
  await expect(graph.locator('path[stroke="#b91c1c"]')).toHaveCount(1)

  const course = () => railways.first().getAttribute('d')
  const before = await course()
  const area = (await graph.locator('canvas').first().boundingBox())!
  const start = (await railways.first().boundingBox())!
  // Altsee is at the lower left end of the first railway.
  const town = { x: start.x - 8, y: start.y + start.height + 2 }
  expect(town.x).toBeGreaterThan(area.x)
  await page.mouse.move(town.x, town.y)
  await page.mouse.down()
  await page.mouse.move(town.x + 40, town.y + 40, { steps: 5 })
  await page.mouse.up()
  await expect.poll(course).not.toBe(before)
  expect(errors).toEqual([])
})

test('works without React next to nodes that WebGL draws', async ({ page }) => {
  const errors = await open(page, 'edge-content-without-react')
  const graph = page.getByRole('group', { name: 'Water pipes' })
  const pipes = graph.getByRole('button', { name: /^(Close|Open) / })
  await expect(pipes).toHaveCount(5)
  await graph
    .getByRole('button', { name: 'Close Pumping station to Harbor' })
    .click()
  await expect(page.getByRole('status', { name: 'Pipes' })).toHaveText(
    '4 pipes are open'
  )
  await expect(
    graph.getByRole('button', { name: 'Open Pumping station to Harbor' })
  ).toHaveText('closed')
  await page.getByRole('button', { name: 'Only the large pipes' }).click()
  await expect(pipes).toHaveCount(3)
  expect(errors).toEqual([])
})

test('keeps the keyboard in the graph while content changes', async ({
  page
}) => {
  await open(page, 'edge-content-without-react')
  const button = page.getByRole('button', { name: /Pumping station to Harbor/ })
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(button).toHaveText('closed')
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button).toHaveText('260 l')

  await open(page, 'edge-content')
  const graph = page.getByRole('group', { name: 'How a bicycle gets repaired' })
  await expect(graph.getByRole('combobox')).toHaveCount(2)
  const line = page.getByRole('button', { name: /^Add a step between/ })
  const area = (await graph.locator('canvas').first().boundingBox())!
  // Walk over the picture until a line without a rule shows its button.
  for (let x = 20; x < area.width && (await line.count()) === 0; x += 12)
    for (const y of [0.35, 0.5, 0.65])
      if ((await line.count()) === 0)
        await page.mouse.move(area.x + x, area.y + area.height * y)
  await line.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Steps')).toHaveText('7 steps')
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName))
    .not.toBe('BODY')
})

test('shows data models, classes and own shapes', async ({ page }) => {
  const errors = await open(page, 'arrowheads')
  const select = page.getByLabel('Diagram')
  for (const name of ['Data model', 'Classes', 'Own shapes']) {
    await select.selectOption(name)
    const graph = page.getByRole('group', { name })
    await expect(graph.locator('canvas').first()).toBeVisible()
  }
  expect(errors).toEqual([])
})
