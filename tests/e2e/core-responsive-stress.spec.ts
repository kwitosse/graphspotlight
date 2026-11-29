import { expect, test } from '@playwright/test'

for (const width of [320, 390]) {
  test(`long CSV mapping columns retain native selects and import at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 960 })
    await page.goto('/vanilla/csv-import/')
    await expect(page.locator('#status')).toContainText('Imported 3 nodes')
    const column = 'public_synthetic_long_label_column_for_responsive_stress'
    const label =
      'CustomerPaymentsReconciliationAndInternationalSettlementService'.repeat(
        3
      )
    await page.locator('#nodes').fill(`id,${column}\na,${label}\nb,Worker`)
    await page.locator('#edges').fill('source,target\na,b')
    await page
      .getByRole('button', { name: 'Read columns', exact: true })
      .click()
    await page
      .getByRole('combobox', { name: 'Node label', exact: true })
      .selectOption(column)
    await expect(
      page.getByRole('combobox', { name: 'Node label', exact: true })
    ).toHaveValue(column)
    await page
      .getByRole('button', { name: 'Import graph', exact: true })
      .click()
    await expect(page.locator('#status')).toContainText('Imported 2 nodes')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    for (const select of await page.locator('.mapping select').all()) {
      await select.scrollIntoViewIfNeeded()
      const box = (await select.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
    await page.locator('#copy').click({ trial: true })
  })
}

test('real workspace Trace a path stays inside its graph panel at 768px', async ({
  page
}) => {
  await page.setViewportSize({ width: 768, height: 960 })
  await page.goto('/react/explorer/')
  await page
    .getByRole('link', { name: 'Real workspace showcase', exact: true })
    .click()
  await page
    .getByLabel('Find a component', { exact: true })
    .fill('@graphspotlight/react')
  await page
    .locator('.component-list')
    .getByRole('button', { name: '@graphspotlight/react Package', exact: true })
    .click()
  await page
    .getByRole('button', {
      name: 'Inspect connection to @graphspotlight/engine',
      exact: true
    })
    .click()
  await expect(page.getByLabel('Selection details')).toContainText(
    '@graphspotlight/react declares @graphspotlight/engine'
  )
  await page.getByText('Trace a path', { exact: true }).click()
  await page
    .getByRole('button', { name: 'Show directed path', exact: true })
    .click()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(768)
  const popover = (await page.locator('.path-tools-popover').boundingBox())!
  const graph = (await page.locator('.canvas-panel').boundingBox())!
  expect(popover.x).toBeGreaterThanOrEqual(graph.x)
  expect(popover.x + popover.width).toBeLessThanOrEqual(graph.x + graph.width)
  await page
    .getByRole('combobox', { name: 'Path source', exact: true })
    .click({ trial: true })
  await page
    .getByRole('combobox', { name: 'Path target', exact: true })
    .click({ trial: true })
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
})
