import type {
  GraphItemLabel,
  GraphItemRef,
  RenderNode,
  ViewportState
} from '@graphspotlight/renderer'
import {
  nodeZoom,
  resolveGraphItemAnchor,
  worldToScreen,
  edgeAnchorInView
} from '@graphspotlight/renderer/internal'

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

/** Labels and edges of more items cost more than they help. */
const MAX_EXACT_ITEMS = 20

/** A rectangle around all of these boxes, or null without any. */
export function boxAround(
  boxes: readonly GraphItemBounds[]
): GraphItemBounds | null {
  const [first, ...others] = boxes
  if (!first) return null
  let { left, top, right, bottom } = first
  for (const box of others) {
    left = Math.min(left, box.left)
    top = Math.min(top, box.top)
    right = Math.max(right, box.right)
    bottom = Math.max(bottom, box.bottom)
  }
  return { left, top, right, bottom }
}

/**
 * Finds where several items are together. Nodes decide, and edges only when no
 * node is among the items. It remembers the records, because a moving camera
 * asks for every frame.
 */
export function createItemsPlace<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): (items: readonly GraphItemRef[]) => GraphItemPlace | null {
  let from: unknown
  let asked: readonly GraphItemRef[] = []
  let found: readonly RenderNode[] = []

  return (items) => {
    if (items.length === 1) return getItemPlace(runtime, items[0]!)
    if (
      runtime.destroyed ||
      runtime.concealment !== null ||
      runtime.viewRuntime.getState().status === 'stale'
    )
      return null
    const { nodes, viewport } = createPresentationSnapshot(runtime)
    if (nodes !== from || items !== asked) {
      from = nodes
      asked = items
      const keys = new Set(
        items.flatMap(({ type, id }) => (type === 'node' ? [String(id)] : []))
      )
      found = keys.size
        ? nodes.filter(
            ({ key, style }) =>
              keys.has(key) && style.visible && style.opacity > 0
          )
        : []
    }
    if (found.length === 0) {
      const places = items
        .filter(({ type }) => type === 'edge')
        .slice(0, MAX_EXACT_ITEMS)
        .flatMap((item) => getItemPlace(runtime, item) ?? [])
      const bounds = boxAround(places.map((place) => place.bounds))
      return (
        bounds && { bounds, labels: places.flatMap(({ labels }) => labels) }
      )
    }
    const bounds = boxAround(
      found.flatMap((node) => visibleBox(node, viewport) ?? [])
    )
    const labels =
      found.length > MAX_EXACT_ITEMS
        ? []
        : found.flatMap(
            ({ id }) =>
              runtime.renderer?.getItemLabels?.({ type: 'node', id }) ?? []
          )
    return bounds && { bounds, labels }
  }
}

/** The part in view of a node whose renderer does not report what it drew. */
function visibleBox(
  node: RenderNode,
  viewport: ViewportState
): GraphItemBounds | null {
  const { position, size, needsLayout } = node
  if (needsLayout) return null
  const { x, y } = worldToScreen(viewport, position)
  const zoom = nodeZoom(node, viewport.zoom)
  const width = (size.width / 2) * zoom
  const height = (size.height / 2) * zoom
  const left = Math.max(0, x - width)
  const top = Math.max(0, y - height)
  const right = Math.min(viewport.width, x + width)
  const bottom = Math.min(viewport.height, y + height)
  return left < right && top < bottom ? { left, top, right, bottom } : null
}
