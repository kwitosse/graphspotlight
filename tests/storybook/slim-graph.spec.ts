import { expect, test } from '@playwright/test'

test('arranges, draws and selects with the slim component', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=slim-graph--use-slim-graph&viewMode=story'
  )
  const graph = page.getByRole('img', { name: 'Service map' })
  const canvas = graph.locator('canvas')
  await expect(canvas).toBeVisible()
  const selected = page.getByLabel('Selected service')
  await expect(selected).toHaveText('None')
  // Orders links the other two services, so the fit keeps it in the center.
  await graph.click()
  await expect(selected).toHaveText('orders')
})
