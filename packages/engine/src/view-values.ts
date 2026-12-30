import type { GraphId } from '@graphspotlight/core'

import type { GraphEngine } from './graph-engine.js'
import type {
  GraphItemControlOptions,
  GraphItemSelection
} from './graph-items.js'
import type { GraphHiddenItems } from './hidden-items.js'
import { getViewParts } from './view-parts.js'

/** Values of the view parts by their name, and `hidden` and `selection`. */
export type ViewValues = Readonly<Record<string, unknown>>

export const isSameValue = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)

export const isLayoutRunning = <N, E>(engine: GraphEngine<N, E>) =>
  engine.getDiagnostics().runtime.activeLayouts > 0

/** Before the first layout, there is nothing to come back to. */
export const isGraphReady = <N, E>(engine: GraphEngine<N, E>) =>
  engine['state'].concealment === null &&
  engine.getViewState().status === 'current' &&
  engine.snapshot().nodes.length > 0 &&
  !isLayoutRunning(engine)

/** Shows these values. `now` is what the graph shows, so equal ones stay. */
export function applyViewValues<N, E>(
  engine: GraphEngine<N, E>,
  values: ViewValues,
  now: ViewValues,
  { onSelectionChange }: GraphItemControlOptions
): void {
  const isNew = (name: string) =>
    name in values && !isSameValue(values[name], now[name])
  for (const [name, part] of getViewParts(engine))
    if (isNew(name)) part.write(values[name])
  if (isNew('hidden')) engine.setHiddenItems(values.hidden as GraphHiddenItems)
  if (!isNew('selection')) return
  const { selectedNodeIds, selectedEdgeIds } =
    values.selection as GraphItemSelection
  const { nodes, edges } = engine.viewSnapshot()
  // The data can have lost some of them.
  const selection: GraphItemSelection = {
    selectedNodeIds: present(selectedNodeIds, [
      ...engine.snapshot().nodes,
      ...nodes
    ]),
    selectedEdgeIds: present(selectedEdgeIds, [
      ...engine.snapshot().edges,
      ...edges
    ])
  }
  if (onSelectionChange) onSelectionChange(selection)
  else
    engine.setInteractionState({
      ...engine.getInteractionState(),
      ...selection
    })
}

function present(
  ids: readonly GraphId[],
  items: readonly { readonly key: string }[]
): readonly GraphId[] {
  const keys = new Set(items.map(({ key }) => key))
  return ids.filter((id) => keys.has(String(id)))
}
