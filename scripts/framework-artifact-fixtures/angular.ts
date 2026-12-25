import type { RawGraphInput } from '@graphspotlight/core'
import type { GraphComponent } from '@graphspotlight/angular'

export function readGraph(component: GraphComponent): RawGraphInput {
  component.selectionChange.subscribe((state) => void state.selectedNodeIds)
  return component.graph()
}
