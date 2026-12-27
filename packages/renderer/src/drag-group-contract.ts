import type { GraphId, Point } from '@graphspotlight/core'

/** Structural position-gesture boundary shared by engine and input adapters. */
export interface GraphNodeDragGroupOptions {
  readonly anchorId: GraphId
  readonly selectedNodeIds: readonly GraphId[]
  readonly maxDragNodes?: number
  readonly maxDragSelectionIds?: number
  readonly maxDragViewNodes?: number
}
/** A drag of all nodes in a view group, open or closed. */
export interface GraphGroupDragOptions {
  readonly groupId: string
  /** The most nodes in the view. Defaults to 20,000. */
  readonly maxDragViewNodes?: number
}
export interface GraphNodeDragGroupMember {
  readonly id: GraphId
  readonly key: string
  readonly initialPosition: Readonly<Point>
  readonly position: Readonly<Point>
}
export interface GraphNodeDragGroupState {
  /** Of a view group, first the nodes on screen, then those that are hidden. */
  readonly members: readonly GraphNodeDragGroupMember[]
  /** Set when people drag the box or the closed node of a view group. */
  readonly groupId?: string
  readonly delta: Readonly<Point>
  readonly skipped: Readonly<Record<string, number>>
  readonly reason?: string
}
export interface GraphNodeDragGroupMove {
  readonly accepted: boolean
  readonly published: boolean
  readonly current: boolean
  readonly state: GraphNodeDragGroupState
  readonly error?: unknown
}
export interface GraphNodeDragGroupSession {
  getState(): GraphNodeDragGroupState
  isCurrent(): boolean
  onEnd(listener: (state: GraphNodeDragGroupState) => void): () => void
  move(delta: Readonly<Point>): GraphNodeDragGroupMove
  end(reason?: string): void
}
export type GraphNodeDragGroupStart =
  | { readonly ok: true; readonly session: GraphNodeDragGroupSession }
  | { readonly ok: false; readonly reason: string }
