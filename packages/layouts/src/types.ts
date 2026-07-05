import type {
  GraphBounds,
  GraphId,
  GraphSnapshot,
  InternalGraphId,
  LayoutGraphSnapshot,
  Point
} from '@graphora/core'

export type LayoutInput<NodeData = unknown, EdgeData = unknown> =
  GraphSnapshot<NodeData, EdgeData> | LayoutGraphSnapshot<NodeData, EdgeData>

export interface GraphLayout<NodeData = unknown, EdgeData = unknown> {
  readonly name: string
  run(
    snapshot: LayoutInput<NodeData, EdgeData>
  ): LayoutResult | Promise<LayoutResult>
}

export interface LayoutResult {
  readonly positions: readonly LayoutNodePosition[]
  readonly bounds: GraphBounds | null
}

export interface LayoutNodePosition {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly position: Point
}
