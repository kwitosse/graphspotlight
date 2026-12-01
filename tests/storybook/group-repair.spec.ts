import { expect, test } from '@playwright/test'

test('group-repair scopes a measured repair to released members and preserves sources', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=group-repair--repair-measured-group&viewMode=story'
  )
  const status = page.getByRole('status')
  const read = async () => JSON.parse((await status.textContent()) || '{}')
  await expect(status).toContainText('"action": "ready"')
  const initial = await read()
  expect(initial.groups).toContainEqual(
    expect.objectContaining({
      id: 'backup',
      label: 'Backup',
      parentId: 'billing',
      collapsed: true,
      sourceNodeKeys: ['archive']
    })
  )
  expect(initial.selected).toMatchObject({
    kind: 'group',
    sourceNodeKeys: expect.arrayContaining(['api', 'worker'])
  })
  async function act(name: string, action: string) {
    await page.getByRole('button', { name }).click()
    await expect(status).toContainText('"action": "' + action + '"')
    return read()
  }
  const cancelled = await act('Cancel a queued opening', 'cancel')
  expect(cancelled.status).toBe('cancelled')
  const repaired = await act('Grow the billing card and repair', 'repair')
  expect(repaired).toMatchObject({
    status: 'applied',
    groupIds: ['billing'],
    moved: ['worker'],
    filterVersion: expect.any(Number),
    refreshed: true
  })
  for (const [id, position] of [
    ['api', { x: 0, y: 0 }],
    ['upstream', { x: -240, y: 0 }]
  ]) {
    expect(repaired.positions).toContainEqual({ id, position })
  }
  const worker = repaired.positions.find(
    ({ id }: { id: string }) => id === 'worker'
  ).position
  expect(worker).not.toEqual({ x: 160, y: 0 })
  expect(Math.hypot(worker.x - 160, worker.y)).toBeLessThanOrEqual(100)
  expect(repaired.nodeOrigin).toContainEqual({
    kind: 'source',
    visibleKey: 'api',
    sourceNodeKeys: ['api'],
    sourceEdgeKeys: []
  })
  const routed = await act('Repair routes and labels', 'route')
  expect(routed.routeRepair).toMatchObject({
    name: 'local-artifact-repair',
    measures: 'required',
    referenceZoom: 1,
    routes: 1
  })
  expect(routed.positions).toEqual(repaired.positions)
  const collapsed = await act('Collapse billing group', 'close')
  expect(collapsed.groups).toContainEqual(
    expect.objectContaining({ id: 'billing', collapsed: true })
  )
})

test('group-repair compares directed reductions and hysteretic view revisions', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=group-repair--repair-measured-group&viewMode=story'
  )
  const status = page.getByRole('status')
  await page
    .getByRole('button', { name: 'Compare topology reductions' })
    .click()
  await expect(status).toContainText('"action": "reduce"')
  const result = JSON.parse((await status.textContent()) || '{}')
  expect(result.clusterIds).toContain('cluster:string:billing')
  expect(result.clusteredLinks).toContainEqual({
    id: 'upstream→cluster:string:billing:0',
    source: 'upstream',
    target: 'cluster:string:billing',
    directed: true
  })
  expect(result.collapsedLinks).toContainEqual(
    expect.objectContaining({
      id: 'upstream→summary:string:billing:0',
      attributes: expect.objectContaining({
        from: 'upstream',
        to: 'summary:string:billing',
        directed: true,
        traffic: ['ingress']
      })
    })
  )
  expect(result.detail.mode).toBe('detail')
  expect(result.overview).toMatchObject({
    mode: 'overview',
    collapsedGroupIds: ['billing']
  })
  expect(result.retainedOverview.mode).toBe('overview')
  expect(result.reopened.mode).toBe('detail')
  expect(result.reopened.revision).toBeGreaterThan(result.overview.revision)
  expect(result.unchanged).toBe(true)
})
