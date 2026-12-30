import type { Point } from '@graphspotlight/core'

import {
  CLEAR_GAP,
  TIGHT_GAP,
  overlaps,
  partsOf,
  pushAside,
  surround,
  type AsideNode,
  type Box
} from './push-aside.js'

export interface GrowingNode extends AsideNode {
  width: number
  height: number
}

export interface NewSize {
  readonly width: number
  readonly height: number
  /** Grows to all sides, because it has to keep its place. */
  readonly centered: boolean
}

type Axis = 'x' | 'y'
type MutablePoint = { x: number; y: number }

const ROUNDING = 1e-6
/** Fewer nodes per layer than this look like no layers at all. */
const NODES_PER_LAYER = 1.5

/**
 * Gives nodes their new sizes and makes room for them. All of it changes in
 * place. In layers, and where edges have bends, whatever is on the far side
 * moves on together, so that nothing new can overlap or cross. Elsewhere only
 * nodes in the way move.
 *
 * @returns The direction of the layers, if there are any.
 */
export function growInPlace(
  nodes: readonly GrowingNode[],
  sizes: ReadonlyMap<string, NewSize>,
  routes: readonly (readonly MutablePoint[])[],
  edges: readonly { readonly sourceKey: string; readonly targetKey: string }[]
): Axis | null {
  const layers = layerAxis(nodes, edges)
  const resized = nodes
    .filter(({ key }) => sizes.has(key))
    .sort((a, b) => a.y - b.y || a.x - b.x)
  if (layers || routes.length > 0)
    for (const node of resized)
      openGap(node, sizes.get(node.key)!, nodes, routes, layers)
  else {
    for (const node of resized) resize(node, sizes.get(node.key)!, layers)
    pushAside(nodes, new Set(resized.map(({ key }) => key)))
  }
  const fixed = nodes.filter((node) => node.fixed)
  if (
    fixed.some((node) =>
      nodes.some(
        (other) =>
          !other.fixed &&
          overlaps(
            surround([node], undefined),
            surround([other], undefined),
            TIGHT_GAP
          )
      )
    )
  )
    pushAside(nodes, new Set([...fixed, ...resized].map(({ key }) => key)))
  return layers
}

/**
 * How far the center moves with a new size. The top edge stays, and in layers
 * from side to side the left one too, because that is where people click to
 * open a card.
 */
export function centerShift(
  from: { readonly width: number; readonly height: number },
  to: NewSize,
  layers: Axis | null
): Point {
  return to.centered
    ? { x: 0, y: 0 }
    : {
        x: layers === 'x' ? (to.width - from.width) / 2 : 0,
        y: (to.height - from.height) / 2
      }
}

function resize(node: GrowingNode, size: NewSize, layers: Axis | null): void {
  const shift = centerShift(node, size, layers)
  node.x += shift.x
  node.y += shift.y
  node.width = size.width
  node.height = size.height
}

/**
 * Moves everything behind a line by the same distance. Distances between
 * nodes only become larger that way.
 */
function openGap(
  node: GrowingNode,
  size: NewSize,
  nodes: readonly GrowingNode[],
  routes: readonly (readonly MutablePoint[])[],
  layers: Axis | null
): void {
  const groups = node.groups ?? []
  /** The node itself and then each open group around it. */
  const levels = [undefined, ...groups].map((group, level) => {
    const members = group
      ? nodes.filter((other) => other.groups?.some(({ id }) => id === group.id))
      : [node]
    const outer = groups[level]
    return {
      group,
      members: new Set<AsideNode>(members),
      before: surround(members, group),
      siblings: () =>
        partsOf(
          outer
            ? nodes.filter((other) =>
                other.groups?.some(({ id }) => id === outer.id)
              )
            : nodes,
          groups.length - level
        ).filter(({ members: [first] }) => !members.includes(first as never))
    }
  })
  resize(node, size, layers)
  for (const { group, members, before, siblings } of levels)
    for (const [axis, sign] of [
      ['y', 1],
      ['y', -1],
      ['x', 1],
      ['x', -1]
    ] as const) {
      const after = surround([...members], group)
      if (end(after, axis, sign) <= end(before, axis, sign) + ROUNDING) continue
      const others = siblings().map((part) =>
        surround(part.members, part.group)
      )
      let line = end(before, axis, sign)
      let distance = 0
      if (axis === layers && !group) {
        // The next layer keeps its distance to the whole layer.
        let edge = end(after, axis, sign)
        for (const other of others)
          if (
            start(other, axis, sign) < end(before, axis, sign) - ROUNDING &&
            end(other, axis, sign) > start(before, axis, sign) + ROUNDING
          ) {
            line = Math.max(line, end(other, axis, sign))
            edge = Math.max(edge, end(other, axis, sign))
          }
        distance = edge - line
      } else
        for (const other of others)
          if (
            start(other, axis, sign) >= line - ROUNDING &&
            overlaps(after, other, TIGHT_GAP)
          )
            distance = Math.max(
              distance,
              end(after, axis, sign) + CLEAR_GAP - start(other, axis, sign)
            )
      if (distance <= 0) continue
      const move = (point: MutablePoint) => {
        if (point[axis] * sign > line - ROUNDING) point[axis] += distance * sign
      }
      for (const other of nodes)
        if (!other.fixed && !members.has(other)) move(other)
      for (const points of routes) points.forEach(move)
    }
}

/** The far edge of a box in this direction. */
function end(box: Box, axis: Axis, sign: 1 | -1): number {
  if (sign > 0) return axis === 'x' ? box.right : box.bottom
  return axis === 'x' ? -box.left : -box.top
}

const start = (box: Box, axis: Axis, sign: 1 | -1): number =>
  -end(box, axis, sign === 1 ? -1 : 1)

/** The direction in which layers follow each other, or null without layers. */
function layerAxis(
  nodes: readonly GrowingNode[],
  edges: Parameters<typeof growInPlace>[3]
): Axis | null {
  const x = countLayers(nodes, 'x')
  const y = countLayers(nodes, 'y')
  if (x === 0 || y === 0) return x > 0 ? 'x' : y > 0 ? 'y' : null
  // Rows and columns: edges lead from layer to layer, and rarely stay in one.
  const byKey = new Map(nodes.map((node) => [node.key, node]))
  let lean = 0
  for (const { sourceKey, targetKey } of edges) {
    const source = byKey.get(sourceKey)
    const target = byKey.get(targetKey)
    if (!source || !target) continue
    lean += Number(Math.abs(source.y - target.y) > 1)
    lean -= Number(Math.abs(source.x - target.x) > 1)
  }
  return lean === 0 ? (y <= x ? 'y' : 'x') : lean > 0 ? 'y' : 'x'
}

function countLayers(nodes: readonly GrowingNode[], axis: Axis): number {
  const spans = nodes
    .map((node) => {
      const half = (axis === 'x' ? node.width : node.height) / 2
      return { from: node[axis] - half, at: node[axis], to: node[axis] + half }
    })
    .sort((a, b) => a.from - b.from)
  let layers = 0
  let first: (typeof spans)[number] | undefined
  let reach = -Infinity
  for (const span of spans) {
    if (!first || span.from > reach) {
      layers++
      first = span
    } else if (
      Math.abs(span.at - first.at) > 1 &&
      Math.abs(span.from - first.from) > 1 &&
      Math.abs(span.to - first.to) > 1
    )
      return 0
    reach = Math.max(reach, span.to)
  }
  return layers > 1 && nodes.length >= layers * NODES_PER_LAYER ? layers : 0
}
