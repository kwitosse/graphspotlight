import { expect, test } from '@playwright/test'

test('ranks places by the chosen measure', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=explore-demos--vanilla-centrality-comparison&viewMode=story'
  )
  const example = page.frameLocator('iframe.catalog-frame')
  const rank = example.getByLabel('Rank by')
  const canvas = example.locator('#graph canvas').first()
  const explanation = example.locator('#explanation')
  await expect(canvas).toBeVisible()
  await expect(explanation).toContainText('Market has the most links')
  const picture = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const before = await picture()
  await rank.selectOption('betweenness')
  await expect(explanation).toContainText('Transfer lies on most')
  await expect.poll(picture).not.toBe(before)
  await expect(page.getByRole('link', { name: 'Read source' })).toHaveAttribute(
    'href',
    '../source/examples/vanilla/centrality-comparison/src/recipe.ts.html'
  )
})

test('compares district rankings and withholds scores at the work limit', async ({
  page
}) => {
  await page.goto('/vanilla/centrality-comparison/')
  const example = page
  const rank = example.getByLabel('Rank by')
  const rows = example.locator('#results tr')
  const leader = example.locator('#results tr[data-leader] th')
  const status = example.locator('#analysis-status')
  await expect(example.locator('#graph canvas').first()).toBeVisible()
  await expect(rows).toHaveCount(9)
  await expect(leader).toHaveText('Market')
  await rank.selectOption('pageRank')
  await expect(leader).toHaveText('Depot')
  await rank.selectOption('betweenness')
  await expect(leader).toHaveText('Transfer')
  await expect(rows.first().getByRole('cell').nth(2)).toHaveText('0.5')
  await rank.selectOption('harmonicReachability')
  await expect(leader).toHaveText('Park')
  await expect(
    example.getByRole('columnheader', { name: 'Harmonic reachability' })
  ).toHaveAttribute('aria-sort', 'descending')
  await expect(
    rows.filter({ hasText: 'Terminal' }).getByRole('cell').last()
  ).toHaveText('0')

  const budget = example.getByLabel('Limit centrality to 50 work units')
  await budget.check()
  await expect(status).toHaveText(
    'Centrality incomplete (work limit) · scores withheld'
  )
  await expect(leader).toHaveCount(0)
  await expect(example.getByRole('cell', { name: 'Unavailable' })).toHaveCount(
    18
  )
  await rank.selectOption('degree')
  await expect(leader).toHaveText('Market')
  await budget.uncheck()
  await expect(status).toContainText('Centrality complete')
  await expect(example.getByRole('cell', { name: 'Unavailable' })).toHaveCount(
    0
  )
})
