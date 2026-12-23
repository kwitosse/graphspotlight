import type { RawGraph } from '@graphspotlight/core'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { Graph, type GraphProps } from '@graphspotlight/svelte'

export const DemoGraph = Graph
const createLayout: NonNullable<GraphProps['createLayout']> = () => {
  const layout = createBrowserWorkerForceLayout({ iterations: 12 })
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

// Edges end at the top of a node instead of at the nearest point.
const edgeAnchors: NonNullable<GraphProps['edgeAnchors']> = ({ target }) => ({
  target: {
    x: target.position.x,
    y: target.position.y - target.size.height / 2
  }
})

export function demoBindings(
  graph: RawGraph,
  callbacks: Callbacks
): GraphProps {
  return {
    graph,
    createLayout,
    edgeAnchors,
    ariaLabel: 'Service dependency graph',
    ongraphEvent: callbacks.ongraphEvent,
    onviewportChange: callbacks.onviewportChange,
    onready: callbacks.onready,
    onselectionChange: callbacks.onselectionChange,
    onerror: callbacks.onerror,
    onnodeDoubleClick: callbacks.onnodeDoubleClick
  }
}
