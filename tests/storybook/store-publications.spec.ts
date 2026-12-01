import { expect, test } from '@playwright/test'

test('store publications preserves typed event context and diffs through a real inventory import', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=store-publications--replay-inventory&viewMode=story'
  )
  const report = page.getByRole('status')
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await page.getByRole('button', { name: 'Replay inventory import' }).click()
  await expect(report).toContainText('"mode": "lifecycle"')
  const inventory = await data()
  expect(inventory).toMatchObject({
    remaining: 0,
    comparison: [{ id: 'write', previous: 1, current: 2, fields: ['data'] }],
    request: { id: 1, inserted: [30] },
    layout: {
      name: 'pipeline',
      supportsAbort: true,
      links: {
        outgoing: ['write'],
        incoming: ['write'],
        incident: ['write', 'archive']
      },
      positions: [
        { id: 10, position: { x: -80, y: 0 } },
        { id: 20, position: { x: 45, y: 50 } },
        { id: 30, position: { x: 0, y: 100 } }
      ]
    }
  })
  expect(inventory.events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'graph:loaded', nodes: 2, edges: 1 }),
      expect.objectContaining({ type: 'edge:updated', change: 'data' }),
      expect.objectContaining({ type: 'node:positions-updated', moved: [30] }),
      expect.objectContaining({
        type: 'edge:added',
        id: 'temporary',
        key: 'temporary'
      }),
      expect.objectContaining({ type: 'node:position-updated', moved: 40 }),
      expect.objectContaining({ type: 'edge:removed', removed: 'temporary' }),
      expect.objectContaining({ type: 'node:removed', removed: 40 }),
      expect.objectContaining({ type: 'graph:cleared' })
    ])
  )
  await page
    .getByRole('button', { name: 'Reject a missing inventory key' })
    .click()
  await expect(report).toContainText('"mode": "invalid"')
  expect(await data()).toMatchObject({
    error: {
      code: 'INVALID_NODE',
      issues: [expect.objectContaining({ field: 'key' })]
    },
    remaining: 0,
    events: []
  })
})
