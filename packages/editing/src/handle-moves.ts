import type { GraphId, Point } from '@graphspotlight/core'
import type { DiagramToolHandle } from './tools.js'

/** One change of a handle by keyboard, from the first step to its end. */
export interface HandleMove {
  /** Moves by graph units. False when a limit keeps the handle where it is. */
  move(delta: Point): boolean
  /** The size of a node in graph units, as it is drawn now. */
  size(): { readonly width: number; readonly height: number } | null
  /** False once something else has ended the change. */
  isOpen(): boolean
  /** True when the graph has changed. */
  end(commit: boolean): boolean
}

export interface HandleMoves {
  start(handle: DiagramToolHandle): HandleMove | null
  removeBend(edgeId: GraphId, index: number): boolean
  /** Distance of one step, when the tools place handles on a grid. */
  grid(): number | null
}

const movesOf = new WeakMap<object, HandleMoves>()

/** Diagram tools offer their handles to the keyboard without a public method. */
export const offerHandleMoves = (tools: object, moves: HandleMoves): void =>
  void movesOf.set(tools, moves)

export const handleMovesOf = (tools: object): HandleMoves | undefined =>
  movesOf.get(tools)

const nodesOf = new WeakMap<object, () => readonly GraphId[]>()

/** Edge editing knows which nodes are in the picture, and so could be an end. */
export const offerNodesInView = (
  editing: object,
  nodes: () => readonly GraphId[]
): void => void nodesOf.set(editing, nodes)

export const nodesInViewOf = (editing: object): readonly GraphId[] =>
  nodesOf.get(editing)?.() ?? []
