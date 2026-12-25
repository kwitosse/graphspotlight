import { packCircleForest } from '../circle-packing.js'
import { arrangeByDistance } from '../distance-positions.js'
import {
  arrangement,
  countLinks,
  gap,
  groupNodes,
  outerRadius,
  readField,
  type ArrangementOptions,
  type NodeField,
  type RegionLayout
} from './arrange.js'
import { growForest, type TreeArrangementOptions } from './forest.js'
import { separateNodes } from './separate.js'

export interface ClusterLayoutOptions<N = unknown> extends ArrangementOptions {
  /** Nodes with the same value form a cluster. */
  readonly group: NodeField<N, string | number | null | undefined>
  /** Space between two clusters. Default 72. */
  readonly groupGap?: number
  /** Space between a cluster's nodes and its border. Default 16. */
  readonly groupPadding?: number
}

/**
 * Creates a layout with a round, tightly packed cluster for each group. Groups
 * with many edges between them are close to each other, and the node with the
 * most links is in the middle of its cluster. `getRegions()` returns the circles.
 */
export function createClusterLayout<N = unknown, E = unknown>(
  options: ClusterLayoutOptions<N>
): RegionLayout<N, E> {
  const nodeGap = options.nodeGap ?? 12
  const groupGap = gap(options.groupGap ?? 72, 'groupGap')
  const padding = gap(options.groupPadding ?? 16, 'groupPadding')
  return arrangement({ name: 'clusters', options }, (draft) => {
    const { nodes, links, x, y } = draft
    const groups = groupNodes(nodes, options.group)
    const linked = countLinks(draft)
    const radius = new Float64Array(groups.ids.length)
    groups.members.forEach((members, index) => {
      // Packing starts in the middle with the largest circle, then in this order.
      const line = [...members].sort((a, b) => linked[b]! - linked[a]! || a - b)
      const circles = packCircleForest(
        line.map((_, at) => at),
        line.map(() => -1),
        (at) => outerRadius(draft, line[at]!),
        { origin: { x: 0, y: 0 }, nodeGap, padding: 0 }
      )
      let reach = 0
      for (const circle of circles) {
        const node = line[circle.id as number]!
        x[node] = circle.x
        y[node] = circle.y
        reach = Math.max(reach, Math.hypot(circle.x, circle.y) + circle.radius)
      }
      radius[index] = reach + padding
    })

    // Place the clusters like nodes of a small graph of their own.
    const pairs = new Map<string, [number, number]>()
    for (const { source, target } of links) {
      const a = Math.min(groups.of[source]!, groups.of[target]!)
      const b = Math.max(groups.of[source]!, groups.of[target]!)
      if (a !== b) pairs.set(`${a} ${b}`, [a, b])
    }
    const mean = radius.reduce((sum, value) => sum + value, 0) / radius.length
    const middles = finishNow(
      arrangeByDistance(radius.length, [...pairs.values()], mean * 2 + groupGap)
    )
    const centerX = Float64Array.from(middles, (point) => point.x)
    const centerY = Float64Array.from(middles, (point) => point.y)
    const size = radius.map((value) => value * 2)
    finishNow(separateNodes(centerX, centerY, size, size, groupGap, true))

    nodes.forEach((_, node) => {
      x[node]! += centerX[groups.of[node]!]!
      y[node]! += centerY[groups.of[node]!]!
    })
    groups.ids.forEach((id, index) =>
      draft.region({
        id,
        x: centerX[index]! - radius[index]!,
        y: centerY[index]! - radius[index]!,
        width: radius[index]! * 2,
        height: radius[index]! * 2,
        radius: radius[index]!,
        depth: 0
      })
    )
  })
}

/** Takes all steps at once. There are only as many nodes as groups. */
function finishNow<Value>(steps: Generator<void, Value>): Value {
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

export interface TreemapLayoutOptions<N = unknown> extends Pick<
  TreeArrangementOptions<N>,
  'center' | 'parentId' | 'rootId'
> {
  /**
   * The share of a node without children. Default 1 for each. A node with a very
   * small share can be larger than its area.
   */
  readonly value?: NodeField<N, number>
  /** Default: large enough for the nodes, unless their values differ a lot. */
  readonly width?: number
  readonly height?: number
  /** Space between areas and inside their border. Default 6. */
  readonly padding?: number
  /** Room for the name on top of an area with children. Default 28. */
  readonly headerHeight?: number
}

/**
 * A treemap grows in these steps until its nodes fit, up to twenty times. If they
 * still don't, their values differ too much and it keeps its first size.
 */
const GROWTH = 1.12
const MAX_ROUNDS = 26

interface Area {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Creates a treemap: rectangles inside rectangles, as large as their values.
 * `getRegions()` returns one area for each node, with the ID of the node. A node
 * without children is in the middle of its area, any other in its header.
 */
export function createTreemapLayout<N = unknown, E = unknown>(
  options: TreemapLayoutOptions<N> = {}
): RegionLayout<N, E> {
  const padding = gap(options.padding ?? 6, 'padding')
  const header = gap(options.headerHeight ?? 28, 'headerHeight')
  if (options.width !== undefined) gap(options.width, 'width')
  if (options.height !== undefined) gap(options.height, 'height')
  return arrangement({ name: 'treemap', options }, (draft) => {
    const { nodes, width, height } = draft
    const { roots, children, order, depth } = growForest(draft, options)
    const own =
      options.value === undefined ? undefined : readField(nodes, options.value)
    const value = new Float64Array(nodes.length)
    let needed = 0
    let ends = 0
    for (let at = order.length - 1; at >= 0; at--) {
      const node = order[at]!
      if (children[node]!.length === 0) {
        const share = own ? own[node]! : 1
        if (typeof share !== 'number' || !Number.isFinite(share) || share < 0)
          throw new TypeError(
            `value of node ${String(nodes[node]!.id)} must be a number of at least 0.`
          )
        value[node] = share
        needed += (width[node]! + padding) * (height[node]! + padding)
        ends++
      } else
        value[node] = children[node]!.reduce(
          (sum, child) => sum + value[child]!,
          0
        )
    }
    /** The name of an area with children stands in its header. */
    const headerOf = (node: number) =>
      header === 0 ? 0 : Math.max(header, height[node]! + padding)
    // Areas are rarely as wide as high, so a node needs more than its own size.
    const total = Math.max(
      1,
      needed * 2.4 + (nodes.length - ends) * header * 160
    )
    let across = options.width ?? Math.sqrt(total * 1.6)
    let down = options.height ?? (options.width ? total / across : across / 1.6)

    const areas = new Map<number, Area>()
    const fill = (inside: readonly number[], area: Area) => {
      const line = [...inside].sort((a, b) => value[b]! - value[a]! || a - b)
      divide(line, value, area).forEach((part, index) => {
        const inset = Math.min(padding / 2, part.width / 2, part.height / 2)
        areas.set(line[index]!, {
          x: part.x + inset,
          y: part.y + inset,
          width: part.width - inset * 2,
          height: part.height - inset * 2
        })
      })
    }
    /** Divides everything and says whether all nodes fit into their areas. */
    const divideAll = (): boolean => {
      let fits = true
      fill(roots, { x: 0, y: 0, width: across, height: down })
      for (const node of order) {
        const area = areas.get(node)!
        // A node with a share of 0 has no area at any size.
        if (value[node]! > 0 && area.width < width[node]!) fits = false
        if (children[node]!.length === 0) {
          if (value[node]! > 0 && area.height < height[node]!) fits = false
          continue
        }
        const top = Math.min(headerOf(node), area.height / 2)
        if (value[node]! > 0 && top < headerOf(node)) fits = false
        const side = Math.min(padding / 2, area.width / 2)
        fill(children[node]!, {
          x: area.x + side,
          y: area.y + top,
          width: area.width - side * 2,
          height: Math.max(0, area.height - top - side)
        })
      }
      return fits
    }
    const first = { across, down }
    const fixed = options.width !== undefined && options.height !== undefined
    let fits = divideAll()
    for (let round = 0; !fits && !fixed && round < MAX_ROUNDS; round++) {
      if (options.width === undefined) across *= GROWTH
      if (options.height === undefined) down *= GROWTH
      fits = divideAll()
    }
    if (!fits && !fixed) {
      across = first.across
      down = first.down
      divideAll()
    }
    for (const node of order) {
      const area = areas.get(node)!
      draft.region({
        id: String(nodes[node]!.id),
        ...area,
        depth: depth[node]!
      })
      draft.x[node] = area.x + area.width / 2
      draft.y[node] =
        children[node]!.length === 0
          ? area.y + area.height / 2
          : area.y + Math.min(headerOf(node), area.height / 2) / 2
    }
  })
}

/**
 * Divides an area by value, largest first, into parts that are as square as
 * possible (Bruls, Huizing and van Wijk, "Squarified Treemaps", 2000).
 */
function divide(
  line: readonly number[],
  value: Float64Array,
  { x, y, width, height }: Area
): Area[] {
  const sum = line.reduce((total, node) => total + value[node]!, 0)
  const scale = sum > 0 ? (width * height) / sum : 0
  const sizes = line.map((node) => value[node]! * scale)
  const parts: Area[] = []
  for (let start = 0; start < sizes.length;) {
    const side = Math.min(width, height)
    let total = sizes[start]!
    let end = start + 1
    /** How far the worst part of a row is from a square. */
    const worst = (least: number, all: number) =>
      least <= 0 || all <= 0
        ? Infinity
        : Math.max(
            (side * side * sizes[start]!) / (all * all),
            (all * all) / (side * side * least)
          )
    while (
      end < sizes.length &&
      worst(sizes[end]!, total + sizes[end]!) <= worst(sizes[end - 1]!, total)
    )
      total += sizes[end++]!
    const thick = side > 0 ? Math.min(total / side, Math.max(width, height)) : 0
    let at = 0
    for (; start < end; start++) {
      const long = total > 0 ? (sizes[start]! / total) * side : 0
      parts.push(
        width >= height
          ? { x, y: y + at, width: thick, height: long }
          : { x: x + at, y, width: long, height: thick }
      )
      at += long
    }
    if (width >= height) {
      x += thick
      width = Math.max(0, width - thick)
    } else {
      y += thick
      height = Math.max(0, height - thick)
    }
  }
  return parts
}
