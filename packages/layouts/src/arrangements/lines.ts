import type { Point } from '@graphspotlight/core'

import {
  arrangement,
  countLinks,
  gap,
  groupNodes,
  largest,
  oneOf,
  outerRadius,
  sortedBy,
  type ArrangementOptions,
  type DirectLayout,
  type Draft,
  type NodeField
} from './arrange.js'
import { flowRanks } from './ranks.js'

export interface OrderedLayoutOptions<N = unknown> extends ArrangementOptions {
  /** Sorts the nodes, smallest value first. */
  readonly order?: NodeField<N, string | number>
}

export interface ArcLayoutOptions<N = unknown> extends OrderedLayoutOptions<N> {
  /** `'LR'` (default) places the nodes in a row, `'TB'` in a column. */
  readonly direction?: 'LR' | 'TB'
  /**
   * `'one'` (default) draws all arcs on one side. `'both'` puts edges that lead
   * back to an earlier node on the other side.
   */
  readonly sides?: 'one' | 'both'
}

/** Tries for a line order with short arcs. */
const LINE_SWEEPS = 30

/**
 * Creates an arc diagram: all nodes in one line, connected by half circles.
 * Without `order`, linked nodes come close to each other.
 */
export function createArcLayout<N = unknown, E = unknown>(
  options: ArcLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const { order, direction = 'LR', sides = 'one' } = options
  const nodeGap = options.nodeGap ?? 24
  oneOf(direction, ['LR', 'TB'], 'direction')
  oneOf(sides, ['one', 'both'], 'sides')
  return arrangement({ name: 'arc', options, routes: true }, (draft) => {
    const horizontal = direction === 'LR'
    const size = horizontal ? draft.width : draft.height
    const line =
      order === undefined ? shortLine(draft) : sortedBy(draft.nodes, order)
    const along = horizontal ? draft.x : draft.y
    let at = 0
    for (const node of line) {
      along[node] = at + size[node]! / 2
      at += size[node]! + nodeGap
    }
    if (!draft.wantsRoutes) return
    const drawn = new Map<string, number>()
    for (const link of draft.links) {
      const start = along[link.source]!
      const end = along[link.target]!
      const other = sides === 'both' && end < start
      // Edges between the same two nodes get arcs of different heights.
      const pair = `${Math.min(start, end)} ${Math.max(start, end)} ${other}`
      const earlier = drawn.get(pair) ?? 0
      drawn.set(pair, earlier + 1)
      const radius = (end - start) / 2
      const rise = Math.abs(radius) * 0.85 ** earlier * (other ? 1 : -1)
      const steps = Math.min(
        64,
        12 + Math.ceil(Math.sqrt(Math.abs(radius)) * 2)
      )
      const points: Point[] = []
      for (let step = 0; step <= steps; step++) {
        const angle = (Math.PI * step) / steps
        const position = start + radius * (1 - Math.cos(angle))
        const height = step === steps ? 0 : Math.sin(angle) * rise
        points.push(
          horizontal ? { x: position, y: height } : { x: -height, y: position }
        )
      }
      draft.route(link, points)
    }
  })
}

/** An order in which linked nodes are near each other. */
function shortLine(draft: Draft<unknown, unknown>): number[] {
  const { nodes, links } = draft
  const neighbors = nodes.map((): number[] => [])
  for (const { source, target } of links) {
    neighbors[source]!.push(target)
    neighbors[target]!.push(source)
  }
  // Start with one connected part after the other, from its edge inwards.
  let line: number[] = []
  const seen = new Uint8Array(nodes.length)
  const visit = (start: number): number[] => {
    const part = [start]
    seen[start] = 1
    for (const node of part)
      for (const other of [...neighbors[node]!].sort(
        (a, b) => neighbors[a]!.length - neighbors[b]!.length || a - b
      )) {
        if (seen[other]) continue
        seen[other] = 1
        part.push(other)
      }
    return part
  }
  nodes.forEach((_, node) => {
    if (seen[node]) return
    const part = visit(node)
    for (const member of part) seen[member] = 0
    line.push(...visit(part[part.length - 1]!))
  })
  const place = new Float64Array(nodes.length)
  const measure = (order: readonly number[]) => {
    order.forEach((node, index) => (place[node] = index))
    return links.reduce(
      (sum, { source, target }) =>
        sum + Math.abs(place[source]! - place[target]!),
      0
    )
  }
  let best = line
  let shortest = measure(line)
  for (let sweep = 0; sweep < LINE_SWEEPS; sweep++) {
    const goal = nodes.map((_, node) => {
      const near = neighbors[node]!
      if (near.length === 0) return place[node]!
      let sum = place[node]!
      for (const other of near) sum += place[other]!
      return sum / (near.length + 1)
    })
    line = [...line].sort((a, b) => goal[a]! - goal[b]! || a - b)
    const length = measure(line)
    if (length < shortest) {
      shortest = length
      best = line
    }
  }
  return best
}

export type SpiralLayoutOptions<N = unknown> = OrderedLayoutOptions<N>

/**
 * Creates a layout along a spiral. It shows a long sequence in little space,
 * such as events or a ranking. Without `order`, nodes keep their input order.
 */
export function createSpiralLayout<N = unknown, E = unknown>(
  options: SpiralLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const nodeGap = options.nodeGap ?? 16
  return arrangement({ name: 'spiral', options }, (draft) => {
    const line = sortedBy(draft.nodes, options.order)
    const radii = line.map((node) => outerRadius(draft, node))
    const turn = largest(radii) * 2 + nodeGap
    // Neighboring turns come a little closer than `turn` near the middle.
    const growth = (turn * 1.02) / (2 * Math.PI)
    let angle = 2 * Math.PI
    line.forEach((node, index) => {
      if (index === 0) return
      if (index > 1) {
        const needed = radii[index - 1]! + radii[index]! + nodeGap
        const from = angle
        const distance = (to: number) =>
          Math.hypot(
            growth * to * Math.cos(to) - growth * from * Math.cos(from),
            growth * to * Math.sin(to) - growth * from * Math.sin(from)
          )
        // A chord is shorter than the way along the spiral.
        let low = from
        let high = from + Math.min(Math.PI, needed / (growth * from))
        while (distance(high) < needed && high < from + Math.PI) high += 0.1
        for (let step = 0; step < 30; step++) {
          const middle = (low + high) / 2
          if (distance(middle) < needed) low = middle
          else high = middle
        }
        angle = high
      }
      draft.x[node] = growth * angle * Math.cos(angle)
      draft.y[node] = growth * angle * Math.sin(angle)
    })
  })
}

export type HoneycombLayoutOptions<N = unknown> = OrderedLayoutOptions<N>

/**
 * Creates a compact layout of hexagonal cells around the first node. Without
 * `order`, the node with the most links is in the middle.
 */
export function createHoneycombLayout<N = unknown, E = unknown>(
  options: HoneycombLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const nodeGap = options.nodeGap ?? 20
  return arrangement({ name: 'honeycomb', options }, (draft) => {
    const { nodes, width, height } = draft
    const linked = countLinks(draft)
    const line =
      options.order === undefined
        ? nodes
            .map((_, node) => node)
            .sort((a, b) => linked[b]! - linked[a]! || a - b)
        : sortedBy(nodes, options.order)
    // Rows shift by half a cell. These proportions make all six sides equal.
    const row = largest(height) + nodeGap
    const cell = Math.max(largest(width) + nodeGap, (row * 2) / Math.sqrt(3))
    const sides = [
      [-1, 1],
      [-1, 0],
      [0, -1],
      [1, -1],
      [1, 0],
      [0, 1]
    ] as const
    let index = 1
    for (let ring = 1; index < line.length; ring++) {
      let column = ring
      let down = 0
      for (const [right, lower] of sides)
        for (let step = 0; step < ring && index < line.length; step++) {
          const node = line[index++]!
          draft.x[node] = (column + down / 2) * cell
          draft.y[node] = down * row
          column += right
          down += lower
        }
    }
  })
}

export interface SnakeLayoutOptions<
  N = unknown
> extends OrderedLayoutOptions<N> {
  /** Nodes in one row. Default: about as wide as high. */
  readonly columns?: number
  /** Space between two rows. Default 48. */
  readonly rowGap?: number
}

/**
 * Creates a layout for long chains. Rows run left to right and right to left in
 * turns, so each step is next to the one before. Without `order`, nodes follow
 * the direction of the edges.
 */
export function createSnakeLayout<N = unknown, E = unknown>(
  options: SnakeLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const nodeGap = options.nodeGap ?? 48
  const rowGap = gap(options.rowGap ?? 48, 'rowGap')
  const wanted = options.columns
  if (wanted !== undefined && (!Number.isSafeInteger(wanted) || wanted < 1))
    throw new RangeError('columns must be a whole number of at least 1.')
  return arrangement({ name: 'snake', options }, (draft) => {
    const { nodes, width, height } = draft
    const line =
      options.order === undefined
        ? chainOrder(draft)
        : sortedBy(nodes, options.order)
    const cell = largest(width) + nodeGap
    const columns =
      wanted ??
      Math.max(
        1,
        Math.round(
          Math.sqrt((line.length * 1.6 * (largest(height) + rowGap)) / cell)
        )
      )
    let top = 0
    for (let start = 0; start < line.length; start += columns) {
      const row = line.slice(start, start + columns)
      const tall = largest(row.map((node) => height[node]!))
      const back = (start / columns) % 2 === 1
      row.forEach((node, index) => {
        draft.x[node] = (back ? columns - 1 - index : index) * cell
        draft.y[node] = top + tall / 2
      })
      top += tall + rowGap
    }
  })
}

/** Follows each chain to its end before the next one starts. */
function chainOrder(draft: Draft<unknown, unknown>): number[] {
  const { rank, order } = flowRanks(draft)
  const waiting = new Uint32Array(rank.length)
  const next = draft.nodes.map((): number[] => [])
  for (const { source, target } of draft.links) {
    if (rank[source]! >= rank[target]!) continue
    next[source]!.push(target)
    waiting[target]!++
  }
  const line: number[] = []
  const ready = order.filter((node) => waiting[node] === 0).reverse()
  while (ready.length > 0) {
    const node = ready.pop()!
    line.push(node)
    for (const target of next[node]!.reverse())
      if (--waiting[target]! === 0) ready.push(target)
  }
  return line
}

export interface HiveLayoutOptions<N = unknown> extends ArrangementOptions {
  /** Nodes with the same value share an axis. Two to six values work best. */
  readonly axis: NodeField<N, string | number | null | undefined>
  /** Axes in clockwise order, the first one on top. */
  readonly axisOrder?: readonly (string | number)[]
  /** Sorts the nodes of an axis from the middle outwards. Default: by links. */
  readonly order?: NodeField<N, string | number>
  /** Free space around the middle. Default 60. */
  readonly innerRadius?: number
}

/**
 * Creates a hive plot: one axis for each kind of node, like the spokes of a
 * wheel, with curved edges between them. The same data always gives the same
 * picture, which makes two networks comparable.
 */
export function createHiveLayout<N = unknown, E = unknown>(
  options: HiveLayoutOptions<N>
): DirectLayout<N, E> {
  const nodeGap = options.nodeGap ?? 12
  const inner = gap(options.innerRadius ?? 60, 'innerRadius')
  return arrangement({ name: 'hive', options, routes: true }, (draft) => {
    const { nodes } = draft
    const groups = groupNodes(nodes, options.axis, options.axisOrder)
    const count = groups.ids.length
    const linked = countLinks(draft)
    const sorted = sortedBy(nodes, options.order)
    const rank = new Uint32Array(nodes.length)
    sorted.forEach((node, index) => (rank[node] = index))
    // The first nodes of two axes must not touch in the middle.
    const widest = largest(nodes.map((_, node) => outerRadius(draft, node)))
    const start = Math.max(
      inner,
      count > 1 ? (widest * 2 + nodeGap) / 2 / Math.sin(Math.PI / count) : 0
    )
    const angle = new Float64Array(nodes.length)
    const radius = new Float64Array(nodes.length)
    groups.members.forEach((members, index) => {
      const turn = (2 * Math.PI * index) / count - Math.PI / 2
      const line = [...members].sort((a, b) =>
        options.order === undefined
          ? linked[a]! - linked[b]! || a - b
          : rank[a]! - rank[b]!
      )
      let at = start
      line.forEach((node, position) => {
        const size = outerRadius(draft, node)
        if (position > 0) at += size
        angle[node] = turn
        radius[node] = at
        draft.x[node] = Math.cos(turn) * at
        draft.y[node] = Math.sin(turn) * at
        at += size + nodeGap
      })
    })
    if (!draft.wantsRoutes) return
    for (const link of draft.links) {
      const { source, target } = link
      const from = angle[source]!
      let turn = angle[target]! - from
      if (turn > Math.PI + 1e-9) turn -= 2 * Math.PI
      if (turn < -Math.PI - 1e-9) turn += 2 * Math.PI
      const same = Math.abs(turn) < 1e-9
      const distance = radius[target]! - radius[source]!
      const points: Point[] = []
      const steps = 24
      for (let step = 0; step <= steps; step++) {
        const part = step / steps
        const smooth = part * part * (3 - 2 * part)
        const away = radius[source]! + distance * (same ? part : smooth)
        // Edges within an axis bend to its side.
        const bow = same
          ? (Math.sin(Math.PI * part) * Math.abs(distance) * 0.35) / away
          : 0
        const direction = from + turn * part + bow
        points.push({
          x: Math.cos(direction) * away,
          y: Math.sin(direction) * away
        })
      }
      draft.route(link, points)
    }
  })
}
