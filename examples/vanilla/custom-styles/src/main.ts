import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphora/renderer'

import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')

if (container === null) {
  throw new Error('Missing graph container.')
}

void main()

async function main(): Promise<void> {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'ingest',
          label: 'Ingest',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              fill: '#14b8a6',
              radius: 26,
              label: { fontWeight: '700' }
            }
          }
        },
        {
          id: 'model',
          label: 'Model',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              fill: '#8b5cf6',
              radius: 30
            }
          }
        },
        {
          id: 'report',
          label: 'Report',
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#f59e0b' } }
        }
      ],
      edges: [
        {
          id: 'ingest-model',
          source: 'ingest',
          target: 'model',
          label: 'features',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: '#14b8a6',
              strokeWidth: 3,
              curved: true
            }
          }
        },
        {
          id: 'model-report',
          source: 'model',
          target: 'report',
          label: 'scores',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: '#8b5cf6',
              strokeWidth: 3
            }
          }
        }
      ]
    },
    renderer,
    layout: createCircularLayout({ radius: 130, startAngle: -Math.PI / 2 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#fffaf0',
      node: { fill: '#475569', stroke: '#1f2937', radius: 22 },
      edge: { stroke: '#64748b', arrow: { end: true, size: 10 } },
      label: { fill: '#111827', fontSize: 13 }
    }
  })

  engine.mount(container)
  await engine.runLayout({ fitToView: { padding: 56 } })
}
