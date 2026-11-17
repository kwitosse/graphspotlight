import { expect, test } from '@playwright/test'

test('JSON reconciliation preserves the live canvas and rejects invalid endpoints atomically', async ({
  page
}) => {
  await page.goto('/vanilla/data-roundtrip/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const canvas = page.locator('#graph canvas')
  await canvas.evaluate((element) => {
    element.setAttribute('data-original', 'true')
  })
  const editor = page.locator('#saved-json')
  const graph = JSON.parse(await editor.inputValue())
  graph.nodes[0].label = 'Updated gateway'
  graph.nodes[0].position = { x: 99999, y: 99999 }
  await editor.fill(JSON.stringify(graph))
  await page
    .getByRole('button', { name: 'Reconcile while keeping positions' })
    .click()
  await expect(page.locator('#status')).toContainText('Reconciled: 0 added')
  await expect(canvas).toHaveAttribute('data-original', 'true')
  const valid = await canvas.screenshot()
  graph.edges[0].target = 'missing'
  await editor.fill(JSON.stringify(graph))
  await page
    .getByRole('button', { name: 'Reconcile while keeping positions' })
    .click()
  await expect(page.locator('#status')).toContainText(
    'Reconciliation rejected:'
  )
  expect((await canvas.screenshot()).equals(valid)).toBe(true)
})
