import type { Component } from 'svelte'
import { Graph, type GraphProps } from '@graphspotlight/svelte'
import type { RawGraph } from '@graphspotlight/core'

const graph = { nodes: [{ id: 'api' }], edges: [] } satisfies RawGraph
const component: Component<GraphProps> = Graph
const props: GraphProps = {
  graph,
  onselectionChange: (state) => void state.selectedNodeIds
}
void [component, props]
