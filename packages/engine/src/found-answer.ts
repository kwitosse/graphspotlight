import type { GraphEdge, GraphNode } from '@graphspotlight/core'

import type { GraphStyleField } from './graph-style-picker.js'

/**
 * Where an analysis leaves what it found. The style picker offers it for colors
 * and sizes, and the table shows it as a column.
 */
export interface FoundAnswer<NodeData = unknown, EdgeData = unknown> {
  field: GraphStyleField<NodeData, EdgeData> | null
  /** What the legend of the field hides. That is no filter of the analysis. */
  hides:
    | ((
        node: GraphNode<NodeData> | null,
        edge: GraphEdge<EdgeData> | null
      ) => boolean)
    | null
  /** Run when the field changes, or a style picker comes or goes. */
  readonly listeners: Set<() => void>
}

const answers = new WeakMap<object, FoundAnswer<never, never>>()

/** One for each graph, by the state of its engine. */
export function foundAnswer<NodeData, EdgeData>(
  state: object
): FoundAnswer<NodeData, EdgeData> {
  let answer = answers.get(state)
  if (!answer) {
    answer = { field: null, hides: null, listeners: new Set() }
    answers.set(state, answer)
  }
  return answer as unknown as FoundAnswer<NodeData, EdgeData>
}

export function tellListeners({ listeners }: { listeners: Set<() => void> }) {
  for (const listener of [...listeners]) listener()
}
