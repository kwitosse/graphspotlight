import {
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE,
  resolveEdgeGroups,
  type EdgeGroups,
  type GraphEdge,
  type Point
} from '@graphspotlight/core'
import type { RenderNode } from '@graphspotlight/renderer'
import type { EngineState } from './engine-state.js'
import { groupRectangles, type GroupRectangle } from './group-layer.js'
import type { GraphViewSnapshot } from './view.js'

interface EdgePath {
  /** From the source node to the target node. */
  readonly points: readonly Point[]
  /** Ends that the application has set itself. They stay. */
  readonly source: Point | undefined
  readonly target: Point | undefined
}

/** The boxes of the open groups at which edges end. */
export interface EdgeBoxes {
  /**
   * The part of an edge outside its boxes, with the points on their borders.
   * Undefined when the edge ends at its nodes.
   */
  cut(
    edge: GraphEdge,
    path: EdgePath
  ):
    | {
        readonly source?: Point
        readonly target?: Point
        readonly points: readonly Point[]
      }
    | undefined
}

/** Whether an edge in this view may end at an open group. */
export function hasEdgeBoxes({
  groups,
  edges
}: Pick<GraphViewSnapshot, 'groups' | 'edges'>): boolean {
  return (
    groups !== undefined &&
    groups.some(({ collapsed }) => !collapsed) &&
    edges.some(({ attributes }) => GRAPHORA_EDGE_GROUPS_ATTRIBUTE in attributes)
  )
}

export function createEdgeBoxes<N, E>(
  { groupBoxPadding: { padding, nestedPadding } }: EngineState<N, E>,
  view: GraphViewSnapshot<N, E>,
  nodes: readonly RenderNode<N>[]
): EdgeBoxes | null {
  if (!hasEdgeBoxes(view)) return null
  const boxes = new Map(
    groupRectangles(
      view.groups ?? [],
      { snapshot: { nodes } },
      padding,
      nestedPadding
    ).map((box) => [box.group.id, box])
  )
  const members = new Map<string, ReadonlySet<string>>()
  const nodeKeysOf = (id: string) => {
    const box = boxes.get(id)
    if (box === undefined) return undefined
    let keys = members.get(id)
    if (keys === undefined)
      members.set(id, (keys = new Set(box.group.visibleNodeKeys)))
    return keys
  }
  return {
    cut(edge, path) {
      const ends = resolveEdgeGroups(edge, nodeKeysOf)
      if (ends === undefined) return undefined
      const box = (end: keyof EdgeGroups) =>
        ends[end] === undefined || path[end] ? undefined : boxes.get(ends[end])
      const [source, target] = [box('source'), box('target')]
      let points = path.points
      // A straight edge points at the middle of the box, not at the member.
      if (points.length === 2)
        points = [
          source ? middle(source) : points[0],
          target ? middle(target) : points[1]
        ]
      const arrives = target && untilBox(points, target)
      if (arrives) points = arrives
      const leaves = source && untilBox([...points].reverse(), source)
      if (leaves) points = leaves.reverse()
      if (!arrives && !leaves) return undefined
      return {
        ...(leaves && { source: points[0] }),
        ...(arrives && { target: points[points.length - 1] }),
        points: Object.freeze(points)
      }
    }
  }
}

const middle = ({ x, y, width, height }: GroupRectangle): Point => ({
  x: x + width / 2,
  y: y + height / 2
})

/** The points up to the border of a box, or undefined when they start in it. */
function untilBox(
  points: readonly Point[],
  box: GroupRectangle
): Point[] | undefined {
  for (let index = 1; index < points.length; index++) {
    const entry = enters(points[index - 1], points[index], box)
    if (entry === undefined) continue
    // In the box from the start: the boxes of both ends overlap.
    if (entry === 0 && index === 1) return undefined
    const [from, to] = [points[index - 1], points[index]]
    return [
      ...points.slice(0, entry === 0 ? index - 1 : index),
      Object.freeze({
        x: from.x + (to.x - from.x) * entry,
        y: from.y + (to.y - from.y) * entry
      })
    ]
  }
  return undefined
}

/** How far along a line it enters a box, from 0 to 1. */
function enters(
  from: Point,
  to: Point,
  { x, y, width, height }: GroupRectangle
): number | undefined {
  let first = 0,
    last = 1
  for (const [start, step, low, high] of [
    [from.x, to.x - from.x, x, x + width],
    [from.y, to.y - from.y, y, y + height]
  ]) {
    if (step === 0) {
      if (start < low || start > high) return undefined
      continue
    }
    const [a, b] = [(low - start) / step, (high - start) / step]
    first = Math.max(first, Math.min(a, b))
    last = Math.min(last, Math.max(a, b))
  }
  return first <= last ? first : undefined
}
