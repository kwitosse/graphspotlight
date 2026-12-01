import { expect, test } from '@playwright/test'

test('subgraph editing remaps internal links and records a single undo transaction', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=subgraph-edit-history--replay-clipboard&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await action('Reject external links')
  expect((await data()).result.reason).toBe('external-edges')
  await action('Try a foreign clipboard')
  expect((await data()).result.accepted).toBe(false)
  await action('Duplicate API and cache')
  const pasted = await data()
  expect(pasted.result).toMatchObject({
    clipboard: {
      format: 'graphora-subgraph',
      version: 1,
      internalLinks: ['read'],
      droppedEdgeCount: 1
    },
    transactionLabel: 'Duplicate API and cache',
    addedEdgeIds: { read: 'read-copy' },
    entry: {
      label: 'Duplicate API and cache',
      nodes: [
        { id: 'api-copy', created: true },
        { id: 'cache-copy', created: true }
      ],
      edges: [{ id: 'read-copy', created: true }]
    }
  })
  expect(pasted.nodes).toContainEqual({
    id: 'api-copy',
    position: { x: -40, y: 60 }
  })
  expect(pasted.edges).toContainEqual({
    id: 'read-copy',
    source: 'api-copy',
    target: 'cache-copy'
  })
  await action('Undo duplication')
  expect((await data()).nodes).toHaveLength(3)
  await action('Redo duplication')
  expect((await data()).nodes).toEqual(pasted.nodes)
  await action('Clear history')
  await action('Undo duplication')
  expect(await data()).toMatchObject({
    history: { canUndo: false },
    result: { reason: 'empty' }
  })
  expect((await data()).nodes).toEqual(pasted.nodes)
})
