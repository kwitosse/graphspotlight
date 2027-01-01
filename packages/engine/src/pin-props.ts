import type { GraphId, RawGraphInput } from '@graphspotlight/core'
import type { ObstacleRouterOptions } from '@graphspotlight/layouts'

import type { GraphEngine } from './graph-engine.js'
import type { GraphOverviewOptions } from './overview.js'
import type { GraphPositionGroups } from './position-memory.js'

export interface GraphPinProps<NodeData = never> {
  readonly pinnedNodeIds?: readonly GraphId[] | undefined
  readonly pinOnDrag?: boolean | undefined
  readonly rerouteOnDrag?: boolean | ObstacleRouterOptions | undefined
  readonly makeRoom?: boolean | undefined
  readonly overview?: boolean | GraphOverviewOptions<NodeData> | undefined
}

export interface GraphPins<NodeData = never> {
  /** What a new engine starts with. Pins outlive a change of the renderer. */
  engineOptions(props: GraphPinProps<NodeData>): {
    readonly pinnedNodeIds: readonly GraphId[]
    readonly pinOnDrag: boolean
    readonly rerouteOnDrag: boolean | ObstacleRouterOptions
    readonly makeRoom: boolean
    readonly overview?: boolean | GraphOverviewOptions<NodeData>
  }
  /** Follows changes in this engine until the returned function is called. */
  attach<EdgeData>(engine: GraphEngine<NodeData, EdgeData>): () => void
  /** Applies the props. An unchanged list keeps what people pinned since. */
  update(props: GraphPinProps<NodeData>): void
}

/**
 * Connects the pins of an engine, and what follows a drag or a larger node, to the props of a
 * framework binding.
 */
export function createGraphPins<NodeData>(
  onChange: (pinnedNodeIds: readonly GraphId[]) => void
): GraphPins<NodeData> {
  let applied: readonly GraphId[] | undefined
  let current: readonly GraphId[] = []
  let engine: Pick<
    GraphEngine<NodeData>,
    | 'setPinnedNodeIds'
    | 'setPinOnDrag'
    | 'setRerouteOnDrag'
    | 'setMakeRoom'
    | 'setOverview'
  > | null = null
  let applying = false
  /** Returns true when the app passed other pins than last time. */
  const read = ({ pinnedNodeIds }: GraphPinProps<NodeData>): boolean => {
    if (pinnedNodeIds === undefined || isSame(pinnedNodeIds, applied))
      return false
    applied = [...pinnedNodeIds]
    current = applied
    return true
  }
  return {
    engineOptions(props) {
      read(props)
      return {
        pinnedNodeIds: current,
        pinOnDrag: props.pinOnDrag ?? false,
        rerouteOnDrag: props.rerouteOnDrag ?? false,
        makeRoom: props.makeRoom ?? false,
        ...(props.overview !== undefined && { overview: props.overview })
      }
    },
    attach(next) {
      const own = (engine = next)
      const stop = next.onLifecycle('pins:changed', ({ pinnedNodeIds }) => {
        current = pinnedNodeIds
        if (!applying) onChange(pinnedNodeIds)
      })
      return () => {
        stop()
        if (engine === own) engine = null
      }
    },
    update(props) {
      engine?.setPinOnDrag(props.pinOnDrag ?? false)
      engine?.setRerouteOnDrag(props.rerouteOnDrag ?? false)
      engine?.setMakeRoom(props.makeRoom ?? false)
      engine?.setOverview(props.overview)
      if (!read(props)) return
      applying = true
      try {
        engine?.setPinnedNodeIds(current)
      } finally {
        applying = false
      }
    }
  }
}

function isSame(
  a: readonly GraphId[],
  b: readonly GraphId[] | undefined
): boolean {
  return a.length === b?.length && a.every((id, index) => id === b[index])
}

/**
 * What else counts when new nodes of the application get their places. Nodes
 * can make room, except for those that are pinned, dragged or placed by it.
 * Also knows the groups that a person chose and the neighbors they opened.
 */
export function roomOptions<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  graph: RawGraphInput<NodeData, EdgeData>,
  makeRoom: boolean | undefined
): Pick<
  GraphPositionGroups,
  'makeRoom' | 'fixedNodeIds' | 'otherNodes' | 'groups'
> {
  const { grouping, openNeighbors, overviewFor } = engine['state']
  const otherNodes = openNeighbors?.getNodes()
  // New nodes join the groups that a person chose or that the overview found.
  const groups = grouping?.forGraph(graph) ?? overviewFor?.(graph)
  const chosen = { otherNodes, ...(groups && { groups }) }
  if (!makeRoom) return chosen
  const { draggingNodeId } = engine.getInteractionState()
  return {
    ...chosen,
    makeRoom,
    fixedNodeIds: [
      ...engine.getPinnedNodeIds(),
      ...(draggingNodeId === null ? [] : [draggingNodeId]),
      ...graph.nodes.flatMap(({ id, position }) => (position ? id : []))
    ]
  }
}
