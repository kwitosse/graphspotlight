import { expect, test, type Page } from '@playwright/test'

test.use({
  viewport: { width: 1280, height: 900 },
  contextOptions: { reducedMotion: 'reduce' }
})

async function open(page: Page, id: string) {
  await page.goto('/storybook/iframe.html?id=' + id + '&viewMode=story')
  const canvas = page.locator('.surface canvas').first()
  await expect(canvas).toBeVisible()
  const picture = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  /** A point given in percent of the graph surface. */
  const point = async (x: number, y: number) => {
    const box = (await canvas.boundingBox())!
    return {
      x: box.x + (box.width * x) / 100,
      y: box.y + (box.height * y) / 100
    }
  }
  // The first frame after the fit is the state the reader sees.
  let last = ''
  await expect
    .poll(async () => {
      const previous = last
      last = await picture()
      return last === previous
    })
    .toBe(true)
  return {
    picture,
    point,
    status: page.locator('.example-stage p[role=status]'),
    choose: (name: string) => page.getByRole('radio', { name }).check(),
    drag: async (from: [number, number], to: [number, number]) => {
      const start = await point(...from)
      const end = await point(...to)
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(end.x, end.y, { steps: 8 })
      await page.mouse.up()
    }
  }
}

// Stories where one control changes the picture.
for (const [id, name] of [
  ['node-charts--compare-stations', 'Bars'],
  ['edge-text-direction--follow-trails', 'Level'],
  ['edge-styles--read-relations', 'Feud'],
  ['shared-lines--draw-org-chart', 'Direct']
])
  test(id + ' shows ' + name, async ({ page }) => {
    const { picture, choose } = await open(page, id)
    const before = await picture()
    await choose(name)
    await expect.poll(picture).not.toBe(before)
  })

for (const id of [
  'line-jumps--untangle-cables',
  'shape-kinds--read-recipe',
  'edge-bundles--calm-map'
])
  test(id + ' can be switched off', async ({ page }) => {
    const { picture } = await open(page, id)
    const before = await picture()
    await page.getByRole('checkbox').uncheck()
    await expect.poll(picture).not.toBe(before)
  })

test('in the evening the battery and the grid feed the house', async ({
  page
}) => {
  const { status, choose } = await open(page, 'animated-flow--show-movement')
  await expect(status).toContainText('The roof makes 6.7 kW')
  await choose('Evening')
  await expect(status).toContainText('the grid delivers 3.8 kW')
})

test('land area changes the size of the countries', async ({ page }) => {
  const { status, picture, choose } = await open(
    page,
    'data-styles--compare-countries'
  )
  const before = await picture()
  await choose('Land area')
  await expect(status).toContainText('France is the largest')
  await expect.poll(picture).not.toBe(before)
})

test('pointing at a stream follows its money', async ({ page }) => {
  const { status, point } = await open(page, 'sankey-diagram--follow-the-money')
  const before = await status.textContent()
  const food = await point(57.5, 64)
  await page.mouse.move(food.x, food.y, { steps: 4 })
  await expect(status).toContainText('Food')
  expect(await status.textContent()).not.toBe(before)
})

test('a stream back can be pointed at', async ({ page }) => {
  const { status, picture, point } = await open(
    page,
    'sankey-loop--where-bottles-go'
  )
  const before = await picture()
  const lane = await point(50, 62)
  await page.mouse.move(lane.x, lane.y, { steps: 4 })
  await expect(status).toContainText(/to Factory: \d+ of 100 bottles/)
  await expect.poll(picture).not.toBe(before)
})

test('a chord diagram names a city and a move', async ({ page }) => {
  const { status, point } = await open(page, 'chord-diagram--who-moves-where')
  const middle = await point(50, 50)
  await page.mouse.move(middle.x, middle.y, { steps: 4 })
  await expect(status).toContainText(/ to .*: \d+ people/)
  const berlin = await point(66.2, 50)
  await page.mouse.move(berlin.x, berlin.y, { steps: 4 })
  await expect(status).toContainText('Berlin: 1630 leave, 1640 arrive')
})

test('a badge names the open problem', async ({ page }) => {
  const { status } = await open(page, 'status-badges--open-problems')
  await page.getByRole('button', { name: /^Shipping, / }).click()
  await expect(status).toContainText('Shipping:')
})

test('the doorbell pulses when it is clicked', async ({ page }) => {
  const { status, point } = await open(page, 'node-pulse--show-activity')
  await page.getByRole('checkbox').uncheck()
  const bell = await point(25.5, 53.5)
  await page.mouse.click(bell.x, bell.y)
  await expect(status).toContainText(/bell/i)
})

test('a dragged portrait takes its lines along', async ({ page }) => {
  const { picture, drag } = await open(page, 'photo-nodes--meet-the-team')
  const before = await picture()
  await drag([49, 49], [60, 60])
  await expect.poll(picture).not.toBe(before)
})

test('a note follows its node', async ({ page }) => {
  const { drag } = await open(page, 'node-notes--pin-notes')
  const note = page.getByText('No alibi. Ask about the pills!', { exact: true })
  const before = (await note.boundingBox())!
  await drag([76.6, 39.4], [76.6, 60])
  await expect
    .poll(async () => (await note.boundingBox())!.y)
    .toBeGreaterThan(before.y + 40)
})

test('zooming in adds facts to the labels', async ({ page }) => {
  const { status } = await open(page, 'detail-by-zoom--zoom-into-map')
  const before = (await status.textContent())!
  await page.getByRole('slider').fill('2')
  await expect(status).not.toHaveText(before)
})

test('finishing a task starts the next one', async ({ page }) => {
  const { status } = await open(page, 'html-cards--plan-move')
  const paint = page.getByRole('checkbox', { name: 'Paint the walls is done' })
  await expect(paint).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Sign the lease is done' }).click()
  await expect(paint).toBeEnabled()
  await expect(status).toHaveText('3 of 6 tasks done')
})

test('pipes find a new way around the pond', async ({ page }) => {
  const { picture, drag } = await open(page, 'pipe-routing--keep-clear')
  const before = await picture()
  await drag([47.7, 47], [38, 47])
  await expect.poll(picture).not.toBe(before)
})

test('edges with lines of their own look different', async ({ page }) => {
  const { picture } = await open(page, 'pipe-routing--tell-lines-apart')
  const pictures = page.locator('.surface canvas')
  await expect(
    page.getByRole('heading', { name: 'A line for each edge' })
  ).toBeVisible()
  expect(
    await pictures
      .last()
      .evaluate((element: HTMLCanvasElement) => element.toDataURL())
  ).not.toBe(await picture())
})

// Clicking a sample names its function.
for (const [id, name, x, y] of [
  ['node-styles--pick-node-style', 'createProgressRingVisual', 42.6, 36],
  ['line-styles--pick-line-style', 'createCometEdgeVisual', 30, 25]
] as const)
  test(id + ' names ' + name, async ({ page }) => {
    const { status, point } = await open(page, id)
    const spot = await point(x, y)
    await page.mouse.click(spot.x, spot.y)
    await expect(status).toContainText(name)
  })

test('key figures stand still with reduced motion', async ({ page }) => {
  const { picture } = await open(page, 'metric-cards--follow-shoppers')
  const before = await picture()
  await page.waitForTimeout(300)
  expect(await picture()).toBe(before)
})

test('a dragged table takes its lines along', async ({ page }) => {
  const { picture, drag } = await open(page, 'table-cards--read-library')
  const before = await picture()
  await drag([50, 50], [50, 70])
  await expect.poll(picture).not.toBe(before)
})

test('a saved view brings its notes back', async ({ page }) => {
  const { picture, status } = await open(page, 'power-cut--mark-up-and-save')
  const press = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  const marked = await picture()
  await press('Save view')
  await press('Remove notes')
  await expect.poll(picture).not.toBe(marked)
  await press('Open saved view')
  await expect(status).toHaveText('Everything is back.')
  await expect.poll(picture).toBe(marked)
})

test('a disabled island takes no click and no arrow key', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=ferry-routes--mark-and-turn-off&viewMode=story'
  )
  const surface = page.locator('.surface').first()
  const list = surface.getByRole('listbox')
  const names = () => list.getByRole('option').allTextContents()
  // Two islands and their three ferries are off.
  await expect.poll(async () => (await names()).length).toBe(7)
  expect(await names()).not.toContain('Borkum')
  // The islands lie as in the data, and the whole graph is in view.
  const toggle = page.getByRole('checkbox')
  const choice = page.getByRole('status')
  await toggle.uncheck()
  await expect.poll(async () => (await names()).length).toBe(12)
  const { x, y, width, height } = (await surface.boundingBox())!
  // Looks for Borkum from the top, left of the middle.
  let place = { x: 0, y: 0 }
  search: for (let row = 0.1; row < 0.4; row += 0.04)
    for (let column = 0.3; column < 0.5; column += 0.02) {
      place = { x: x + column * width, y: y + row * height }
      await page.mouse.click(place.x, place.y)
      if ((await choice.textContent())?.includes('Borkum')) break search
    }
  await expect(choice).toHaveText('You sleep on Borkum.')
  await page.mouse.click(x + 5, y + 5)
  await toggle.check()
  await expect.poll(async () => (await names()).length).toBe(7)
  // Another choice, so that a click on Borkum would show.
  await list.focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  const active = await list.getAttribute('aria-activedescendant')
  await expect(page.locator(`[id="${active}"]`)).toHaveText('Juist')
  await page.mouse.move(place.x, place.y)
  await expect(surface).not.toHaveCSS('cursor', 'pointer')
})

test('a click finds the single edge next to a shared line', async ({
  page
}) => {
  const { status, picture, point } = await open(
    page,
    'pipe-routing--join-lines'
  )
  const shared = await picture()
  await page.getByLabel('Lines').selectOption('river')
  await expect.poll(picture).not.toBe(shared)
  await page.getByLabel('Lines').selectOption('shared')
  await expect.poll(picture).toBe(shared)
  // Below the first service, only its own line runs.
  const spot = await point(7.3, 23.4)
  await page.mouse.click(spot.x, spot.y)
  await expect(status).toContainText('Shop to Order queue')
})
