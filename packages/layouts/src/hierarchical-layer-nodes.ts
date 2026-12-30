import type { Point } from '@graphspotlight/core'

import type { GroupLayerOptions } from './hierarchical-group-layers.js'
import type { GroupBranch } from './hierarchical-groups.js'
import type { LayoutPadding } from './types.js'

/** A node of the picture, or a place that an edge takes on its way. */
export interface LayerNode {
  readonly key: string
  width: number
  height: number
  rank: number
  order: number
  x: number
  y: number
  /** Set for the places of an edge. `orderRanks` reads it. */
  readonly edgeObj?: LayerEdge
  readonly isDummy: boolean
  readonly room?: LayoutPadding | undefined
}

export interface EdgeLabel {
  readonly weight: number
  readonly width?: number
  readonly height?: number
  points?: readonly Point[]
}

export interface LayerEdge {
  readonly v: string
  readonly w: string
  readonly source: LayerNode
  readonly target: LayerNode
  readonly weight: number
  readonly minlen: number
  /** The edge of the input, which gets the points. */
  readonly label?: EdgeLabel
  readonly isReversed?: boolean
}

export interface LayerWay {
  readonly edge: LayerEdge
  readonly places: readonly LayerNode[]
}

export interface LayerGroups extends Pick<
  GroupLayerOptions,
  'nodeKey' | 'previousPlace' | 'order'
> {
  readonly tree: GroupBranch
  /** Whether groups may move to other ranks to get out of the way of edges. */
  readonly apart: boolean
}

export function createNode(
  key: string,
  rank: number,
  edgeObj?: LayerEdge
): LayerNode {
  return {
    key,
    width: 0,
    height: 0,
    rank,
    order: 0,
    x: 0,
    y: 0,
    isDummy: edgeObj !== undefined,
    ...(edgeObj && { edgeObj })
  }
}
