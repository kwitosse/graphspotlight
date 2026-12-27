import { expect, test } from '@playwright/test'

test('follows the steps and the direction, and shows everything again', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--neighborhood&viewMode=story'
  )
  const nodes = page
    .getByRole('listbox', { name: 'Nodes and edges' })
    .getByRole('option')
  // 5 nodes and 5 edges around the orders.
  const start = await nodes.count()
  const steps = page.getByLabel('Steps')
  await expect(nodes.filter({ hasText: 'Shop database' })).toHaveCount(0)
  await steps.press('ArrowRight')
  await expect(nodes.filter({ hasText: 'Shop database' })).not.toHaveCount(0)
  expect(await nodes.count()).toBeGreaterThan(start)

  await page.getByLabel('Direction').selectOption('What needs it')
  await expect(nodes.filter({ hasText: 'Shop database' })).toHaveCount(0)
  await page.getByLabel('Direction').selectOption('What it needs')
  await expect(nodes.filter({ hasText: 'Sales report' })).toHaveCount(0)
  await expect(nodes.filter({ hasText: 'Shop database' })).not.toHaveCount(0)

  // Faded items stay in the graph.
  await page.getByLabel('Fade the rest').check()
  await expect(nodes.filter({ hasText: 'Sales report' })).not.toHaveCount(0)
  await page.getByLabel('Fade the rest').uncheck()
  await expect(nodes.filter({ hasText: 'Sales report' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Show everything' }).click()
  await expect(nodes.filter({ hasText: 'Sales report' })).not.toHaveCount(0)
  expect(errors).toEqual([])
})
