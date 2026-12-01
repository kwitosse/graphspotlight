import { expect, test } from '@playwright/test'

test('region proposal releases captured geometry and expires at a new source revision', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=camera-region--bound-camera-and-pick&viewMode=story'
  )
  const report = page.getByRole('status')
  const read = async () => JSON.parse((await report.textContent()) || '{}')
  await page.getByRole('button', { name: 'Query left half' }).click()
  await expect(report).toContainText('"proposalId": 1')
  expect((await read()).previousSelection).toEqual(['store'])
  expect((await read()).hits.checks).toBeGreaterThan(0)
  await page
    .getByRole('button', { name: 'Retire a proposal on source change' })
    .click()
  await expect(report).toContainText('"operation": "retire selection"')
  expect(await read()).toMatchObject({
    proposal: { kind: 'region', proposalId: 2 },
    current: false,
    retainedGeometry: false,
    unchangedSelection: true,
    invalidated: expect.any(String)
  })
})

test('camera controls convert actual screen gestures to graph positions', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=camera-region--bound-camera-and-pick&viewMode=story'
  )
  const report = page.getByRole('status')
  const read = async () => JSON.parse((await report.textContent()) || '{}')
  await page
    .getByRole('button', { name: 'Nudge API via graph controls' })
    .click()
  await expect(report).toContainText('"operation": "nudge service"')
  const nudge = await read()
  expect(nudge.previous.delta).toEqual({ x: 0, y: 0 })
  expect(nudge.movement).toMatchObject({
    pointerId: 'accessible-nudge',
    startNodePosition: { x: -100, y: 0 },
    delta: { x: 28, y: 14 },
    viewportZoom: 1
  })
  expect(nudge.currentPosition).toEqual({ x: -72, y: 14 })
  await page
    .getByRole('button', { name: 'Pan and zoom via graph controls' })
    .click()
  await expect(report).toContainText('"operation": "pan and zoom"')
  const camera = await read()
  expect(camera.intent.startViewport.center).toEqual(camera.beforePan)
  expect(camera.afterPan.x).toBe(camera.beforePan.x - 32)
  expect(camera.result.zoom).toBeGreaterThan(camera.startingZoom)
})
