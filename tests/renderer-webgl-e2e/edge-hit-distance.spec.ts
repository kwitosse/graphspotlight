import { expect, test } from '@playwright/test'
import type { CanvasGraphRenderer } from '@graphspotlight/renderer'

test('ranks two nearby custom edge strokes in the Canvas consumer', async ({
  page
}) => {
  await page.goto(
    '/performance/renderer-comparison/?nodes=20&density=1&layout=main&renderer=canvas'
  )
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const hits = await page.evaluate(() => {
    const { engine, renderer } = window.__graphoraRendererComparison!
    engine.store.loadGraph({
      nodes: [
        { id: 'a', position: { x: -200, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
        { id: 'c', position: { x: -200, y: 8 } },
        { id: 'd', position: { x: 200, y: 8 } }
      ],
      edges: [
        { id: 'near', source: 'a', target: 'b' },
        { id: 'far', source: 'c', target: 'd' }
      ]
    })
    const view = engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    ;(renderer as CanvasGraphRenderer).setVisuals({
      edge: () => ({
        bounds: () => ({
          minX: 0,
          minY: view.height / 2 - 20,
          maxX: view.width,
          maxY: view.height / 2 + 20
        }),
        draw(context, { geometry }) {
          context.beginPath()
          context.moveTo(geometry.source.x, geometry.source.y)
          context.lineTo(geometry.target.x, geometry.target.y)
          context.stroke()
        },
        hitTest(point, { geometry }) {
          const distance = Math.abs(point.y - geometry.source.y)
          return distance <= 10 ? distance : false
        }
      })
    })
    engine.render()
    return [0, 4, 8].map((dy) => {
      const hit = engine.pick({ x: view.width / 2, y: view.height / 2 + dy })
      return hit?.type === 'edge' ? [hit.edgeId, hit.distance] : null
    })
  })
  expect(hits).toEqual([
    ['near', 0],
    ['far', 4],
    ['far', 0]
  ])
})
