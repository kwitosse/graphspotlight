import { devices, expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story: string) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}
const graphOf = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true })
/** Nodes and edges that a graph shows, or only those with a text. */
const itemsOf = (page: Page, graph: string, text: string | RegExp = '') =>
  graphOf(page, graph)
    .getByRole('listbox', { name: 'Nodes and edges' })
    .getByRole('option')
    .filter({ hasText: text })

test('finds the path between two services with the keyboard', async ({
  page
}) => {
  const errors = await open(page, 'find-path')
  const path = page.getByLabel('Path', { exact: true })
  const graph = graphOf(page, 'Calls between services')
  const finder = graph.getByRole('group', { name: 'Find path' })
  await graph.getByRole('button', { name: 'Find path' }).press('Enter')
  await finder.getByRole('combobox', { name: 'From' }).fill('Website')
  await page.keyboard.press('Enter')
  await finder.getByRole('combobox', { name: 'To' }).fill('Ledger')
  await page.keyboard.press('Enter')
  await expect(path).toHaveText(
    'Website > Gateway > Cart > Checkout > Payments > Ledger'
  )
  await expect(finder).toContainText('5 steps')

  await page.getByLabel('Least time instead of fewest steps').check()
  await expect(path).toContainText('Queue > Billing > Payments')
  await expect(finder).toContainText('7 steps · 63 ms')
  await finder.getByRole('button', { name: 'Next path' }).click()
  await expect(finder).toContainText('Path 2 of 2')
  await page.getByLabel('At most').fill('3')
  await expect(finder).toContainText('The shortest has 5.')
  await page.getByLabel('At most').fill('8')

  // The path ends inside a closed group. A press on its end opens the group.
  await expect(itemsOf(page, 'Calls between services', /^Ledger/)).toHaveCount(
    0
  )
  await finder.getByRole('button', { name: 'Ledger Finance' }).click()
  await expect(
    itemsOf(page, 'Calls between services', /^Ledger/)
  ).not.toHaveCount(0)
  // One more node. The panel now shows what connects all three.
  await finder.getByRole('button', { name: 'Add a node' }).click()
  await expect(finder.getByRole('combobox', { name: 'To 2' })).toBeFocused()
  await page.keyboard.type('Warehouse')
  await page.keyboard.press('Enter')
  await expect(path).toContainText('Stock')
  await expect(finder).toContainText('In between')
  await finder.getByRole('button', { name: 'Remove: To 2' }).click()
  await expect(finder).not.toContainText('In between')
  await finder.getByRole('button', { name: 'Close' }).press('Escape')
  await expect(finder).toHaveCount(0)
  await expect(path).toHaveText('No path in the graph yet.')

  const german = graphOf(page, 'Aufrufe zwischen Diensten')
  await expect(german).toContainText(
    'Kein Weg von Website nach Office printer. Es gibt keine Verbindung.'
  )
  expect(errors).toEqual([])
})

test('goes back and forward through an exploration', async ({ page }) => {
  const errors = await open(page, 'exploration-history')
  const step = page.getByLabel('Current step')
  const history = graphOf(page, 'Animals').getByRole('group', {
    name: 'History'
  })
  await expect(step).toHaveText('Start')
  await page.getByRole('button', { name: 'Only bears' }).click()
  await expect(step).toHaveText('Focused on Bears')
  await expect(itemsOf(page, 'Animals', /^Lion/)).toHaveCount(0)
  await graphOf(page, 'Animals')
    .getByRole('button', { name: /^Filter/ })
    .click()
  await page.getByRole('checkbox', { name: /^common/ }).uncheck()
  await expect(step).toHaveText('Filter: common off')
  await page.getByRole('button', { name: 'Save the steps' }).click()

  await history.getByRole('button', { name: 'Back' }).click()
  await expect(step).toHaveText('Focused on Bears')
  await expect(itemsOf(page, 'Animals', /^Brown bear/)).not.toHaveCount(0)
  // The keys work with the focus on the graph.
  await graphOf(page, 'Animals')
    .getByRole('listbox', { name: 'Nodes and edges' })
    .focus()
  await page.keyboard.press('<')
  await expect(step).toHaveText('Start')
  await expect(page.getByRole('button', { name: 'Only bears' })).toBeVisible()
  await expect(itemsOf(page, 'Animals', /^Lion/)).not.toHaveCount(0)
  await page.keyboard.press('>')
  await expect(page.getByRole('button', { name: 'All animals' })).toBeVisible()

  await history.getByRole('button', { name: 'Steps' }).click()
  await history.getByRole('button', { name: 'Start' }).click()
  await expect(step).toHaveText('Start')
  await page.getByRole('button', { name: 'Forget all steps' }).click()
  await expect(
    history.getByRole('button', { name: 'Forward' })
  ).toHaveAttribute('aria-disabled', 'true')
  await page.getByRole('button', { name: 'Load them' }).click()
  await expect(step).toHaveText('Filter: common off')
  await expect(itemsOf(page, 'Animals', /^Brown bear/)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('describes the graph for screen readers and everyone', async ({
  page
}) => {
  const errors = await open(page, 'describe-graph')
  const graph = graphOf(page, 'Places along the river')
  await expect(graph).toHaveAccessibleDescription(
    '8 nodes and 7 edges. 1 group: Coast (2 nodes). Most connected: Millbrook (3 edges), Easton (3 edges). Most arrows point right. The longest chain has 5 steps, from Springwell to Sandy Bay.'
  )
  // The text of the graph itself is for screen readers only.
  const text = page
    .getByText(/^8 nodes and 7 edges\. 1 group/)
    .filter({ visible: true })
  await expect(text).toBeVisible()
  await graph.getByRole('button', { name: 'Coast', exact: true }).click()
  await expect(graph).toHaveAccessibleDescription(/Coast \(closed, 2 nodes\)/)
  await page.getByLabel('Show the text to everyone').uncheck()
  await expect(page.getByText(/^7 nodes and/).first()).toBeHidden()
  await expect(graph).toHaveAccessibleDescription(/^7 nodes and/)
  await page.getByLabel('In German').check()
  await expect(graph).toHaveAccessibleDescription(/^7 Orte und/)
  expect(errors).toEqual([])
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'paths-and-history-without-react')
  const change = page.getByLabel('Last change')
  await expect(page.getByText(/^7 nodes and 8 edges/)).toBeVisible()
  await page
    .getByRole('button', { name: 'From the valley to the summit' })
    .click()
  await expect(page.getByRole('group', { name: 'Find path' })).toContainText(
    '3 steps · 220 min'
  )
  await expect(change).toHaveText('Path from Valley to Summit')
  await page.getByRole('button', { name: 'One step back' }).click()
  await expect(page.getByRole('group', { name: 'Find path' })).toHaveCount(0)
  await page.getByRole('button', { name: 'One step forward' }).click()
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(page.getByRole('group', { name: 'Weg suchen' })).toContainText(
    '3 Etappen'
  )
  await page
    .getByRole('button', { name: 'From the valley to two huts' })
    .click()
  await expect(page.getByRole('group', { name: 'Weg suchen' })).toContainText(
    'Dazwischen'
  )
  // The history also keeps a click right after a step forward.
  await expect(change).toHaveText('3 Orte ausgewählt')
  await expect(page.getByText(/^7 Orte und 8 Wege\./)).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  const { viewport, userAgent, deviceScaleFactor } = devices['iPhone 13']
  test.use({ viewport, userAgent, deviceScaleFactor, hasTouch: true })

  test('keeps the path in view above its list', async ({ page }) => {
    const errors = await open(page, 'find-path')
    await page
      .getByRole('button', { name: 'From the website to the ledger' })
      .tap()
    const graph = graphOf(page, 'Calls between services')
    const finder = graph.getByRole('group', { name: 'Find path' })
    await expect(finder).toContainText('Path 1 of 2')
    const area = (await graph.boundingBox())!
    await expect
      .poll(async () => (await finder.boundingBox())!.y)
      .toBeGreaterThan(area.y + area.height / 2)
    const box = (await finder.boundingBox())!
    expect(box.width).toBeGreaterThan(area.width - 40)
    expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height)
    expect(errors).toEqual([])
  })
})
