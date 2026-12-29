import type { Point } from '@graphspotlight/core'

import {
  gap,
  sortedBy,
  type EdgeField,
  type Link,
  type NodeField
} from './arrange.js'
import {
  above,
  flowLayout,
  readAmounts,
  type FlowLayout,
  type FlowRibbon
} from './flows.js'
import type { OrderedLayoutOptions } from './lines.js'

export interface ChordLayoutOptions<
  N = unknown,
  E = unknown
> extends OrderedLayoutOptions<N> {
  /** The amount of each edge, a number of at least 0. */
  readonly value: EdgeField<E, number>
  /** Sorts the nodes clockwise from the top. Default: as in the data. */
  readonly order?: NodeField<N, string | number>
  /** Outer radius of the ring. Default 240. */
  readonly radius?: number
  /** Thickness of the ring. Default 16. */
  readonly ringWidth?: number
}

/** A node without any amount stays visible: its share of the circle. */
const SMALLEST_SHARE = 0.003
/** From the ring to the ribbons. */
const RIBBON_GAP = 2
const CURVE_STEPS = 16

/**
 * Creates a chord diagram: the nodes share a ring, and each edge is a ribbon
 * between two of them, as wide as its amount. It suits amounts that go back and
 * forth between a few nodes.
 */
export function createChordLayout<N = unknown, E = unknown>(
  options: ChordLayoutOptions<N, E>
): FlowLayout<N, E> {
  const { value, order } = options
  const nodeGap = gap(options.nodeGap ?? 12, 'nodeGap')
  const radius = above(options.radius ?? 240, 'radius')
  const ringWidth = above(options.ringWidth ?? 16, 'ringWidth')
  if (ringWidth + RIBBON_GAP >= radius)
    throw new RangeError('ringWidth must be smaller than the radius.')
  return flowLayout('chord', options, (draft, publish) => {
    const { nodes } = draft
    const count = nodes.length
    const links = [...draft.links, ...draft.loops]
    const amounts = readAmounts(links, value)
    const totals = new Float64Array(count)
    links.forEach(({ source, target }, index) => {
      totals[source]! += amounts[index]!
      if (source !== target) totals[target]! += amounts[index]!
    })
    const all = totals.reduce((sum, total) => sum + total, 0)
    const shares = totals.map((total) =>
      Math.max(total, all * SMALLEST_SHARE || 1)
    )
    const space = count > 1 ? Math.min(nodeGap / radius, Math.PI / count) : 0
    /** Radians for an amount of 1. */
    const unit =
      (2 * Math.PI - space * count) /
      shares.reduce((sum, share) => sum + share, 0)

    const line = sortedBy(nodes, order)
    const turn = new Uint32Array(count)
    line.forEach((node, index) => (turn[node] = index))
    interface End {
      readonly index: number
      /** How many nodes later the other end is. */
      readonly steps: number
      readonly side: 'from' | 'to'
    }
    const ends = nodes.map((): End[] => [])
    links.forEach(({ source, target }, index) => {
      const steps = (turn[target]! - turn[source]! + count) % count || count
      ends[source]!.push({ index, steps, side: 'from' })
      if (source !== target)
        ends[target]!.push({ index, steps: count - steps, side: 'to' })
    })
    const inner = radius - ringWidth
    const middle = radius - ringWidth / 2
    const point = (angle: number, distance: number): Point => ({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance
    })
    const from: (readonly [number, number])[] = []
    const to: (readonly [number, number])[] = []
    const arcs: { node: number; start: number; end: number }[] = []
    let at = -Math.PI / 2
    for (const node of line) {
      const start = at
      // The ribbon to the next node starts last, so that few ribbons cross.
      // Ribbons between the same two nodes lie side by side.
      const later = ({ index }: End) => {
        const { source, target } = links[index]!
        return turn[node] === Math.min(turn[source]!, turn[target]!) ? 1 : -1
      }
      for (const { index, side } of ends[node]!.sort(
        (a, b) => b.steps - a.steps || (a.index - b.index) * later(a)
      )) {
        const width = amounts[index]! * unit
        const angles = Object.freeze([at, at + width] as const)
        if (side === 'from') from[index] = angles
        else to[index] = angles
        at += width
      }
      const end = start + shares[node]! * unit
      const angle = (start + end) / 2
      const { x, y } = point(angle, middle)
      draft.x[node] = x
      draft.y[node] = y
      draft.outward.set(node, angle)
      draft.width[node] = ringWidth
      draft.height[node] = ringWidth
      draft.sizes.set(
        node,
        Object.freeze({ width: ringWidth, height: ringWidth })
      )
      arcs.push({ node, start, end })
      at = end + space
    }
    draft.cover(-radius, -radius, radius * 2, radius * 2)

    const placeOf = (node: number): Point => ({
      x: draft.x[node]!,
      y: draft.y[node]!
    })
    const reach = inner - RIBBON_GAP
    draft.links.forEach((link, index) => {
      const a = point((from[index]![0] + from[index]![1]) / 2, reach)
      const b = point((to[index]![0] + to[index]![1]) / 2, reach)
      draft.route(link, [
        placeOf(link.source),
        ...Array.from({ length: CURVE_STEPS + 1 }, (_, step) => {
          const t = step / CURVE_STEPS
          const near = (1 - t) ** 2
          const far = t ** 2
          return { x: a.x * near + b.x * far, y: a.y * near + b.y * far }
        }),
        placeOf(link.target)
      ])
    })
    return (moved) => {
      const move = ({ x, y }: Point) =>
        Object.freeze({ x: x + moved.x, y: y + moved.y })
      const center = move({ x: 0, y: 0 })
      publish(
        links.flatMap(
          ({ source, target, edge }: Link<E>, index): FlowRibbon[] =>
            amounts[index]! > 0
              ? [
                  Object.freeze({
                    kind: 'ribbon' as const,
                    id: edge.id,
                    key: edge.key,
                    value: amounts[index]!,
                    center,
                    radius: reach,
                    sourceAngles: from[index]!,
                    targetAngles: to[index] ?? from[index]!,
                    source: move(placeOf(source)),
                    target: move(placeOf(target))
                  })
                ]
              : []
        ),
        arcs.map(({ node, start, end }) =>
          Object.freeze({
            id: nodes[node]!.id,
            key: nodes[node]!.key,
            value: totals[node]!,
            center: Object.freeze({ x: -draft.x[node]!, y: -draft.y[node]! }),
            innerRadius: inner,
            outerRadius: radius,
            startAngle: start,
            endAngle: end
          })
        )
      )
    }
  })
}
