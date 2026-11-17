import { expect, test } from '@playwright/test'

test('minimum-cost backbone paints exact original edges and lists their source directions', async ({
  page
}) => {
  await page.goto('/vanilla/bounded-traversal/')
  const canvas = page.locator('#graph canvas')
  const before = await canvas.screenshot()
  await page
    .getByRole('button', { name: 'Show minimum-cost backbone', exact: true })
    .click()
  await expect(page.locator('#diagnostics')).toContainText('4.25; 2 components')
  const list = page.getByRole('list', {
    name: 'Original backbone edges',
    exact: true
  })
  await expect(list.getByRole('listitem')).toHaveCount(5)
  await expect(list).toContainText('retry: api → worker')
  await expect(list).toContainText('api-cache: api → cache')
  await expect(list).not.toContainText('api-worker:')
  await expect
    .poll(async () => (await canvas.screenshot()).equals(before))
    .toBe(false)
})

test('weighted routes and critical dependency diagnostics update actual Canvas output', async ({
  page
}) => {
  await page.goto('/vanilla/bounded-traversal/')
  const canvas = page.locator('#graph canvas')
  await expect(canvas).toBeVisible()
  const before = await canvas.screenshot()
  await page.getByRole('button', { name: 'Cheapest route to Archive' }).click()
  await expect(page.locator('#diagnostics')).toContainText(
    'Cost 2.25: api → worker → db → archive'
  )
  await expect(page.locator('#diagnostics')).toContainText(
    'Exact edges: retry, worker-db, db-archive'
  )
  await expect
    .poll(async () => (await canvas.screenshot()).equals(before))
    .toBe(false)
  await page.getByRole('button', { name: 'Show undirected bridges' }).click()
  await expect(page.locator('#diagnostics')).toContainText(
    'bridges: db-archive, client-api'
  )
  await expect(page.locator('#diagnostics')).toContainText(
    'articulation services: api, db'
  )
  await page.getByRole('button', { name: 'Show cycle components' }).click()
  await expect(page.locator('#diagnostics')).toContainText(
    'Cycle components: api, worker, cache, db'
  )
  await page.getByLabel('Starting service').selectOption('isolated')
  await page.getByRole('button', { name: 'Cheapest route to Archive' }).click()
  await expect(page.locator('#diagnostics')).toHaveText(
    'No route to Archive in this direction.'
  )
})
