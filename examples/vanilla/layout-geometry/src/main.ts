import { createGraphEngine } from '@graphora/engine'
import { createHierarchicalLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphora/renderer'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#layout-status')!
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph: {
    nodes: [
      {
        id: 'gateway',
        label: 'Gateway',
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            shape: 'circle',
            radius: 48,
            fill: '#0f766e'
          }
        }
      },
      {
        id: 'identity',
        label: 'Identity',
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            shape: 'square',
            radius: 28,
            fill: '#2563eb'
          }
        }
      },
      {
        id: 'payments',
        label: 'Payments',
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            shape: 'diamond',
            radius: 40,
            fill: '#7c3aed'
          }
        }
      },
      {
        id: 'audit',
        label: 'Audit',
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            shape: 'rounded-rect',
            radius: 18,
            fill: '#d97706'
          }
        }
      }
    ],
    edges: [
      { source: 'gateway', target: 'identity', directed: true },
      { source: 'gateway', target: 'payments', directed: true },
      { source: 'identity', target: 'audit', directed: true },
      { source: 'payments', target: 'audit', directed: true }
    ]
  },
  layout: createHierarchicalLayout({
    direction: 'LR',
    rankSpacing: 72,
    nodeSpacing: 36
  }),
  renderer,
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: { node: { strokeWidth: 2 }, edge: { strokeWidth: 2 } }
})

const geometry = engine.createLayoutGeometry({ padding: 10 })
engine.setLayoutGeometry(geometry)
engine.mount(container)

void engine
  .runLayout({ fitToView: { padding: 72 } })
  .then(() => {
    const positions = new Map(
      engine.snapshot().nodes.map((node) => [node.key, node.position!])
    )
    let overlaps = 0
    for (let first = 0; first < geometry.nodes.length; first += 1) {
      for (
        let second = first + 1;
        second < geometry.nodes.length;
        second += 1
      ) {
        const a = geometry.nodes[first]
        const b = geometry.nodes[second]
        const ap = positions.get(a.key)!
        const bp = positions.get(b.key)!
        const separated =
          ap.x + a.size.width / 2 + a.padding.right <=
            bp.x - b.size.width / 2 - b.padding.left ||
          bp.x + b.size.width / 2 + b.padding.right <=
            ap.x - a.size.width / 2 - a.padding.left ||
          ap.y + a.size.height / 2 + a.padding.bottom <=
            bp.y - b.size.height / 2 - b.padding.top ||
          bp.y + b.size.height / 2 + b.padding.bottom <=
            ap.y - a.size.height / 2 - a.padding.top
        if (!separated) overlaps += 1
      }
    }
    status.textContent = `Measured boxes: ${geometry.nodes.length} · overlaps: ${overlaps}`
    status.dataset.ready = 'true'
  })
  .catch((error: unknown) => {
    status.textContent = error instanceof Error ? error.message : String(error)
    status.dataset.ready = 'error'
  })
