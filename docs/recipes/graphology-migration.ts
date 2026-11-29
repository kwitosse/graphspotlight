import {
  captureGraphologySnapshot,
  graphSnapshotToGraphology,
  type ObservableGraphologyLike
} from '@graphspotlight/adapter-graphology'
import { createGraphStore, type GraphStore } from '@graphspotlight/core'
import type { GraphStyleRules } from '@graphspotlight/engine'
import Graphology from 'graphology'

type Attributes = Readonly<Record<string, unknown>>

// 1. Adopt: capture detached JSON from the Graphology graph and create the
//    Graphora store. Keys, endpoints, direction and parallel edges carry over.
//    `label`, `x` and `y` become Graphora label and position. Every other JSON
//    attribute stays an attribute, and the original attribute object is the
//    record's `data`. Pass `graph` to createGraphEngine, or use the store
//    directly for headless work.
export function adoptGraphology(source: ObservableGraphologyLike) {
  const capture = captureGraphologySnapshot<Attributes, Attributes>(source)
  const store = createGraphStore(capture.graph)
  return {
    graph: capture.graph,
    store,
    graphAttributeKeysExcluded: capture.report.graphAttributeKeysExcluded
  }
}

// 2. Restyle: Graphora does not read Sigma's display keys. Translate the ones
//    your app relies on into Graphora style rules; pass these to
//    createGraphEngine({ styleRules }) or the React Graph prop.
const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
const size = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined

export const sigmaDisplayRules: GraphStyleRules<Attributes, Attributes> = {
  nodes: [
    {
      id: 'sigma-node-display',
      appearance: (node) => ({
        node: {
          fill: text(node.attributes.color),
          radius: size(node.attributes.size)
        }
      })
    }
  ],
  edges: [
    {
      id: 'sigma-edge-display',
      appearance: (edge) => ({
        edge: {
          stroke: text(edge.attributes.color),
          strokeWidth: size(edge.attributes.size),
          arrow: { end: edge.directed }
        }
      })
    }
  ]
}

// 3. Hand back: export the current snapshot and import it into a fresh
//    Graphology instance owned by the consumer.
export function handBackToGraphology(
  store: GraphStore<Attributes, Attributes>
) {
  const exported = graphSnapshotToGraphology(store.snapshot())
  const graph = new Graphology(exported.graph.options)
  graph.import(exported.graph)
  return { graph, report: exported.report }
}
