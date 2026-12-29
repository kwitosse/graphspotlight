import type {
  PickResult,
  RenderSnapshot,
  ScreenPoint
} from '@graphspotlight/renderer'
import type { GraphPickFilter } from '@graphspotlight/renderer/internal'

/**
 * Finds the edge whose own content lies at a point, by engine. Content lies above
 * the drawing. Only `GraphEdgeContent` fills it, so its code is not in the first
 * download.
 */
export const edgeContentPicks = new WeakMap<
  object,
  <NodeData, EdgeData>(
    point: ScreenPoint,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    skip?: GraphPickFilter
  ) => PickResult<NodeData, EdgeData> | null
>()
