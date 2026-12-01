import { expect, test } from '@playwright/test'

test('rendered-footprints compares visible body and label geometry', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=rendered-footprints--measure-canvas&viewMode=story'
  )
  const report = page.getByRole('status')
  const read = async () => JSON.parse((await report.textContent()) || '{}')
  const action = (name: string) => page.getByRole('button', { name }).click()
  await expect(report).toContainText('"action": "inspect"')
  const base = await read()
  expect(base).toMatchObject({
    measuredBody: 'rectangle',
    parallelEdges: 'symmetric',
    startMarker: 'circle',
    pickedLabel: { text: 'Gateway', center: expect.any(Object) }
  })
  expect(base.markers.length).toBeGreaterThan(0)
  expect(base.markers[0].maxX).toBeGreaterThan(base.markers[0].minX)
  expect(base.markers[0].maxY).toBeGreaterThan(base.markers[0].minY)
  expect(base.drawingBounds.maxX - base.drawingBounds.minX).toBe(32)
  expect(base.selectionBounds.maxX - base.selectionBounds.minX).toBe(20)
  expect(base.placement).toContainEqual(
    expect.objectContaining({
      ownerId: 'writes',
      ownerType: 'edge',
      status: 'placed'
    })
  )
  await action('Move a label around an obstacle')
  const moved = await read()
  expect(moved.obstacle).toBeTruthy()
  const before = base.placement.find(
    ({ ownerId }: { ownerId: string }) => ownerId === 'gateway'
  )
  expect(
    moved.placement.find(
      ({ ownerId }: { ownerId: string }) => ownerId === 'gateway'
    ).bounds
  ).not.toEqual(before.bounds)
  await action('Hide edge labels in the placement report')
  expect((await read()).placement).toContainEqual(
    expect.objectContaining({ ownerId: 'writes', status: 'hidden' })
  )
  await action('Fit bodies and measured label extents')
  expect((await read()).viewport.zoom).toBeGreaterThan(base.viewport.zoom)
})
