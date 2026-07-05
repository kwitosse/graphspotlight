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
          id: 'api',
          label: 'API',
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#0ea5e9' } }
        },
        {
          id: 'worker',
          label: 'Worker',
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#22c55e' } }
        },
        {
          id: 'database',
          label: 'Database',
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#f97316' } }
        },
        { id: 'queue', label: 'Queue' }
      ],
      edges: [
        {
          id: 'api-worker',
          source: 'api',
          target: 'worker',
          label: 'dispatches'
        },
        {
          id: 'worker-db',
          source: 'worker',
          target: 'database',
          label: 'writes'
        },
        { id: 'api-queue', source: 'api', target: 'queue', label: 'enqueues' },
        {
          id: 'queue-worker',
          source: 'queue',
          target: 'worker',
          label: 'feeds'
        }
      ]
    },
    renderer,
    layout: createCircularLayout({ radius: 120 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 22 },
      edge: { stroke: '#64748b', strokeWidth: 2 },
      label: { fontSize: 13 }
    }
  })

  engine.mount(container)
  await engine.runLayout({ fitToView: { padding: 56 } })
}
