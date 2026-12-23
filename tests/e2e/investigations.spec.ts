import { expect, test, type Page } from '@playwright/test'

async function state(page: Page) {
  return JSON.parse(
    (await page.locator('#state').getAttribute('data-state'))!
  ) as {
    status: string
    staleReason: string | null
    resultEdgeIds: string[]
    highlightedEdgeIds: string[]
    focusedEdgeId: string | null
    selectedNodeIds: string[]
    selectedEdgeIds: string[]
    error: string | null
  }
}
test('Vanilla weighted results retain exact parallel edges and independent selection through filtering', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/investigations/')
  await page.getByRole('button', { name: 'Weighted path', exact: true }).click()
  const expected = [
    'web-gateway',
    'gateway-orders-fast',
    'orders-payments',
    'payments-ledger',
    'ledger-archive'
  ]
  expect((await state(page)).highlightedEdgeIds).toEqual(expected)
  expect((await state(page)).selectedEdgeIds).toEqual([])
  const list = page.getByRole('list', {
    name: 'Graph investigation results',
    exact: true
  })
  await expect(
    list.getByRole('button', { name: 'gateway-orders-slow', exact: true })
  ).toHaveCount(0)
  await list
    .getByRole('button', { name: 'gateway-orders-fast', exact: true })
    .click()
  expect((await state(page)).selectedEdgeIds).toEqual(['gateway-orders-fast'])
  await page
    .getByRole('button', { name: 'Hide Commerce team', exact: true })
    .click()
  expect((await state(page)).status).toBe('filtered')
  expect((await state(page)).resultEdgeIds).toEqual(expected)
  expect((await state(page)).highlightedEdgeIds).toEqual(['web-gateway'])
  await expect(
    list.getByRole('button', { name: 'gateway-orders-fast', exact: true })
  ).toBeDisabled()
  await expect(list).toContainText('Hidden by the current filter or grouping')
  await page
    .getByRole('button', { name: 'Hide Commerce team', exact: true })
    .click()
  expect((await state(page)).highlightedEdgeIds).toEqual(expected)
  expect(errors).toEqual([])
})

test('source/view staleness, empty results and application errors have separate native announcements', async ({
  page
}) => {
  await page.goto('/vanilla/investigations/')
  await page.getByRole('button', { name: 'Weighted path', exact: true }).click()
  await page
    .getByRole('button', { name: 'Remove fast connection', exact: true })
    .click()
  expect(await state(page)).toMatchObject({
    status: 'stale',
    staleReason: 'source',
    highlightedEdgeIds: []
  })
  await expect(page.locator('#results')).toContainText('no longer exists')
  await page.getByRole('button', { name: 'Weighted path', exact: true }).click()
  expect((await state(page)).highlightedEdgeIds).toContain(
    'gateway-orders-slow'
  )
  await page
    .getByRole('button', { name: 'Try an invalid edge cost', exact: true })
    .click()
  await expect(page.getByRole('alert')).toContainText('Analysis failed')
  expect((await state(page)).resultEdgeIds).toContain('gateway-orders-slow')
  await page
    .getByRole('button', { name: 'Clear analysis', exact: true })
    .click()
  await page
    .getByRole('combobox', { name: 'Path target', exact: true })
    .selectOption('isolated')
  await page.getByRole('button', { name: 'Weighted path', exact: true }).click()
  expect((await state(page)).status).toBe('empty')
  await expect(page.locator('#results [role="status"]')).toContainText(
    'No path connects'
  )
  await page
    .getByRole('combobox', { name: 'Analysis scope', exact: true })
    .selectOption('visible')
  await page
    .getByRole('button', { name: 'Dependency cycles', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Hide Commerce team', exact: true })
    .click()
  expect(await state(page)).toMatchObject({
    status: 'stale',
    staleReason: 'view',
    highlightedEdgeIds: []
  })
})

test('native cycle, bridge, community and ranking rows expose algorithm diagnostics and exact actions', async ({
  page
}) => {
  await page.goto('/vanilla/investigations/')
  const runCycles = page.getByRole('button', {
    name: 'Dependency cycles',
    exact: true
  })
  await runCycles.focus()
  await page.keyboard.press('Enter')
  expect((await state(page)).resultEdgeIds).toEqual([
    'orders-payments',
    'payments-ledger',
    'ledger-orders'
  ])
  const route = page
    .getByRole('region', { name: 'Cycle routes' })
    .getByRole('button')
  await expect(route).toHaveText(
    'Component 1: ledger —[ledger-orders]→ orders —[orders-payments]→ payments —[payments-ledger]→ ledger'
  )
  await page.keyboard.press('Tab')
  await expect(route).toBeFocused()
  await page.keyboard.press('Space')
  await expect(route).toBeFocused()
  await expect(route).toHaveAttribute('aria-pressed', 'true')
  expect(await state(page)).toMatchObject({
    focusedEdgeId: 'ledger-orders',
    highlightedEdgeIds: ['ledger-orders', 'orders-payments', 'payments-ledger'],
    selectedEdgeIds: []
  })
  await page.keyboard.press('Enter')
  await expect(route).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Hide Commerce team' }).click()
  await expect(route).toBeDisabled()
  await page.getByRole('button', { name: 'Hide Commerce team' }).click()
  await expect(route).toBeEnabled()
  await page
    .getByRole('button', {
      name: 'Critical connections',
      exact: true
    })
    .click()
  expect((await state(page)).resultEdgeIds).toContain('ledger-archive')
  await expect(page.locator('#results [role="status"]')).toContainText(
    'Undirected projection'
  )
  await page
    .getByRole('button', {
      name: 'Community of the start service',
      exact: true
    })
    .click()
  await expect(page.locator('#results')).toContainText('edge visits')
  await expect(page.locator('#results')).toContainText('Community')
  await page
    .getByRole('button', { name: 'Top 5 PageRank', exact: true })
    .click()
  await expect(page.locator('#results li')).toHaveCount(5)
  const first = page.locator('#results li button').first()
  await first.focus()
  await page.keyboard.press('Enter')
  expect((await state(page)).selectedNodeIds).toHaveLength(1)
})

test('route alternatives and maximum flow expose exact parallel edges, capacities and the minimum cut', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/investigations/')
  await page.getByRole('button', { name: 'Top 3 routes', exact: true }).click()
  const status = page.locator('#results [role="status"]')
  await expect(status).toContainText('2 loopless routes; costs 6, 13')
  const routes = await state(page)
  expect(routes.highlightedEdgeIds).toEqual(
    expect.arrayContaining(['gateway-orders-fast', 'gateway-orders-slow'])
  )
  const list = page.getByRole('list', {
    name: 'Graph investigation results',
    exact: true
  })
  await expect(list).toContainText('Route 2 of 2')
  await list
    .getByRole('button', { name: 'gateway-orders-slow', exact: true })
    .click()
  expect((await state(page)).selectedEdgeIds).toEqual(['gateway-orders-slow'])
  await page
    .getByRole('button', { name: 'Maximum flow and minimum cut', exact: true })
    .click()
  await expect(status).toContainText(
    'Maximum flow 4 over 2 routes; minimum cut 1 edge with capacity 4.'
  )
  await expect(list).toContainText(
    'Flow 4 of capacity 4 from ledger to archive; minimum-cut edge'
  )
  expect((await state(page)).highlightedEdgeIds).toContain('ledger-archive')
  await page
    .getByRole('button', { name: 'Hide Commerce team', exact: true })
    .click()
  expect((await state(page)).status).toBe('filtered')
  await page
    .getByRole('combobox', { name: 'Analysis scope', exact: true })
    .selectOption('visible')
  await page
    .getByRole('button', { name: 'Maximum flow and minimum cut', exact: true })
    .click()
  await expect(status).toContainText('No flow reaches the target')
  expect(errors).toEqual([])
})

test('thin React Explorer presents the same exact analysis list on narrow screens and keeps path controls available', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/react/explorer/')
  await page.getByText('Dependency investigations', { exact: true }).click()
  await page.getByRole('button', { name: 'Weighted path', exact: true }).click()
  const list = page.getByRole('list', {
    name: 'Explorer investigation results',
    exact: true
  })
  await expect(list.getByRole('button').first()).toBeVisible()
  await expect(list).toContainText('exact edge')
  await list.getByRole('button', { name: 'API Gateway', exact: true }).click()
  await expect(page.locator('.details h2')).toHaveText('API Gateway')
  await page
    .getByRole('button', { name: 'Top 5 PageRank', exact: true })
    .click()
  await expect(list.locator('li')).toHaveCount(5)
  await expect(list).toContainText('Rank 1')
  await page
    .getByRole('button', {
      name: 'Edge-disjoint routes and minimum cut',
      exact: true
    })
    .click()
  await expect(list).toContainText('minimum-cut edge')
  await page.getByRole('button', { name: 'Top 3 routes', exact: true }).click()
  await expect(list).toContainText('Route 1')
  await page
    .getByRole('button', { name: 'Clear analysis', exact: true })
    .click()
  await expect(list.locator('li')).toHaveCount(0)
  await page.getByText('Trace a path', { exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Show directed path', exact: true })
  ).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  expect(errors).toEqual([])
})
