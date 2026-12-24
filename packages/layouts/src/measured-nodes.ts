import type { Point } from '@graphspotlight/core'

import { freezeLayoutGeometrySnapshot } from './geometry.js'
import { resolveMeasuredNodes } from './no-overlap.js'
import type {
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutResult
} from './types.js'
import { boundsFromGeometryBoxes, freezeLayoutResult } from './utils.js'

/** Free space that a layout without a gap option leaves between two nodes. */
export const MEASURED_NODE_GAP = 16

/** The size of a node with its padding. Nodes without a measurement have none. */
export interface MeasuredBody {
  readonly width: number
  readonly height: number
}

/**
 * Moves the nodes of a point layout to where `place` puts the centers of their
 * padded boxes, in input order. A node with `null` keeps its position.
 */
export function placeMeasuredNodes<N, E>(
  snapshot: LayoutInput<N, E>,
  points: LayoutResult,
  geometry: LayoutGeometrySnapshot,
  subject: string,
  place: (nodes: readonly MeasuredBody[]) => readonly (Point | null)[]
): LayoutResult {
  const frozen = freezeLayoutGeometrySnapshot(geometry)
  const nodes = resolveMeasuredNodes(snapshot, points, frozen, subject)
  const centers = place(
    nodes.map(({ size, padding }) => ({
      width: size.width + padding.left + padding.right,
      height: size.height + padding.top + padding.bottom
    }))
  )
  const placed = nodes.map(({ id, key, position, size, padding }, index) => {
    const center = centers[index]
    return {
      id,
      key,
      size,
      padding,
      position:
        center === null
          ? position
          : {
              x: center.x + (padding.left - padding.right) / 2,
              y: center.y + (padding.top - padding.bottom) / 2
            }
    }
  })
  return freezeLayoutResult(
    placed,
    boundsFromGeometryBoxes(placed),
    frozen.provenance
  )
}
