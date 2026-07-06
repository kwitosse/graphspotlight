import { createGraphEngine } from '@graphora/engine'
import { createForceLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  type ScreenPoint
} from '@graphora/renderer'

import { createPerformanceSmokeGraph } from './fixture'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')
const status = document.querySelector<HTMLSpanElement>('#status')
const fitButton = document.querySelector<HTMLButtonElement>('#fit')

if (container === null || status === null || fitButton === null) {
  throw new Error('Missing performance smoke example elements.')
}

void main()

async function main(): Promise<void> {
  const graph = createPerformanceSmokeGraph()
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    layout: createForceLayout({
      iterations: 90,
      linkDistance: 42,
      chargeStrength: -70,
      collisionRadius: 10,
      centerStrength: 0.06,
      seed: 82
    }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 5, strokeWidth: 0.8 },
      edge: { strokeWidth: 0.8 },
      label: { fontSize: 9 }
    },
    interactionStyles: {
      hover: { node: { stroke: '#0f172a', strokeWidth: 2 } },
      selection: { node: { stroke: '#f59e0b', strokeWidth: 3 } }
    }
  })

  engine.mount(container)

  const layoutStart = performance.now()
  const layout = await engine.runLayout({ fitToView: { padding: 72 } })
  const layoutMs = Math.round(performance.now() - layoutStart)
  updateStatus(
    `Rendered ${String(graph.nodes.length)} nodes and ${String(graph.edges.length)} edges; layout applied to ${String(layout.appliedNodeCount)} nodes in about ${String(layoutMs)} ms.`
  )

  fitButton.addEventListener('click', async () => {
    await engine.runLayout({ fitToView: { padding: 72 } })
    updateStatus('Refit complete; click a node to highlight it.')
  })

  container.addEventListener('pointermove', (event) => {
    const pick = renderer.pick(screenPointFromEvent(event))
    engine.setInteractionState({
      hoveredNodeId: pick?.type === 'node' ? pick.nodeId : null,
      hoveredEdgeId: pick?.type === 'edge' ? pick.edgeId : null
    })
  })

  container.addEventListener('pointerleave', () => {
    engine.setInteractionState({ hoveredNodeId: null, hoveredEdgeId: null })
  })

  container.addEventListener('click', (event) => {
    const pick = renderer.pick(screenPointFromEvent(event))

    if (pick?.type === 'node') {
      engine.setInteractionState({
        selectedNodeIds: [pick.nodeId],
        selectedEdgeIds: []
      })
      updateStatus(`Selected ${String(pick.nodeId)}.`)
      return
    }

    engine.setInteractionState({ selectedNodeIds: [], selectedEdgeIds: [] })
    updateStatus('Selection cleared.')
  })
}

function updateStatus(message: string): void {
  status.textContent = message
  container.dataset.ready = 'true'
}

function screenPointFromEvent(event: PointerEvent | MouseEvent): ScreenPoint {
  const bounds = container.getBoundingClientRect()

  return {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top
  }
}
