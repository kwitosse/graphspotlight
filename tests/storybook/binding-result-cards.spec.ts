import { expect, test } from '@playwright/test'

test('binding result rows focus the real graph and React card keys skip position-only updates', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=binding-lifecycle--compare-ownership&viewMode=story'
  )
  await page
    .getByText('Inspect a result and its companion card', { exact: true })
    .click()
  await page
    .getByRole('searchbox', { name: 'Search traffic graph' })
    .fill('Daily requests')
  const search = page.locator('.catalog-traffic-results')
  await expect(search.getByText('Service link', { exact: true })).toBeVisible()
  await search.getByRole('button', { name: /Daily requests/ }).click()
  await expect(page.locator('[aria-label="Focused graph owner"]')).toHaveText(
    'traffic'
  )
  await expect(
    search.getByText('Focused on graph', { exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Show the API card' }).click()
  const graph = page.getByRole('group', { name: 'React traffic graph' })
  await expect(graph.locator('strong')).toHaveText('API')
  await page
    .getByRole('button', { name: 'Move API without changing its card' })
    .click()
  const progress = page.getByRole('status', { name: 'Card render report' })
  await expect(progress).toContainText('0 card renders')
  await page.getByRole('button', { name: 'Change API card label' }).click()
  await expect(graph.locator('strong')).toHaveText('Gateway API')
})
