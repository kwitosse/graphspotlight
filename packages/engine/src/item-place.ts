import {
  resolveGraphItemAnchor,
  worldToScreen,
  type GraphItemLabel,
  type GraphItemRef,
  type RenderNode,
  type ViewportState
} from '@graphspotlight/renderer'
import { edgeAnchorInView } from '@graphspotlight/renderer/internal'

import { createPresentationSnapshot } from './engine-render-snapshot.js'
import type { EngineState } from './engine-state.js'

/** A rectangle in CSS pixels from the top left corner of the graph. */
export interface GraphItemBounds {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** Where an item is on screen. */
export interface GraphItemPlace {
  /**
   * The visible part of a node. For an edge, the middle of its visible part, a
   * rectangle without a size.
   */
  readonly bounds: GraphItemBounds
  /** The labels of the item that are drawn now. */
  readonly labels: readonly GraphItemLabel[]
}

export function getItemPlace<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  item: GraphItemRef
): GraphItemPlace | null {
  // Until the first layout is ready, every node sits unseen at the origin.
  if (
    runtime.destroyed ||
    runtime.concealment !== null ||
    runtime.viewRuntime.getState().status === 'stale'
  )
    return null
  const snapshot = createPresentationSnapshot(runtime)
  const key = String(item.id)
  const node =
    item.type === 'node'
      ? snapshot.nodes.find((candidate) => candidate.key === key)
      : undefined
  const record =
    node ??
    (item.type === 'edge'
      ? snapshot.edges.find((candidate) => candidate.key === key)
      : undefined)
  if (!record?.style.visible || record.style.opacity <= 0) return null
  const { renderer } = runtime
  const { viewport } = snapshot
  const result =
    renderer && resolveGraphItemAnchor(renderer, item, viewport, snapshot)
  if (result?.status === 'hidden') return null
  const anchor =
    result?.status === 'visible'
      ? result.anchor
      : item.type === 'edge'
        ? edgeAnchorInView(snapshot, item.id)
        : undefined
  const bounds =
    anchor?.type === 'node'
      ? anchor.bounds
      : anchor?.type === 'edge'
        ? {
            left: anchor.midpoint.x,
            top: anchor.midpoint.y,
            right: anchor.midpoint.x,
            bottom: anchor.midpoint.y
          }
        : node
          ? visibleBox(node, viewport)
          : null
  return bounds && { bounds, labels: renderer?.getItemLabels?.(item) ?? [] }
}

/** The part in view of a node whose renderer does not report what it drew. */
function visibleBox(
  { position, size, needsLayout }: RenderNode,
  viewport: ViewportState
): GraphItemBounds | null {
  if (needsLayout) return null
  const { x, y } = worldToScreen(viewport, position)
  const width = (size.width / 2) * viewport.zoom
  const height = (size.height / 2) * viewport.zoom
  const left = Math.max(0, x - width)
  const top = Math.max(0, y - height)
  const right = Math.min(viewport.width, x + width)
  const bottom = Math.min(viewport.height, y + height)
  return left < right && top < bottom ? { left, top, right, bottom } : null
}
