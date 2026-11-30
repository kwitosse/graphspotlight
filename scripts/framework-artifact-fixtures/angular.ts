import type { RawGraph } from '@graphspotlight/core'
import type { GraphComponent } from '@graphspotlight/angular'

export function readGraph(component: GraphComponent): RawGraph {
  component.selectionChange.subscribe((state) => void state.selectedNodeIds)
  return component.graph()
}
