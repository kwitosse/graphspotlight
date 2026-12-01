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
      extra: { nodeId: 'gateway' }
    })
  await canvas.click({ position: points.edge })
  await expect
    .poll(async () => (await data()).mapInput)
    .toMatchObject({ kind: 'edge', extra: { edgeId: 'traffic' } })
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

  await action('Cluster surveyed points')
  await expect
    .poll(async () => (await data()).state.clusters)
    .toEqual([
      expect.objectContaining({
        count: 2,
        memberKeys: ['gateway', 'storage'],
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

  await action('Capture with explicit credit')
  await expect(report).toContainText('"action": "captured composite"')
  expect((await data()).result.attribution).toEqual([
    'Local survey and public service graph'
  ])
})
