import type { GraphEngine } from './graph-engine.js'
import type { GroupPick } from './graph-grouping.js'

/**
 * A part of what people see that someone other than the engine keeps, such as
 * the values of a filter. The value is plain JSON and must not change in place.
 */
export interface ViewPart<Value = unknown> {
  read(): Value
  write(value: Value): void
  /** What people read for this value, such as in the steps of a history. */
  nameOf?(value: Value): string
  /** Goes back to the beginning, for a recording. Null without anything to play. */
  run?(): { play(): void; isPlaying(): boolean } | null
}

export interface KnownPart extends ViewPart {
  /** The value when it appeared. The graph need not draw a frame for that. */
  readonly first: unknown
}

/**
 * Whoever keeps a part of the view registers it here, so that a control can
 * open a group and the history can step back. Returns the cleanup.
 *
 * @internal
 */
export function setViewPart<NodeData, EdgeData, Value>(
  engine: GraphEngine<NodeData, EdgeData>,
  name: string,
  part: ViewPart<Value>
): () => void {
  const parts = getViewParts(engine)
  // A graph can have several legends.
  let free = name
  for (let count = 2; parts.has(free); count++) free = `${name} ${count}`
  parts.set(free, { ...(part as ViewPart), first: part.read() })
  return () => {
    parts.delete(free)
  }
}

/**
 * Whoever draws the groups of a graph registers here how to show other ones.
 * Returns the cleanup.
 *
 * @internal
 */
export function setGroupPicker<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  show: (pick: GroupPick | null) => void
): () => void {
  const state = engine['state']
  state.pickGroups = show
  return () => {
    if (state.pickGroups === show) state.pickGroups = null
  }
}

export const getViewParts = <NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>
): Map<string, KnownPart> => engine['state'].viewParts
