import { expect, test, type Page } from '@playwright/test'

async function graphState(page: Page) {
  return JSON.parse(
    (await page.locator('#state').getAttribute('data-state'))!
  ) as {
    selectedNodeIds: (string | number)[]
    selectedEdgeIds: string[]
    focusedNodeId: string | number | null
    viewport: {
      width: number
      height: number
      center: { x: number; y: number }
      zoom: number
    }
    positions: {
      id: string | number
      position: { x: number; y: number } | null
    }[]
  }
}

test('graph picks and keyboard table actions share selection, focus, filters and position', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/investigations/')
  const table = page.getByRole('region', {
    name: 'Graph and table',
    exact: true
  })
  await expect(
    table.getByRole('checkbox', { name: 'Analysis results only' })
  ).toHaveAccessibleDescription(/run an analysis first/)
  await expect(
    table.getByRole('button', { name: 'Show search matches on graph' })
  ).toHaveAccessibleDescription(/enter a source search first/)
  await expect(
    table.getByRole('button', { name: 'Clear table filter' })
  ).toHaveAccessibleDescription(/no table search filter is applied/)
  await expect(
    table.getByRole('button', { name: 'Find graph focus' })
  ).toHaveAccessibleDescription(/focus an item/)
  await expect(
    table.getByRole('list', { name: 'Unavailable table actions' })
  ).toContainText('run an analysis first')
  await expect(
    table.getByRole('button', { name: 'Focus node web', exact: true })
  ).toBeEnabled()
  const before = await graphState(page)
  const position = before.positions.find((node) => node.id === 'web')!.position!
  const { width, height, center, zoom } = before.viewport
  await page.locator('#graph canvas').click({
    position: {
      x: width / 2 + (position.x - center.x) * zoom,
      y: height / 2 + (position.y - center.y) * zoom
    }
  })
  await expect(
    table.getByRole('button', { name: 'Select node web', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    table.getByRole('button', { name: 'Focus node web', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  const focus = table.getByRole('button', {
    name: 'Focus node orders',
    exact: true
  })
  await focus.focus()
  await page.keyboard.press('Enter')
  await expect(focus).toBeFocused()
  await expect
    .poll(async () => (await graphState(page)).focusedNodeId)
    .toBe('orders')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect
    .poll(async () => (await graphState(page)).selectedNodeIds)
    .toEqual(['web', 'orders'])

  const search = table.getByRole('searchbox')
  await search.fill('web')
  await expect(
    table.getByRole('button', { name: 'Show search matches on graph' })
  ).toHaveAccessibleDescription('')
  await table
    .getByRole('button', { name: 'Show search matches on graph' })
    .click()
  await table.getByRole('button', { name: 'Find graph focus' }).click()
  await expect(search).toHaveValue('')
  await expect(
    table.getByRole('button', { name: 'Select node orders' })
  ).toBeDisabled()
  await expect(
    table.getByRole('row').filter({
      has: page.getByRole('button', {
        name: 'Focus node orders',
        exact: true
      })
    })
  ).toContainText('Hidden')
  await page.getByRole('button', { name: 'Hide Commerce team' }).click()
  await table.getByRole('button', { name: 'Clear table filter' }).click()
  await expect(
    table.getByRole('button', { name: 'Clear table filter' })
  ).toHaveAccessibleDescription(/no table search filter is applied/)
  await expect(focus).toBeDisabled()
  await page.getByRole('button', { name: 'Hide Commerce team' }).click()
  await expect(focus).toBeEnabled()
  await expect(
    table.getByRole('button', { name: 'Select node orders' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(await graphState(page)).toMatchObject({
    viewport: before.viewport,
    positions: before.positions
  })
  expect(errors).toEqual([])
})

test('clearing the table filter in results mode returns keyboard focus to its checkbox', async ({
  page
}) => {
  await page.goto('/vanilla/investigations/')
  const table = page.getByRole('region', {
    name: 'Graph and table',
    exact: true
  })
  const search = table.getByRole('searchbox')
  await search.fill('isolated')
  await table
    .getByRole('button', { name: 'Show search matches on graph' })
    .click()
  await page.getByRole('button', { name: 'Weighted path', exact: true }).click()
  const resultsOnly = table.getByRole('checkbox', {
    name: 'Analysis results only'
  })
  await resultsOnly.check()
  const edge = table.getByRole('button', {
    name: 'Select edge gateway-orders-fast',
    exact: true
  })
  await expect(edge).toBeDisabled()
  const clear = table.getByRole('button', { name: 'Clear table filter' })
  await clear.focus()
  await page.keyboard.press('Enter')

  await expect(resultsOnly).toBeFocused()
  await expect(resultsOnly).toBeChecked()
  await expect(search).toBeDisabled()
  await expect(clear).toBeDisabled()
  await expect(edge).toBeEnabled()
})

test('analysis retains the missing exact edge and large sources page bounded rows', async ({
  page
}) => {
  await page.goto('/vanilla/investigations/')
  const table = page.getByRole('region', {
    name: 'Graph and table',
    exact: true
  })
  await page.getByRole('button', { name: 'Weighted path', exact: true }).click()
  const resultsOnly = table.getByRole('checkbox', {
    name: 'Analysis results only'
  })
  await expect(resultsOnly).toBeEnabled()
  await expect(resultsOnly).toHaveAccessibleDescription('')
  await resultsOnly.check()
  await expect(table.getByRole('searchbox')).toBeDisabled()
  await expect(table.getByRole('searchbox')).toHaveAccessibleDescription(
    /Uncheck Analysis results only/
  )
  await expect(
    table.getByRole('button', { name: 'Show search matches on graph' })
  ).toHaveAccessibleDescription(/analysis-results mode/)
  const fast = table.getByRole('button', {
    name: 'Select edge gateway-orders-fast',
    exact: true
  })
  await fast.click()
  await expect
    .poll(async () => (await graphState(page)).selectedEdgeIds)
    .toEqual(['gateway-orders-fast'])
  await page.getByRole('button', { name: 'Remove fast connection' }).click()
  await expect(fast).toBeDisabled()
  await expect(
    table.getByRole('row').filter({
      has: page.getByRole('button', {
        name: 'Select edge gateway-orders-fast',
        exact: true
      })
    })
  ).toContainText('no longer exists')
  await expect(
    table.getByRole('button', {
      name: 'Select edge gateway-orders-slow',
      exact: true
    })
  ).toHaveCount(0)
  await resultsOnly.uncheck()
  await expect(table.getByRole('searchbox')).toBeEnabled()
  await expect(table.getByRole('searchbox')).toHaveAccessibleDescription('')
  await page
    .getByRole('button', { name: 'Clear analysis', exact: true })
    .click()
  await expect(resultsOnly).toBeDisabled()
  await expect(resultsOnly).toHaveAccessibleDescription(/run an analysis first/)
  const search = table.getByRole('searchbox')
  await search.fill('sample')
  await table
    .getByRole('button', { name: 'Show search matches on graph' })
    .click()
  await page.getByRole('button', { name: 'Load 500 additional nodes' }).click()
  await expect(
    table.getByRole('button', { name: 'Select node 1000', exact: true })
  ).toBeEnabled()
  await table.getByRole('button', { name: 'Clear table filter' }).click()
  await search.clear()
  await expect(table.locator('tbody tr')).toHaveCount(25)
  await expect(table.getByRole('status')).toContainText('of 518 rows')
  await table.getByRole('button', { name: 'Next rows' }).press('Enter')
  await expect(table.getByRole('status')).toContainText('26–50 of 518 rows')
  await expect(table.locator('tbody tr')).toHaveCount(25)
  await table.getByRole('button', { name: 'Source ID', exact: true }).click()
  await expect(
    table.getByRole('columnheader', { name: 'Source ID' })
  ).toHaveAttribute('aria-sort', 'ascending')
  const sample = table.getByRole('button', {
    name: 'Select node 1000',
    exact: true
  })
  await sample.press('Space')
  await expect
    .poll(async () => (await graphState(page)).selectedNodeIds)
    .toContain(1000)
  await page.getByRole('button', { name: 'Restore source graph' }).click()
  await expect(sample).toHaveCount(0)
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
  )
  await expect(table).toHaveCount(0)
})

test('React table drives the existing inspector and view controls at a narrow viewport', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/react/explorer/')
  const table = page.getByRole('region', {
    name: 'Graph and table',
    exact: true
  })
  await expect(
    table.getByRole('button', { name: 'Clear table filter' })
  ).toHaveAccessibleDescription(/no table search filter is applied/)
  await expect(
    table.getByRole('list', { name: 'Unavailable table actions' })
  ).toBeVisible()
  await table.getByRole('searchbox').fill('orders')
  await table
    .getByRole('button', { name: 'Select node orders', exact: true })
    .press('Space')
  await expect(page.locator('.details h2')).toHaveText('Orders')
  await table
    .getByRole('button', { name: 'Show search matches on graph' })
    .click()
  await table.getByRole('searchbox').fill('storefront')
  await expect(
    table.getByRole('button', { name: 'Select node storefront', exact: true })
  ).toBeDisabled()
  await table.getByRole('button', { name: 'Clear table filter' }).click()
  await expect(
    table.getByRole('button', { name: 'Select node storefront', exact: true })
  ).toBeEnabled()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  expect(errors).toEqual([])
})
