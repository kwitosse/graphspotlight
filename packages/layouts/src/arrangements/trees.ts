import type { Point } from '@graphspotlight/core'

import {
  FLOW_DIRECTIONS,
  arrangement,
  axes,
  gap,
  largest,
  oneOf,
  outerRadius,
  type DirectLayout
} from './arrange.js'
import type { TreeLayoutDirection } from '../tree.js'
import {
  growForest,
  preorder,
  type Forest,
  type TreeArrangementOptions
} from './forest.js'
import { smallestCircle } from '../circle-packing.js'

export interface MindMapLayoutOptions<
  N = unknown
> extends TreeArrangementOptions<N> {
  /** `'LR'` (default) grows to the left and right, `'TB'` up and down. */
  readonly direction?: 'LR' | 'TB'
  /** Space between a node and its children. Default 56. */
  readonly levelGap?: number
}

/**
 * Creates a mind map: the root in the middle and its branches on both sides,
 * with about the same height.
 */
export function createMindMapLayout<N = unknown, E = unknown>(
  options: MindMapLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const { direction = 'LR' } = options
  const nodeGap = options.nodeGap ?? 16
  const levelGap = gap(options.levelGap ?? 56, 'levelGap')
  oneOf(direction, ['LR', 'TB'], 'direction')
  return arrangement({ name: 'mind-map', options }, (draft) => {
    const forest = growForest(draft, options)
    const { children, roots, order } = forest
    const { alongSize, acrossSize, put } = axes(draft, direction)
    const { room, inside } = branchRoom(forest, acrossSize, nodeGap)
    let top = 0
    const along = new Float64Array(draft.nodes.length)
    const start = new Float64Array(draft.nodes.length)
    const side = new Int8Array(draft.nodes.length)
    const sum = (nodes: readonly number[]) =>
      nodes.reduce((total, node) => total + room[node]! + nodeGap, 0) -
      (nodes.length > 0 ? nodeGap : 0)
    for (const root of roots) {
      const all = children[root]!
      // The first branches go to the right, the others to the left.
      const total = sum(all)
      let split = 0
      let height = 0
      while (split < all.length) {
        const more = room[all[split]!]! + nodeGap
        if (
          split > 0 &&
          Math.abs(2 * (height + more) - total) >= Math.abs(2 * height - total)
        )
          break
        height += more
        split++
      }
      const halves = [all.slice(0, split), all.slice(split).reverse()]
      const tall = Math.max(acrossSize[root]!, ...halves.map(sum))
      put(root, 0, top + tall / 2)
      halves.forEach((half, index) => {
        let at = top + (tall - sum(half)) / 2
        for (const child of half) {
          side[child] = index === 0 ? 1 : -1
          start[child] = at
          at += room[child]! + nodeGap
        }
      })
      top += tall + nodeGap * 3
    }
    for (const node of order) {
      const parent = forest.parent[node]!
      if (parent < 0) continue
      const direction = side[node]!
      along[node] =
        along[parent]! +
        direction * (alongSize[parent]! / 2 + levelGap + alongSize[node]! / 2)
      put(node, along[node]!, start[node]! + room[node]! / 2)
      let at = start[node]! + (room[node]! - inside[node]!) / 2
      for (const child of children[node]!) {
        side[child] = direction
        start[child] = at
        at += room[child]! + nodeGap
      }
    }
  })
}

/** How much room each branch needs across the reading direction. */
function branchRoom(
  { order, children }: Forest<unknown>,
  size: Float64Array,
  space: number
): { readonly room: Float64Array; readonly inside: Float64Array } {
  const room = new Float64Array(size.length)
  const inside = new Float64Array(size.length)
  for (let at = order.length - 1; at >= 0; at--) {
    const node = order[at]!
    let total = 0
    for (const child of children[node]!) total += room[child]! + space
    inside[node] = Math.max(0, total - space)
    room[node] = Math.max(size[node]!, inside[node]!)
  }
  return { room, inside }
}

export type BalloonLayoutOptions<N = unknown> = TreeArrangementOptions<N>

/**
 * Creates a balloon tree: every node has its children in a circle around it.
 * Branches stay visible as separate bubbles, also in large trees.
 */
export function createBalloonLayout<N = unknown, E = unknown>(
  options: BalloonLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const nodeGap = options.nodeGap ?? 16
  return arrangement({ name: 'balloon', options }, (draft) => {
    const { children, roots, order, parent } = growForest(draft, options)
    const count = draft.nodes.length
    // Each branch lies in a circle, with its first node to the left of the middle.
    const reach = new Float64Array(count)
    const offset = new Float64Array(count)
    const angle = new Float64Array(count)
    const distance = new Float64Array(count)
    for (let at = order.length - 1; at >= 0; at--) {
      const node = order[at]!
      const inner = outerRadius(draft, node)
      const branches = children[node]!
      reach[node] = inner
      if (branches.length === 0) continue
      const top = parent[node]! < 0
      const sizes = branches.map((child) => reach[child]! + nodeGap / 2)
      const widest = largest(sizes)
      // The way back to the parent stays free.
      const free = top ? 2 * Math.PI : 2 * Math.PI - Math.PI / 3
      const share = (radius: number) =>
        sizes.reduce(
          (sum, size) => sum + 2 * Math.asin(Math.min(1, size / radius)),
          0
        )
      let low = Math.max(inner + nodeGap / 2 + widest, widest)
      if (low === 0) low = 1
      let high = low
      while (share(high) > free) high *= 2
      for (let step = 0; step < 40 && high > low; step++) {
        const middle = (low + high) / 2
        if (share(middle) > free) low = middle
        else high = middle
      }
      const spare = (free - share(high)) / branches.length
      // At the top, the circle is closed. Below, it opens towards the parent.
      let turn = top ? -Math.PI / 2 : -free / 2
      branches.forEach((child, index) => {
        const half = Math.asin(Math.min(1, sizes[index]! / high)) + spare / 2
        if (index > 0 || !top) turn += half
        angle[child] = turn
        distance[child] = high
        turn += half
      })
      if (top) {
        reach[node] = high + widest
        continue
      }
      const around = smallestCircle(
        Float64Array.from([
          0,
          ...branches.map((child) => Math.cos(angle[child]!) * high)
        ]),
        Float64Array.from([
          0,
          ...branches.map((child) => Math.sin(angle[child]!) * high)
        ]),
        Float64Array.from([inner, ...branches.map((child) => reach[child]!)])
      )
      // The middle must be on the line to the parent, so that turning the
      // branch keeps this node on that line.
      offset[node] = Math.max(0, around.x)
      reach[node] = Math.max(
        offset[node]! + inner,
        ...branches.map(
          (child) =>
            Math.hypot(
              Math.cos(angle[child]!) * high - offset[node]!,
              Math.sin(angle[child]!) * high
            ) + reach[child]!
        )
      )
    }
    let left = 0
    const turned = new Float64Array(count)
    for (const root of roots) {
      draft.x[root] = left + reach[root]!
      left += reach[root]! * 2 + nodeGap * 2
    }
    for (const node of order)
      for (const child of children[node]!) {
        const direction = angle[child]! + turned[node]!
        turned[child] = direction
        const away = distance[child]! - offset[child]!
        draft.x[child] = draft.x[node]! + Math.cos(direction) * away
        draft.y[child] = draft.y[node]! + Math.sin(direction) * away
      }
  })
}

export interface IndentedLayoutOptions<
  N = unknown
> extends TreeArrangementOptions<N> {
  /** How far children move to the right. Default 40. */
  readonly indent?: number
}

/**
 * Creates an indented tree, like the folders in a file manager: one node per
 * row, children below their parent and further right.
 */
export function createIndentedLayout<N = unknown, E = unknown>(
  options: IndentedLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const nodeGap = options.nodeGap ?? 12
  const indent = gap(options.indent ?? 40, 'indent')
  return arrangement({ name: 'indented', options, routes: true }, (draft) => {
    const { width, height, x, y } = draft
    const { roots, children, depth, parent, treeLinks } = growForest(
      draft,
      options
    )
    let top = 0
    for (const node of preorder(roots, children)) {
      x[node] = depth[node]! * indent + width[node]! / 2
      y[node] = top + height[node]! / 2
      top += height[node]! + nodeGap
    }
    for (const link of treeLinks) {
      const down = parent[link.target] === link.source
      const [upper, lower] = down
        ? [link.source, link.target]
        : [link.target, link.source]
      // The line leaves the parent below, near its left end.
      const line =
        x[upper]! - width[upper]! / 2 + Math.min(width[upper]!, indent) / 2
      const points = [
        { x: x[upper]!, y: y[upper]! },
        { x: line, y: y[upper]! },
        { x: line, y: y[lower]! },
        { x: x[lower]!, y: y[lower]! }
      ]
      draft.route(link, down ? points : points.reverse())
    }
  })
}

export interface DendrogramLayoutOptions<
  N = unknown
> extends TreeArrangementOptions<N> {
  /** `'linear'` (default) or `'radial'`, with all ends on one circle. */
  readonly shape?: 'linear' | 'radial'
  /** For the linear shape: the way from the root to the ends. Default `'LR'`. */
  readonly direction?: TreeLayoutDirection
  /** Space between two levels. Default 64. */
  readonly levelGap?: number
}

/**
 * Creates a dendrogram: all nodes without children end on the same line or
 * circle, whatever their depth. It suits clusterings and family trees of species.
 */
export function createDendrogramLayout<N = unknown, E = unknown>(
  options: DendrogramLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const { shape = 'linear', direction = 'LR' } = options
  const nodeGap = options.nodeGap ?? 12
  const levelGap = gap(options.levelGap ?? 64, 'levelGap')
  oneOf(shape, ['linear', 'radial'], 'shape')
  oneOf(direction, FLOW_DIRECTIONS, 'direction')
  return arrangement({ name: 'dendrogram', options, routes: true }, (draft) => {
    const forest = growForest(draft, options)
    const { roots, children, order, parent, treeLinks } = forest
    const count = draft.nodes.length
    const radial = shape === 'radial'
    const { alongSize, acrossSize, put, point } = axes(draft, direction)
    /** Steps to the farthest end below a node. */
    const level = new Uint32Array(count)
    const across = new Float64Array(count)
    for (let at = order.length - 1; at >= 0; at--) {
      const node = order[at]!
      for (const child of children[node]!)
        level[node] = Math.max(level[node]!, level[child]! + 1)
    }
    const radius = (node: number) => outerRadius(draft, node)
    const size = (node: number) =>
      radial ? radius(node) * 2 : acrossSize[node]!
    // Ends stand next to each other, each parent in the middle of its children.
    let at = 0
    for (const node of preorder(roots, children)) {
      if (children[node]!.length > 0) continue
      across[node] = at + size(node) / 2
      at += size(node) + nodeGap
    }
    for (let index = order.length - 1; index >= 0; index--) {
      const node = order[index]!
      const below = children[node]!
      if (below.length > 0)
        across[node] =
          (across[below[0]!]! + across[below[below.length - 1]!]!) / 2
    }
    // Parents can be larger than the room their ends leave them.
    const last = new Map<number, number>()
    let stretch = 1
    for (const node of [...order].sort((a, b) => across[a]! - across[b]!)) {
      const before = last.get(level[node]!)
      last.set(level[node]!, node)
      if (before === undefined) continue
      const needed = (size(before) + size(node)) / 2 + nodeGap
      const room = across[node]! - across[before]!
      if (room > 0) stretch = Math.max(stretch, needed / room)
    }
    const length = at * stretch

    const levels = largest(level) + 1
    const depth = new Float64Array(levels)
    order.forEach((node) => {
      depth[level[node]!] = Math.max(
        depth[level[node]!]!,
        radial ? size(node) : alongSize[node]!
      )
    })
    /** From the ends back to the highest root. */
    const away = new Float64Array(levels)
    for (let index = 1; index < levels; index++)
      away[index] =
        away[index - 1]! + (depth[index - 1]! + depth[index]!) / 2 + levelGap
    if (!radial) {
      for (const node of order)
        put(node, -away[level[node]!]!, across[node]! * stretch)
      const end = point(1, 0)
      for (const node of order)
        if (children[node]!.length === 0)
          draft.outward.set(node, Math.atan2(end.y, end.x))
      for (const link of treeLinks) {
        const down = parent[link.target] === link.source
        const [upper, lower] = down
          ? [link.source, link.target]
          : [link.target, link.source]
        const [from, to] = [-away[level[upper]!]!, -away[level[lower]!]!]
        const turn = from + depth[level[upper]!]! / 2 + levelGap / 2
        const [a, b] = [across[upper]! * stretch, across[lower]! * stretch]
        const points = [
          point(from, a),
          point(turn, a),
          point(turn, b),
          point(to, b)
        ]
        draft.route(link, down ? points : points.reverse())
      }
      return
    }

    // A single root is in the middle. Several share a small circle.
    const middle = roots.length === 1 ? 0 : levelGap
    let outer = Math.max(away[levels - 1]! + middle, length / (2 * Math.PI))
    // Chords are shorter than arcs, and inner circles have less room.
    const rows = new Map<number, number[]>()
    for (const node of order) {
      const row = rows.get(level[node]!)
      if (row) row.push(node)
      else rows.set(level[node]!, [node])
    }
    const single = roots.length === 1 ? roots[0]! : -1
    const angleOf = (node: number) =>
      ((across[node]! * stretch) / length) * 2 * Math.PI - Math.PI / 2
    for (const [index, row] of rows) {
      const line = row
        .filter((node) => node !== single)
        .sort((a, b) => across[a]! - across[b]!)
      line.forEach((node, position) => {
        const next = line[(position + 1) % line.length]!
        if (next === node) return
        let turn = angleOf(next) - angleOf(node)
        if (turn <= 0) turn += 2 * Math.PI
        const chord = 2 * Math.sin(Math.min(turn, Math.PI) / 2)
        const needed = radius(node) + radius(next) + nodeGap
        outer = Math.max(outer, needed / chord + away[index]!)
      })
    }
    const reach = (node: number) =>
      node === single ? 0 : outer - away[level[node]!]!
    const spot = (angle: number, distance: number): Point => ({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance
    })
    for (const node of order) {
      const { x, y } = spot(angleOf(node), reach(node))
      draft.x[node] = x
      draft.y[node] = y
      if (children[node]!.length === 0 && node !== single)
        draft.outward.set(node, Math.atan2(y, x))
    }
    for (const link of treeLinks) {
      const down = parent[link.target] === link.source
      const [upper, lower] = down
        ? [link.source, link.target]
        : [link.target, link.source]
      // From the middle, a straight line is the shortest way.
      if (upper === single) continue
      const [from, to] = [angleOf(upper), angleOf(lower)]
      const ring = reach(upper) + depth[level[upper]!]! / 2 + levelGap / 2
      const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 0.08))
      const points = [spot(from, reach(upper))]
      for (let step = 0; step <= steps; step++)
        points.push(spot(from + ((to - from) * step) / steps, ring))
      points.push(spot(to, reach(lower)))
      draft.route(link, down ? points : points.reverse())
    }
  })
}

export interface FishboneLayoutOptions<
  N = unknown
> extends TreeArrangementOptions<N> {
  /** Space between two bones. Default 48. */
  readonly boneGap?: number
}

/** How far a bone leans for each unit of its height. */
const LEAN = 0.5

/**
 * Creates a fishbone diagram, also known as Ishikawa or cause and effect: the
 * problem is the head, its categories are the bones, and the causes stand along
 * each bone. The root is the problem.
 */
export function createFishboneLayout<N = unknown, E = unknown>(
  options: FishboneLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const nodeGap = options.nodeGap ?? 16
  const boneGap = gap(options.boneGap ?? 48, 'boneGap')
  return arrangement({ name: 'fishbone', options, routes: true }, (draft) => {
    const { width, height, x, y } = draft
    const { roots, children, parent, treeLinks } = growForest(draft, options)
    /** Where a bone meets the spine. */
    const joint = new Map<number, Point>()
    const boneOf = new Map<number, number>()
    let below = 0
    for (const root of roots) {
      const bones = children[root]!.map((category) => {
        const rows = children[category]!.map((cause) =>
          preorder([cause], children)
        )
        const high = rows.map((row) =>
          largest(row.map((node) => height[node]!))
        )
        const long = rows.map((row) =>
          row.reduce((sum, node) => sum + width[node]! + nodeGap, 0)
        )
        return { category, rows, high, long }
      })
      // Bones are parallel, so one distance fits all of them.
      const spine = height[root]! / 2 + nodeGap
      const half = largest(bones.map(({ category }) => width[category]! / 2))
      const long = largest(bones.map((bone) => largest(bone.long)))
      const high = largest(
        bones.map(({ category, high }) =>
          Math.max(height[category]!, largest(high))
        )
      )
      const pitch = Math.max(
        Math.max(half * 2, long) + boneGap,
        // Rows beside each other can be at different heights of their bones.
        half + Math.max(half, long + nodeGap) + high * LEAN + nodeGap
      )
      let up = height[root]! / 2
      let down = up
      const tall = bones.map(
        ({ category, high }) =>
          high.reduce((sum, row) => sum + row + nodeGap, spine) +
          height[category]!
      )
      tall.forEach((size, index) => {
        if (index % 2 === 0) up = Math.max(up, size)
        else down = Math.max(down, size)
      })
      const level = below + up
      below = level + down + boneGap * 2
      x[root] = width[root]! / 2
      y[root] = level
      bones.forEach(({ category, rows, high }, index) => {
        const sign = index % 2 === 0 ? -1 : 1
        // Two bones share a joint, one above and one below the spine.
        const from = -boneGap - Math.floor(index / 2) * pitch
        joint.set(category, { x: from, y: level })
        let away = spine
        rows.forEach((row, line) => {
          const middle = away + high[line]! / 2
          let right = from - middle * LEAN - nodeGap
          for (const node of row) {
            x[node] = right - width[node]! / 2
            y[node] = level + sign * middle
            right -= width[node]! + nodeGap
            boneOf.set(node, category)
          }
          away += high[line]! + nodeGap
        })
        const end = away + height[category]! / 2
        x[category] = from - end * LEAN
        y[category] = level + sign * end
      })
    }
    for (const link of treeLinks) {
      const outward = parent[link.target] === link.source
      const [upper, lower] = outward
        ? [link.source, link.target]
        : [link.target, link.source]
      const points: Point[] = [{ x: x[upper]!, y: y[upper]! }]
      const bend = joint.get(lower)
      const bone = boneOf.get(lower)
      if (bend) points.push(bend)
      else if (upper === bone) {
        const away = Math.abs(y[lower]! - joint.get(bone)!.y)
        points.push({ x: joint.get(bone)!.x - away * LEAN, y: y[lower]! })
      } else continue
      points.push({ x: x[lower]!, y: y[lower]! })
      draft.route(link, outward ? points : points.reverse())
    }
  })
}
