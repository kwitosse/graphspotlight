import { expect, test } from '@playwright/test'

test('Angular binding observes real inputs, graph events and recoverable errors', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=integration-demos--angular-basic&viewMode=story'
  )
  const graph = page.frameLocator('iframe.catalog-frame')
  const surface = graph.getByRole('region', {
    name: 'Angular service graph',
    exact: true
  })
  const detect = (name: string) =>
    graph.locator('output[aria-label="' + name + '"]')
  await expect(surface.locator('canvas')).toBeVisible()
  await expect(detect('Binding readiness')).toHaveText('Ready')
  await graph.getByRole('button', { name: 'Inspect bound inputs' }).click()
  await expect(detect('Bound inputs')).toHaveText(
    'Angular service graph, 2 nodes, layout configured, tooltip, neighbors, cursor, wheel: zoom'
  )

  await graph.getByRole('button', { name: 'Inspect Angular ownership' }).click()
  await expect(detect('Angular ownership')).toHaveText(
    'graphspotlight-graph · standalone · compiled graph mounted · 3 compiled building blocks · direct construction requires Angular injection'
  )

  const childFrame = await page.locator('iframe.catalog-frame').elementHandle()
  const content = await childFrame?.contentFrame()
  if (!content) throw new Error('The Angular preview is unavailable.')
  const point = await content.evaluate(() => {
    const runtime = (
      window as Window & {
        graphspotlightExample?: import('@graphspotlight/engine').GraphEngine
      }
    ).graphspotlightExample
    const node = runtime?.store.getNode('api')?.position
    const camera = runtime?.getViewport()
    if (!node || !camera) return null
    return {
      x: camera.width / 2 + (node.x - camera.center.x) * camera.zoom,
      y: camera.height / 2 + (node.y - camera.center.y) * camera.zoom
    }
  })
  if (!point) throw new Error('Angular has not reported its ready graph.')
  await surface.locator('canvas').click({ position: point })
  await expect(detect('Selection')).toHaveText('api')
  const previousZoom = await detect('Viewport zoom').textContent()
  await surface.locator('canvas').hover()
  await page.mouse.wheel(0, -150)
  await expect(detect('Viewport zoom')).not.toHaveText(previousZoom ?? '1.00')

  await graph.getByRole('button', { name: 'Add queue' }).click()
  await graph.getByRole('button', { name: 'Inspect bound inputs' }).click()
  await expect(detect('Bound inputs')).toContainText('3 nodes')
  await expect(detect('Graph event')).toHaveText(/graph:/)
  await graph.getByRole('button', { name: 'Reject an invalid graph' }).click()
  await expect(graph.getByRole('alert')).toContainText(
    'duplicates existing node id'
  )
  await graph.getByRole('button', { name: 'Add queue' }).click()
  await expect(graph.getByRole('alert')).toHaveCount(0)
  await expect(surface.locator('canvas')).toBeVisible()
})
