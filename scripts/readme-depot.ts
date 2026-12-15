// Recompute the two routes from the depot demo, including its actual travel times.
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE
} from '@graphspotlight/renderer'
import {
  analyzeNetwork,
  links,
  stations
} from '../apps/storybook/src/recipes/network-outage-model.js'
import {
  mapPalette,
  serviceBackdrop
} from '../examples/gallery/src/commerce-map.js'
import { addServiceMarks } from '../examples/shared/quick-start.js'
import { productMode } from '../examples/shared/product-paint.js'

const paint = mapPalette()
const closed = productMode() === 'dark' ? '#ffbc73' : '#aa490b'
for (const outage of [null, 'sa'] as const) {
  const route = analyzeNetwork(outage).targets.T.route
  if (!route) throw new Error('Missing depot route to T.')
  const panel = document.querySelector<HTMLElement>(
    outage ? '#after' : '#before'
  )!
  panel.querySelector('strong')!.textContent =
    route.nodeIds.join(' → ') + '  ·  ' + route.totalWeight + ' min'
  const host = panel.querySelector<HTMLElement>('.graph')!
  const width = host.clientWidth
  const height = host.clientHeight
  const compact = width < 400
  const renderer = new CanvasGraphRenderer()
  renderer.addLayer(serviceBackdrop())
  addServiceMarks(renderer)
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: stations.map(({ id, position }) => ({
        id,
        label: id,
        position: {
          x: position.x * (compact ? 1 : 1.4),
          y: position.y * (compact ? 0.69 : 1)
        }
      })),
      edges: links.map(({ id, source, target }) => ({
        id,
        source,
        target,
        directed: true,
        attributes:
          id === outage
            ? {
                [GRAPHORA_STYLE_ATTRIBUTE]: {
                  stroke: closed,
                  strokeDash: [5, 5],
                  strokeWidth: 2
                }
              }
            : undefined
      }))
    },
    viewport: createViewport({
      width,
      height,
      center: { x: -2, y: compact ? -8 : -11 }
    }),
    theme: {
      backgroundColor: paint.page,
      node: {
        radius: compact ? 14 : 18,
        fill: '#566687',
        stroke: paint.outline,
        strokeWidth: 2
      },
      edge: {
        stroke: paint.edge,
        strokeWidth: 1.5,
        arrow: { end: true, size: compact ? 8 : 10 }
      },
      label: { visible: false }
    },
    interactionStyles: {
      highlight: {
        node: { fill: '#3455ef', stroke: paint.outline, strokeWidth: 2 },
        edge: { stroke: paint.path, strokeWidth: 3.5 }
      },
      dimmed: { node: { opacity: 1 }, edge: { opacity: 1 } }
    }
  })
  engine.setInteractionState({
    highlightedNodeIds: route.nodeIds,
    highlightedEdgeIds: route.edgeIds
  })
  engine.onLifecycle('render:after', () => {
    host.dataset.ready = 'true'
  })
  engine.mount(host)
}
