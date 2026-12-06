import { expect, test } from '@playwright/test'

test('layout-guidance compares identical seeded inputs and resets every control', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=layout-guidance--compare-shape-presets'
  )
  const shape = page.getByRole('combobox', { name: 'Fixture shape' })
  const seed = page.getByRole('combobox', { name: 'Fixture seed' })
  const preview = page.getByRole('combobox', { name: 'Preview layout' })
  const canvas = page
    .getByRole('region', { name: 'Layout preview' })
    .locator('canvas')
  const metrics = page.getByRole('table', { name: 'Layout comparison' })
  const data = page.getByLabel('Comparison data')
  await expect(canvas).toBeVisible()
  await expect(
    metrics.getByRole('columnheader', { name: 'Overlaps / 36' })
  ).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Rooted radial')
  await page.getByText('Seeded input and coordinates', { exact: true }).click()
  const initial = await data.textContent()
  const read = async () => JSON.parse((await data.textContent())!)
  await preview.selectOption('long')
  await expect(canvas).toHaveCount(1)
  expect(await data.textContent()).toBe(initial)
  await shape.focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('status')).toContainText('Top-to-bottom tree')
  await expect(
    metrics.getByRole('row', { name: /^Top-to-bottom tree/ })
  ).toBeVisible()
  expect((await read()).graph.nodes).toEqual(JSON.parse(initial!).graph.nodes)
  await seed.selectOption('82')
  await shape.selectOption('cycle')
  await expect(page.getByRole('status')).toContainText('Single concentric ring')
  const cycle = await data.textContent()
  expect((await read()).graph.edges).toHaveLength(9)
  await preview.selectOption('start')
  await expect(canvas).toHaveCount(1)
  expect(await data.textContent()).toBe(cycle)

  const reset = page.getByRole('button', { name: 'Reset comparison' })
  await reset.focus()
  await page.keyboard.press('Space')
  await expect(shape).toHaveValue('star')
  await expect(seed).toHaveValue('20260910')
  await expect(preview).toHaveValue('preset')
  await expect(reset).toBeFocused()
  expect(await data.textContent()).toBe(initial)
  await shape.selectOption('cycle')
  await seed.selectOption('82')
  expect(await data.textContent()).toBe(cycle)
  await page.setViewportSize({ width: 375, height: 820 })
  const bounds = await metrics.boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375)
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'compareGuidance'
  )
})
