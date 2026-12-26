import { expect, test } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from '../e2e/support/clipboard.js'

test('edge split previews a directed port path, rejects, commits and restores in one step', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(context)
  await page.goto(
    '/storybook/iframe.html?id=edge-split--insert-node&viewMode=story'
  )
  await expect(
    page
      .getByRole('region', { name: 'Delivery graph' })
      .locator('canvas')
      .first()
  ).toBeVisible()
  const status = page.getByRole('status', { name: 'Edge split state' })
  const report = async () => JSON.parse(await status.innerText())
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()

  await expect(status).not.toBeEmpty()
  const initial = await report()
  await click('Preview split')
  const preview = await report()
  expect(preview).toMatchObject({
    nodes: initial.nodes,
    edges: initial.edges,
    version: initial.version,
    batches: 0,
    undoCount: 0
  })
  expect(
    preview.proposal.operations.map(({ type }: { type: string }) => type)
  ).toEqual(['remove-edge', 'add-node', 'add-edge', 'add-edge'])
  await click('Reject proposal')
  expect(await report()).toMatchObject({
    message: 'Proposal rejected.',
    edges: initial.edges,
    version: initial.version,
    batches: 0,
    undoCount: 0
  })

  await click('Preview split')
  await click('Simulate host update')
  const updated = await report()
  await click('Accept proposal')
  expect(await report()).toMatchObject({
    result: { ok: false, reason: 'stale' },
    edges: initial.edges,
    version: updated.version,
    batches: 0,
    undoCount: 0
  })

  await click('Preview split')
  await click('Accept proposal')
  const split = await report()
  expect(split).toMatchObject({
    nodes: ['gateway', 'archive', 'relay'],
    batches: 1,
    undoCount: 1,
    edges: [
      initial.edges[0],
      {
        id: 'to-relay',
        source: 'gateway',
        target: 'relay',
        directed: true,
        ports: { source: 'send', target: 'in' },
        service: 'express'
      },
      {
        id: 'to-archive',
        source: 'relay',
        target: 'archive',
        directed: true,
        ports: { source: 'out', target: 'receive' }
      }
    ]
  })
  expect(split.edges[2].service).toBeUndefined()
  await click('Undo split')
  expect(await report()).toMatchObject({
    nodes: initial.nodes,
    edges: initial.edges,
    batches: 2,
    undoCount: 0,
    redoCount: 1
  })
  await click('Redo split')
  expect(await report()).toMatchObject({
    nodes: split.nodes,
    edges: split.edges,
    batches: 3,
    undoCount: 1,
    redoCount: 0
  })

  await page.getByText('Copyable example', { exact: true }).click()
  await click('Copy code')
  await expect(page.getByText('Copied.', { exact: true })).toBeVisible()
  const copied = await readClipboard(page, browserName)
  expect(copied).toContain('planEdgeSplit(store, request, { ports })')
  expect(copied).toContain('history.commitEdgeSplit(pending)')
})
