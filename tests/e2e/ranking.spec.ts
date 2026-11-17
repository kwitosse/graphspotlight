import { expect, test } from '@playwright/test'

test('communities color the graph and PageRank changes node sizes with explicit evidence', async ({
  page
}) => {
  await page.goto('/vanilla/bounded-traversal/')
  const canvas = page.locator('#graph canvas')
  await expect(canvas).toBeVisible()
  await page
    .getByRole('button', { name: 'Detect communities', exact: true })
    .click()
  await expect(page.locator('#diagnostics')).toContainText(
    'Communities (seed 42, undirected projection)'
  )
  await expect(page.locator('#diagnostics')).toContainText('Status: converged')
  await expect(page.locator('#diagnostics')).toContainText('isolated')
  const partition = await page.locator('#diagnostics').textContent()
  const before = await canvas.screenshot()
  await page
    .getByRole('button', { name: 'Size by PageRank', exact: true })
    .click()
  await expect(page.locator('#diagnostics')).toContainText('PageRank:')
  await expect(page.locator('#diagnostics')).toContainText('Status: converged')
  await expect
    .poll(async () => (await canvas.screenshot()).equals(before))
    .toBe(false)
  await page
    .getByRole('button', { name: 'Detect communities', exact: true })
    .click()
  await expect(page.locator('#diagnostics')).toHaveText(partition!)
})
