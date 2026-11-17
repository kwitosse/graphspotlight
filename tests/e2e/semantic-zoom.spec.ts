import { expect, test } from '@playwright/test'

test('semantic overview/detail preserves canonical source focus and changes real Canvas feedback', async ({
  page
}) => {
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph'),
    canvas = graph.locator('canvas')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  await page.getByText('Semantic zoom', { exact: true }).click()
  await page
    .getByRole('button', { name: 'Enable semantic zoom', exact: true })
    .click()
  await page.getByRole('button', { name: 'Overview zoom', exact: true }).click()
  await expect(graph).toHaveAttribute('data-semantic-mode', 'overview')
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  const before = await canvas.screenshot()
  await page
    .getByRole('button', { name: 'Select original Web', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-source-selection', 'web')
  await expect(graph).toHaveAttribute('data-source-focus', 'web')
  await expect(graph).toHaveAttribute('data-source-highlights', 'api')
  await expect
    .poll(async () => (await canvas.screenshot()).equals(before))
    .toBe(false)
  await page.getByRole('button', { name: 'Detail zoom', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '3')
  await expect(graph).toHaveAttribute('data-source-focus', 'web')
  await page
    .getByRole('button', { name: 'Collapse organization', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  await page
    .getByRole('button', { name: 'Clear manual overrides', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-count', '3')
  await page.getByText('Saved views and navigation', { exact: true }).click()
  await page
    .getByRole('button', { name: 'Save view JSON', exact: true })
    .click()
  await page.getByRole('button', { name: 'Overview zoom', exact: true }).click()
  await page
    .getByRole('button', { name: 'Restore view JSON', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-semantic-status', 'suspended')
  await expect(graph).toHaveAttribute('data-visible-count', '3')
  await expect(graph).toHaveAttribute('data-source-count', '4')
})
