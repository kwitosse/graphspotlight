import { expect, test } from '@playwright/test'

test('follow Orders in the explorer, run a starter and find the comparisons', async ({
  page,
  request
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page
    .getByRole('link', { name: 'All demos and examples', exact: true })
    .click()
  await page
    .getByRole('link', { name: 'Trace a request from shop to payment' })
    .click()
  await page.getByLabel('Find a component').fill('Orders')
  await page.getByRole('button', { name: /^Orders/ }).click()
  await page.getByRole('button', { name: 'Trace Orders → Payments' }).click()
  await expect(page.locator('.path-endpoints li')).toHaveText([
    'Orders',
    'Payments'
  ])
  await page
    .getByRole('button', { name: 'Inspect connection to Payments' })
    .click()
  await expect(
    page.getByRole('complementary', { name: 'Selection details' })
  ).toContainText('Orders → Payments')
  await page
    .getByRole('link', { name: 'Build your first graph', exact: true })
    .click()
  await page
    .locator('.start-paths')
    .getByRole('link', { name: /^React/ })
    .click()
  await page.locator('iframe[title^="React starter"]').scrollIntoViewIfNeeded()
  const graph = page.frameLocator('iframe[title^="React starter"]')
  await expect(graph.locator('canvas')).toBeVisible()
  await graph.getByRole('button', { name: 'Inspect Gateway → Orders' }).click()
  await graph.getByRole('button', { name: 'Add Payments' }).click()
  await expect(graph.locator('#clicked')).toHaveText('Gateway → Orders')
  const source = await request.get('/react/quick-start/source.tar')
  expect(source.ok()).toBe(true)
  expect((await source.body()).byteLength).toBeGreaterThan(1024)

  await page.goto('/docs/getting-started/')
  await page.getByRole('link', { name: 'Compare graph libraries' }).click()
  await expect(
    page.getByRole('heading', { name: 'Compare graph visualization libraries' })
  ).toBeVisible()
  for (const [name, heading] of [
    ['Sigma.js', 'GraphSpotlight or Sigma.js'],
    ['GraphSpotlight vs. Ogma.js', 'GraphSpotlight vs. Ogma.js'],
    ['GraphSpotlight vs. yFiles for HTML', 'GraphSpotlight vs. yFiles for HTML']
  ]) {
    await page
      .locator('.vp-doc')
      .getByRole('link', { name, exact: true })
      .click()
    const title = page.getByRole('heading', { level: 1, name: heading })
    await expect(title).toBeVisible()
    await page.goBack()
  }
})
