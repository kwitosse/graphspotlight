import { expect, test } from '@playwright/test'

test('nested groups collapse, pick source provenance, filter and restore rendered nodes', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph'),
    canvas = graph.locator('canvas')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  const initial = await canvas.evaluate((c) =>
    (c as HTMLCanvasElement).toDataURL()
  )
  const version = await graph.getAttribute('data-source-version')
  await page
    .getByRole('button', { name: 'Collapse frontend', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  await expect(page.locator('#status')).toContainText('call (1): web-api')
  await expect(page.locator('#status')).toContainText(
    'message (1): docs-api-message'
  )
  await expect
    .poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL()))
    .not.toBe(initial)
  await page
    .getByRole('button', { name: 'Collapse organization', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-node-ids', /organization/)
  await page.getByRole('button', { name: 'Frontend only', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '1')
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  // Both frontend members share their initial centroid; use the example's
  // published picked-group point rather than the former source-node point.
  const point = await graph.evaluate((e) => ({
    x: Number((e as HTMLElement).dataset.groupX),
    y: Number((e as HTMLElement).dataset.groupY)
  }))
  await page.mouse.click(box!.x + point.x, box!.y + point.y)
  await expect(graph).toHaveAttribute('data-picked-source-keys', 'web, docs')
  await page.getByRole('button', { name: 'Expand groups', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-node-ids', 'web,docs')
  await expect(graph).toHaveAttribute('data-source-version', version!)
  await page.getByRole('button', { name: 'All active', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '3')
  expect(errors).toEqual([])
})
