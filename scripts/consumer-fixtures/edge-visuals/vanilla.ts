import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createEdgeOverlayLayer,
  createViewport
} from '@graphspotlight/renderer'
import {
  expose,
  graph,
  inspect,
  selectedEdge,
  select,
  theme,
  visuals,
  type LinkData
} from './shared'

const host = document.querySelector<HTMLDivElement>('#graph')!
const renderer = new CanvasGraphRenderer({ visuals })
renderer.addLayer(
  createEdgeOverlayLayer<unknown, LinkData>({
    id: 'svg-stroke',
    overlay: {
      kind: 'svg',
      mount(group, context) {
        const path = group.ownerDocument.createElementNS(
          group.namespaceURI,
          'path'
        )
        path.setAttribute('data-probe', String(context.edge.id))
        path.setAttribute('fill', 'none')
        path.setAttribute('stroke', '#db2777')
        path.setAttribute('stroke-width', '4')
        path.setAttribute('stroke-dasharray', '10 5')
        group.append(path)
        path.setAttribute('d', context.path)
        return { update: (next) => path.setAttribute('d', next.path) }
      }
    },
    override: (edge) => (edge.id === 'alternate' ? undefined : null)
  })
)
renderer.addLayer(
  createEdgeOverlayLayer<unknown, LinkData>({
    id: 'edge-action',
    overlay: {
      kind: 'html',
      anchor: 0.65,
      mount(element, { edge, path, signal }) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = `Open ${edge.id} details`
        button.dataset.path = path
        button.addEventListener('click', () => inspect(edge.id, button), {
          signal
        })
        element.appendChild(button)
        return {
          update: (next) => {
            button.dataset.path = next.path
          }
        }
      }
    },
    override: (edge) => (edge.id === selectedEdge() ? undefined : null),
    focusFallback: () => document.querySelector('#fallback')
  })
)
const engine = createGraphEngine({
  graph,
  renderer,
  theme,
  viewport: createViewport({
    width: host.clientWidth,
    height: host.clientHeight
  })
})
engine.mount(host)
const detach = attachGraphInput(host, engine, renderer, {
  onClick: (pick) => {
    if (pick?.type === 'edge') select(pick.edgeId, renderer)
  }
})
expose(engine, renderer, () => {
  detach()
  engine.destroy()
})
