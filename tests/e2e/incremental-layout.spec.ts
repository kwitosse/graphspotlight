import { expect, test } from '@playwright/test'

test('local refinement after expanding preserves pinned services and updates actual Canvas', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  const canvas = graph.locator('canvas')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  await page
    .getByRole('button', { name: 'Collapse frontend', exact: true })
    .click()
  await page
    .getByRole('button', {
      name: 'Arrange Frontend and keep Web in place',
      exact: true
    })
    .click()
  await expect(page.locator('#status')).toContainText('Expand groups')
  await page.getByRole('button', { name: 'Expand groups', exact: true }).click()
  const before = JSON.parse(
    (await graph.getAttribute('data-node-positions'))!
  ) as Array<{ id: string; position: { x: number; y: number } }>
  const pixels = await canvas.evaluate((c) =>
    (c as HTMLCanvasElement).toDataURL()
  )
  await page
    .getByRole('button', {
      name: 'Arrange Frontend and keep Web in place',
      exact: true
    })
    .click()
  await expect(graph).toHaveAttribute('data-local-layout', 'complete')
  const after = JSON.parse(
    (await graph.getAttribute('data-node-positions'))!
  ) as typeof before
  for (const id of ['web', 'api'])
    expect(after.find((node) => node.id === id)?.position).toEqual(
      before.find((node) => node.id === id)?.position
    )
  expect(after.find((node) => node.id === 'docs')?.position).not.toEqual(
    before.find((node) => node.id === 'docs')?.position
  )
  await expect
    .poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL()))
    .not.toBe(pixels)
  expect(errors).toEqual([])
})
