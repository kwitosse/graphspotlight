import type { RawGraph } from '@graphspotlight/core'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { Graph, type GraphProps } from '@graphspotlight/svelte'

export const DemoGraph = Graph
const createLayout: NonNullable<GraphProps['createLayout']> = () => {
  const layout = createBrowserWorkerForceLayout({
    iterations: 200,
    spacing: 'labels'
  })
  return {
    name: layout.name,
    capabilities: layout.capabilities,
    run: (graph, context) => layout.run(graph, context),
    dispose: () => layout.dispose()
  }
}

type Callbacks = Pick<
  GraphProps,
  | 'ongraphEvent'
  | 'onviewportChange'
  | 'onready'
  | 'onselectionChange'
  | 'onerror'
  | 'onnodeDoubleClick'
>

// Edges stop a little before the node they point to.
const edgeAnchors: NonNullable<GraphProps['edgeAnchors']> = ({
  source,
  target
}) => {
  const x = source.position.x - target.position.x
  const y = source.position.y - target.position.y
  const gap = (target.size.height / 2 + 4) / (Math.hypot(x, y) || 1)
  return {
    target: {
      x: target.position.x + x * gap,
      y: target.position.y + y * gap
    }
  }
}

const styleRules: NonNullable<GraphProps['styleRules']> = {
  nodes: [
    {
      id: 'queue',
      when: ({ id }) => id === 'queue',
      appearance: { node: { fill: '#b45309' } }
    }
  ]
}
const everything: NonNullable<GraphProps['viewFilters']> = []
const withoutQueue: NonNullable<GraphProps['viewFilters']> = [
  { id: 'queue', kind: 'node-filter', predicate: ({ id }) => id !== 'queue' }
]

export function demoBindings(
  graph: RawGraph,
  hideQueue: boolean,
  callbacks: Callbacks
): GraphProps {
  return {
    graph,
    createLayout,
    edgeAnchors,
    styleRules,
    tooltip: true,
    highlightNeighbors: true,
    cursorFeedback: true,
    interactive: { wheelAction: 'zoom' },
    viewFilters: hideQueue ? withoutQueue : everything,
    ariaLabel: 'Service dependency graph',
    itemList: { label: 'Services and calls' },
    ongraphEvent: callbacks.ongraphEvent,
    onviewportChange: callbacks.onviewportChange,
    onready: callbacks.onready,
    onselectionChange: callbacks.onselectionChange,
    onerror: callbacks.onerror,
    onnodeDoubleClick: callbacks.onnodeDoubleClick
  }
}
