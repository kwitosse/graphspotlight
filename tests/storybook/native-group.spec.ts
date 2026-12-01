import { expect, test } from '@playwright/test'

test('native group movement publishes a shared delta and ends the SDK session', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=pointer-policy--inspect-gestures&viewMode=story'
  )
  const status = page.getByRole('status')
  const surface = page.getByRole('region', { name: 'Pointer policy graph' })
  await page
    .getByRole('button', { name: 'Select both services', exact: true })
    .click()
  const data = async () => JSON.parse((await status.textContent()) || '{}')
  const before = await data()
  await surface.scrollIntoViewIfNeeded()
  const bounds = await surface.boundingBox()
  if (!bounds) throw new Error('Expected a visible pointer surface.')
  const x = bounds.x + before.viewport.width / 2 - 92
  const y = bounds.y + before.viewport.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 32, y + 12, { steps: 4 })
  await page.mouse.up()
  const state = await data()
  expect(state.events).toContainEqual(
    expect.objectContaining({
      type: 'group accepted',
      payload: { maxDragNodes: 6, maxDragSelectionIds: 6, maxDragViewNodes: 24 }
    })
  )
  const moved = state.events.findLast(
    ({ type }: { type: string }) => type === 'group moved'
  ).payload
  expect(moved.delta.x).toBeCloseTo(32, 0)
  expect(moved.delta.y).toBeCloseTo(12, 0)
  expect(moved.members).toContainEqual(
    expect.objectContaining({
      id: 'gateway',
      initialPosition: { x: -92, y: 0 },
      position: { x: -60, y: 12 }
    })
  )
  expect(state.events).toContainEqual(
    expect.objectContaining({ type: 'group ended' })
  )
  await surface
    .locator('canvas')
    .first()
    .dblclick({ position: { x: 30, y: 205 } })
  await expect(status).toContainText('"type": "camera animation"')
  await expect
    .poll(async () => (await data()).viewport.zoom)
    .toBeGreaterThan(1.3)
})
