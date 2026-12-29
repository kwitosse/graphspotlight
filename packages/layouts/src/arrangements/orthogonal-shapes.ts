import type { Point } from '@graphspotlight/core'

/** Fewer leaves find a side of their node without help. */
const MIN_LEAVES = 7
const MIN_WAYS = 3
/** Other edges for which the outer side of an end has room. */
const MAX_OTHERS = 3
/** Longer ways make a tall and empty shape. */
const MAX_WAY_LENGTH = 4
/** A line ends at least this far from the corner of a node. */
const CORNER = 6
/** Width divided by height, close to that of most graph views. */
const ASPECT_RATIO = 1.6

export interface Size {
  readonly width: number
  readonly height: number
}

/**
 * Nodes that always look the same: many leaves of one node, or ways side by side
 * between two nodes. Their edges share lines and need no search.
 */
export interface Shape {
  /** The node with leaves, or the upper and the lower end of all ways. */
  readonly ends: readonly number[]
  /** The nodes of each way from the upper to the lower end, or single leaves. */
  readonly ways: readonly (readonly number[])[]
}

/** Finds shapes in the pairs of linked nodes. No node is in two of them. */
export function findShapes(
  count: number,
  links: readonly { readonly source: number; readonly target: number }[],
  /** Only nodes with the same home can form a shape. */
  homeOf: (node: number) => unknown
): Shape[] {
  const neighbors: number[][] = Array.from({ length: count }, () => [])
  for (const { source, target } of links) {
    neighbors[source]!.push(target)
    neighbors[target]!.push(source)
  }
  const shapes: Shape[] = []
  const add = (ends: number[], ways: number[][], least: number) => {
    const home = homeOf(ends[0]!)
    const own = ways.filter((way) => way.every((node) => homeOf(node) === home))
    if (own.length >= least && ends.every((node) => homeOf(node) === home))
      shapes.push({ ends, ways: own })
  }
  neighbors.forEach((others, node) => {
    const leaves = others.filter((other) => neighbors[other]!.length === 1)
    add(
      [node],
      leaves.map((leaf) => [leaf]),
      MIN_LEAVES
    )
  })
  // Ways from each node over nodes that only lead on.
  neighbors.forEach((others, node) => {
    const waysTo = new Map<number, number[][]>()
    if (others.length < MIN_WAYS) return
    for (const first of others) {
      const way: number[] = []
      let before = node
      let at = first
      while (
        way.length <= MAX_WAY_LENGTH &&
        neighbors[at]!.length === 2 &&
        at !== node
      ) {
        way.push(at)
        const [a, b] = neighbors[at]!
        const next = a === before ? b! : a!
        before = at
        at = next
      }
      // The smaller number is the upper end, so each shape is found once.
      if (way.length === 0 || way.length > MAX_WAY_LENGTH || at <= node)
        continue
      const ways = waysTo.get(at)
      if (ways) ways.push(way)
      else waysTo.set(at, [way])
    }
    for (const [end, ways] of waysTo) {
      // One edge between the ends fits into the middle, more do not.
      if (others.filter((other) => other === end).length > 1) continue
      // Only the outer side of each end is free for its other edges.
      const most = Math.max(
        others.length - ways.length,
        neighbors[end]!.length - ways.length
      )
      if (most > MAX_OTHERS) continue
      add([node, end], ways, MIN_WAYS)
    }
  })
  const taken = new Set<number>()
  return shapes
    .sort((a, b) => b.ways.length - a.ways.length)
    .filter(({ ends, ways }) => {
      const nodes = [...ends, ...ways.flat()]
      if (nodes.some((node) => taken.has(node))) return false
      for (const node of nodes) taken.add(node)
      return true
    })
}

export interface PlacedShape {
  /** The middle of each node, with the first end at 0, 0. */
  readonly places: ReadonlyMap<number, Point>
  /** The direction of the lines that edges share. */
  readonly trunk: 'x' | 'y'
}

export function placeShape(
  shape: Shape,
  sizeOf: (node: number) => Size,
  nodeGap: number,
  hasMiddle: boolean
): PlacedShape {
  return shape.ends.length === 1
    ? placeLeaves(shape, sizeOf, nodeGap)
    : { places: placeWays(shape, sizeOf, nodeGap, hasMiddle), trunk: 'x' }
}

/**
 * Leaves in rows on both sides of a line through their node. The second row is
 * moved by half a step, so that its edges run between the leaves of the first.
 */
function placeLeaves(
  { ends: [hub], ways }: Shape,
  sizeOf: (node: number) => Size,
  nodeGap: number
): PlacedShape {
  const leaves = ways.flat()
  const own = sizeOf(hub!)
  const wide = Math.max(...leaves.map((leaf) => sizeOf(leaf).width))
  const high = Math.max(...leaves.map((leaf) => sizeOf(leaf).height))
  // Four leaves at each place: on both sides of the node and of the line.
  const places = Math.ceil(leaves.length / 4)
  let best: { size: number; trunk: 'x' | 'y'; at: At } | undefined
  for (const trunk of ['x', 'y'] as const)
    for (const rows of [1, 2]) {
      // Sizes along the line and across it.
      const [node, along, across] =
        trunk === 'x' ? [own.width, wide, high] : [own.height, high, wide]
      const at = (place: number) => ({
        along:
          node / 2 + nodeGap + along / 2 + (place / rows) * (along + nodeGap),
        across: nodeGap / 2 + across / 2 + (place % rows) * (across + nodeGap)
      })
      const length = 2 * at(places - 1).along + along
      const breadth = 2 * at(rows - 1).across + across
      const [width, height] =
        trunk === 'x' ? [length, breadth] : [breadth, length]
      const size = Math.max(width / ASPECT_RATIO, height)
      if (!best || size < best.size - 1e-6) best = { size, trunk, at }
    }
  const { trunk, at } = best!
  return {
    trunk,
    places: new Map<number, Point>([
      [hub!, { x: 0, y: 0 }],
      ...leaves.map((leaf, index): [number, Point] => {
        const place = at(index >> 2)
        const along = index % 2 ? place.along : -place.along
        const across = index & 2 ? place.across : -place.across
        return [
          leaf,
          trunk === 'x' ? { x: along, y: across } : { x: across, y: along }
        ]
      })
    ])
  }
}

type At = (place: number) => { along: number; across: number }

/** Ways side by side in columns between their two ends. */
function placeWays(
  { ends: [top, bottom], ways }: Shape,
  sizeOf: (node: number) => Size,
  nodeGap: number,
  hasMiddle: boolean
): Map<number, Point> {
  const [upper, lower] = [sizeOf(top!), sizeOf(bottom!)]
  const wide = Math.max(...ways.flat().map((node) => sizeOf(node).width))
  const high = Math.max(...ways.flat().map((node) => sizeOf(node).height))
  const step = wide + nodeGap
  /** Moves a line outwards that would run along the side of an end. */
  const clear = (x: number): number => {
    for (const { width } of [upper, lower])
      if (x > width / 2 - CORNER && x < width / 2 + nodeGap / 2)
        return width / 2 + nodeGap / 2
    return x
  }
  // The longest way stays in the middle if no edge needs that place.
  const order = [...ways].sort((a, b) => b.length - a.length)
  const length = order[0]!.length
  const middle = !hasMiddle && order.length % 2 ? order.shift() : undefined
  const pitch = high + nodeGap
  const start = upper.height / 2 + nodeGap + high / 2
  const end = start + (length - 1) * pitch + high / 2 + nodeGap
  const places = new Map<number, Point>([
    [top!, { x: 0, y: 0 }],
    [bottom!, { x: 0, y: end + lower.height / 2 }]
  ])
  const put = (way: readonly number[], x: number) =>
    way.forEach((node, index) =>
      places.set(node, {
        x,
        y: start + (index + (length - way.length) / 2) * pitch
      })
    )
  if (middle) put(middle, 0)
  let x = clear(middle || hasMiddle ? step : step / 2)
  order.forEach((way, index) => {
    put(way, index % 2 ? x : -x)
    if (index % 2) x = clear(x + step)
  })
  return places
}

/** The way from an end of a shape to another node: along the shared line first. */
export function routeInShape(
  end: Point,
  other: Point,
  trunk: 'x' | 'y'
): Point[] {
  const corner =
    trunk === 'x' ? { x: other.x, y: end.y } : { x: end.x, y: other.y }
  return end.x === other.x || end.y === other.y
    ? [end, other]
    : [end, corner, other]
}
