import { expect, test } from '@playwright/test'

test('layout-placement-matrix compares each task and resets to the same input and result', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=layout-workbench--compare-placement-variants'
  )
  const matrix = page.getByRole('table', { name: 'Layout comparison matrix' })
  const output = page.getByRole('table', {
    name: 'Input services and output positions'
  })
  const button = (name: string) => matrix.getByRole('button', { name })
  const readout = page.getByLabel('Layout comparison data')
  await page
    .getByText('Input, options and full coordinates', { exact: true })
    .click()
  await expect(button('Use role-specific ranks')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(output.getByRole('row', { name: /^audit/ })).toContainText(
    'Rank 2'
  )
  const initial = await readout.textContent()
  const fixture = JSON.parse(initial!).fixture

  await button('Infer ranks from dependencies').click()
  await expect(output.getByRole('row', { name: /^audit/ })).not.toContainText(
    'Rank 2'
  )
  await button('Store, left to right').click()
  await expect(output.getByRole('row', { name: /^store/ })).toContainText(
    'Depth 0'
  )
  await button('Gateway, left to right').click()
  await expect(output.getByRole('row', { name: /^gateway/ })).toContainText(
    'Depth 0'
  )
  await expect(readout).toContainText('"direction": "LR"')
  await button('Pack sibling contours').click()
  await expect(page.getByRole('status')).toContainText(
    'Same positions as the baseline'
  )
  await button('Group by concentric rings').click()
  await expect(output.getByRole('row', { name: /^audit/ })).toContainText(
    'Ring 1'
  )
  expect(JSON.parse((await readout.textContent())!).fixture).toEqual(fixture)

  await page.getByRole('button', { name: 'Reset comparison' }).click()
  await expect(button('Use role-specific ranks')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(await readout.textContent()).toBe(initial)
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'comparePlacementVariants'
  )
})
