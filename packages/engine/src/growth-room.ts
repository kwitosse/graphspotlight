import type { RawGraphInput } from '@graphspotlight/core'

import { assertActive } from './engine-lifecycle-events.js'
import type { EngineState } from './engine-state.js'

/** Keeps nodes clear of those that grow, until these shrink again. */
export interface GrowthRoom {
  sizesChanged(): void
  /** A layout has just placed every node, for the sizes they have now. */
  arranged(): void
  /**
   * A graph that still has the places from before the nodes moved aside gets
   * the current ones.
   */
  withMoves<NodeData, EdgeData>(
    graph: RawGraphInput<NodeData, EdgeData>
  ): RawGraphInput<NodeData, EdgeData>
  stop(): void
}

/** Turns `makeRoom` on or off. Nodes that have moved aside stay there. */
export function setMakeRoom<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  enabled: boolean
): void {
  assertActive(runtime)
  if (typeof enabled !== 'boolean')
    throw new TypeError('makeRoom must be boolean.')
  if (enabled === (runtime.growthRoom !== null)) return
  runtime.growthRoom?.stop()
  if (!enabled) {
    runtime.growthRoom = null
    return
  }
  // Edges must not lose their bends between a new size and the move.
  if (runtime.layoutArtifacts.edgeRoutes !== null)
    runtime.keepsUnmovedRoutes = true
  const waiting: GrowthRoom = {
    sizesChanged() {},
    arranged() {},
    withMoves: (graph) => graph,
    stop() {}
  }
  runtime.growthRoom = waiting
  void import('./growth-room-kernel.js').then(
    ({ createGrowthRoom }) => {
      if (runtime.growthRoom === waiting && !runtime.destroyed)
        runtime.growthRoom = createGrowthRoom(runtime)
    },
    // Without the code, for example offline, nodes only do not move aside.
    () => {}
  )
}
