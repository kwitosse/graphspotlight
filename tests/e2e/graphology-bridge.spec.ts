import { expect, test } from '@playwright/test'

test('real Graphology changes adopt only on explicit pull and exported consumer edits stay isolated', async ({
  page
}) => {
  await page.goto('/vanilla/data-roundtrip/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const status = page.locator('#graphology-status')
  await expect(status).toHaveAttribute('data-source-nodes', '3')
  const version = Number(await status.getAttribute('data-target-version'))
  await page
    .getByRole('button', { name: 'Change Graphology records', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-source-nodes', '2')
  await expect(status).toHaveAttribute('data-target-nodes', '3')
  await expect(status).toHaveAttribute('data-target-version', String(version))
  await page
    .getByRole('button', { name: 'Pull Graphology snapshot', exact: true })
    .click()
  await expect(status).toContainText('applied; committed: true')
  await expect(status).toHaveAttribute('data-target-nodes', '2')
  await expect(status).toHaveAttribute(
    'data-target-version',
    String(version + 1)
  )
  await expect(status).toHaveAttribute('data-camera-preserved', 'true')
  const applied = JSON.parse((await status.getAttribute('data-report'))!)
  expect(applied.reconciliation.removedNodeIds).toContain('catalog')
  expect(applied.reconciliation.updatedEdgeIds.length).toBeGreaterThan(0)
  await page
    .getByRole('button', { name: 'Pull Graphology snapshot', exact: true })
    .click()
  await expect(status).toContainText('unchanged; committed: false')
  await expect(status).toHaveAttribute(
    'data-target-version',
    String(version + 1)
  )
  await page
    .getByRole('button', {
      name: 'Export editable Graphology consumer',
      exact: true
    })
    .click()
  await expect(status).toHaveAttribute('data-consumer-isolated', 'true')
  const exported = JSON.parse(
    (await status.getAttribute('data-export-report'))!
  )
  expect(exported.nodeDataOmitted).toBe(2)
  expect(exported.edgeDataOmitted).toBe(1)
  await expect(status).toHaveAttribute(
    'data-target-version',
    String(version + 1)
  )
})
