import { expect, test } from '@playwright/test'

test('geographic input handles native local map clicks, bounded results and clusters', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=geo-frame--pick-and-capture&viewMode=story'
  )
  const report = page.getByRole('status')
  const stage = page.getByRole('region', {
    name: 'Mercator survey and graph overlay'
  })
  const canvas = stage.locator('canvas').first()
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await action('Read clickable targets')
  const points = (await data()).result
  await canvas.hover({ position: points.gateway })
  await expect
    .poll(async () => (await data()).mapHover)
    .toMatchObject({ type: 'node', nodeId: 'gateway' })
  await canvas.click({ position: points.gateway })
  await expect
    .poll(async () => (await data()).mapInput)
    .toMatchObject({
      kind: 'node',
      event: 'click',
      extra: { nodeId: 'gateway', data: 'Port operations' }
    })
  await canvas.click({ position: points.edge })
  await expect
    .poll(async () => (await data()).mapInput)
    .toMatchObject({
      kind: 'edge',
      extra: { edgeId: 'traffic', data: 'Hourly transfer' }
    })
  await canvas.click({ position: points.background })
  await expect
    .poll(async () => (await data()).mapInput)
    .toMatchObject({ kind: 'canvas' })
  await action('Focus result in the overlay')
  await expect
    .poll(async () => (await data()).mapFocus)
    .toMatchObject({ type: 'node', nodeId: 'storage' })
  await action('Search geographic results')
  await expect(report).toContainText('bounded geographic results')
  await expect(report).toContainText('traffic')
  await expect(report).toContainText('Gateway')
  await action('Activate storage result')
  expect((await data()).mapActivation).toMatchObject({
    target: { type: 'node', nodeId: 'storage' },
    origin: 'companion'
  })
  expect((await data()).mapSelection.selectedNodeIds).toEqual(['storage'])

  await action('Cluster surveyed points')
  await expect
    .poll(async () => (await data()).state.clusters)
    .toEqual([
      expect.objectContaining({
        count: 2,
        memberKeys: ['gateway', 'storage'],
        members: ['gateway', 'storage'],
        spiderfied: false,
        bounds: expect.objectContaining({ west: 9.4, east: 10.7 })
      })
    ])
  await action('Read clickable targets')
  const cluster = (await data()).result.cluster
  expect(cluster).toBeTruthy()
  await canvas.click({ position: cluster })
  await expect
    .poll(async () => (await data()).mapInput)
    .toMatchObject({
      kind: 'cluster',
      extra: { count: 2, memberKeys: ['gateway', 'storage'] }
    })

  await action('Fit cluster members')
  await expect(report).toContainText('"action": "fit cluster members"')
  await action('Capture with explicit credit')
  await expect(report).toContainText('"action": "captured composite"')
  expect((await data()).result.png).toBe(true)
  expect((await data()).result.attribution).toEqual([
    'Local survey and public service graph'
  ])
  await action('Test selection callback error')
  await expect(report).toContainText('Geographic input callback failed.')
})

test('geographic bookmarks preserve scope and retire obsolete work', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=geo-frame--pick-and-capture&viewMode=story'
  )
  const report = page.getByRole('status')
  await page
    .getByText('Camera bookmarks and graph ownership', { exact: true })
    .click()
  const data = async () => JSON.parse((await report.textContent()) || '{}')
  const action = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  await action('Switch to topology')
  expect((await data()).result).toMatchObject({
    mode: 'topology',
    ready: false,
    sourceVersion: 1
  })
  await action('Read saved camera')
  expect((await data()).result).toBeNull()
  await action('Switch to geography')
  await expect.poll(async () => (await data()).state.status).toBe('ready')
  await action('Reset geographic camera')
  await expect.poll(async () => (await data()).state.status).toBe('ready')
  expect((await data()).result).toMatchObject({
    mode: 'geo',
    sourceVersion: 1,
    ready: expect.any(Boolean)
  })
  await action('Read saved camera')
  expect((await data()).result).toMatchObject({
    version: 1,
    mode: 'geo',
    codec: 'survey-camera',
    sourceScopeId: 'service-survey',
    providerId: 'local-mercator',
    styleId: 'survey-day',
    bindingId: 'survey-positions',
    camera: {
      center: { longitude: 10.02, latitude: 53.52 },
      zoom: 7,
      padding: { top: 2, right: 4, bottom: 6, left: 8 }
    }
  })
  await action('Try a different anchor binding')
  expect((await data()).result).toMatchObject({
    rejected: true,
    kind: 'unsupported'
  })
  await expect.poll(async () => (await data()).state.status).toBe('ready')
  await action('Change the source while work is queued')
  expect((await data()).result).toEqual({
    before: true,
    aborted: true,
    mayPublish: false,
    retired: false
  })
  await action('Limit to two source anchors')
  expect((await data()).result).toMatchObject({ kind: 'limit' })
  await action('Inspect admitted anchors')
  expect((await data()).result).toEqual(
    expect.arrayContaining([
      { key: 'storage', location: [10.7, 53.48] },
      { key: 'pending', reason: 'anchor-absent', status: 'missing' },
      { key: 'polar', latitude: 89, reason: 'mercator-latitude' }
    ])
  )
  await expect.poll(async () => (await data()).state.status).toBe('ready')
  await action('Try an unsupported camera version')
  expect((await data()).result).toMatchObject({ kind: 'unsupported' })
})
