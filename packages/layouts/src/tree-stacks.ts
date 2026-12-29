import type { Point } from '@graphspotlight/core'
import { span } from './tree-contours.js'
import type { LayoutEdgeRoute, LayoutInput, LayoutSize } from './types.js'

/** Distance between the line along a stack and its nodes. */
const STACK_INDENT = 16
/** Smallest distance between that line and whatever is on its other side. */
const LINE_CLEARANCE = 8

interface StackColumn {
  /** Where the line along this column runs, from the start of the stack. */
  readonly line: number
  readonly keys: readonly string[]
}

/** Childless siblings below each other, in one or more columns. */
export interface LeafStack {
  readonly width: number
  readonly columns: readonly StackColumn[]
}

export interface LeafStackOptions {
  readonly crossSpan: (key: string) => number
  readonly gap: number
  readonly maxRows: number
}

/** Places a group of leaves in columns of equal length, one after the other. */
export function stackLeaves(
  leaves: readonly string[],
  { crossSpan, gap, maxRows }: LeafStackOptions
): LeafStack {
  const rows = Math.ceil(leaves.length / Math.ceil(leaves.length / maxRows))
  const lead = Math.max(0, LINE_CLEARANCE - gap)
  const columns: StackColumn[] = []
  let width = 0
  for (let first = 0; first < leaves.length; first += rows) {
    const keys = leaves.slice(first, first + rows)
    if (first > 0) width += gap
    const line = width + lead
    columns.push({ line, keys })
    width = span(line + STACK_INDENT + Math.max(...keys.map(crossSpan)))
  }
  return { width, columns }
}

/**
 * Calls `place` with the cross and primary center of every stacked node. Nodes
 * with a name below them stand in line, and the name has room above the next one.
 */
export function placeStack(
  stack: LeafStack,
  start: number,
  firstCenter: number,
  options: Pick<LeafStackOptions, 'crossSpan' | 'gap'> & {
    readonly primarySpan: (key: string) => number
    /** The room that the name below a node needs, or undefined without one. */
    readonly nameSpan: (key: string) => number | undefined
    readonly place: (key: string, cross: number, primary: number) => void
  }
): void {
  for (const { line, keys } of stack.columns) {
    let primary = firstCenter - options.primarySpan(keys[0]) / 2
    const widest = Math.max(...keys.map(options.crossSpan))
    for (const key of keys) {
      const height = options.primarySpan(key)
      const name = options.nameSpan(key)
      const width = name === undefined ? options.crossSpan(key) : widest
      options.place(
        key,
        start + line + STACK_INDENT + width / 2,
        primary + height / 2
      )
      primary = span(primary + height + Math.max(options.gap, name ?? 0))
    }
  }
}

/** Where an edge turns on its way to a child, before components are packed. */
export interface TreeElbow {
  /** On the line between two ranks where the edges of one parent spread out. */
  readonly bus: Point
  /** On the line along a stack, or null for a child outside of a stack. */
  readonly line: Point | null
}

/**
 * Whether the straight line between a parent and a child would pass behind
 * another node. Only nodes on the levels of the two can be in the way.
 */
export function hasBlockedTreeEdge({
  levels,
  parentOf,
  sizes,
  horizontal,
  center
}: {
  readonly levels: readonly (readonly string[])[]
  readonly parentOf: ReadonlyMap<string, string>
  readonly sizes: ReadonlyMap<string, LayoutSize>
  readonly horizontal: boolean
  readonly center: (key: string) => Point
}): boolean {
  const boxes = new Map<string, TreeBox>()
  const rowOf = new Map<string, TreeRow>()
  for (const level of levels) {
    const row: TreeRow = { boxes: [], half: 0, breadth: 0, places: new Map() }
    for (const key of level) {
      const { width, height } = sizes.get(key) ?? { width: 0, height: 0 }
      const { x, y } = center(key)
      const box = horizontal
        ? { cross: y, primary: x, breadth: height / 2, depth: width / 2 }
        : { cross: x, primary: y, breadth: width / 2, depth: height / 2 }
      boxes.set(key, box)
      row.boxes.push(box)
      row.half = Math.max(row.half, box.depth)
      row.breadth = Math.max(row.breadth, box.breadth)
      rowOf.set(key, row)
    }
    row.boxes.sort((a, b) => a.cross - b.cross)
    row.boxes.forEach((box, at) => row.places.set(box, at))
  }
  for (const [child, parent] of parentOf) {
    const from = boxes.get(parent)!
    const to = boxes.get(child)!
    const length = to.primary - from.primary
    if (length === 0) continue
    const slope = (to.cross - from.cross) / length
    for (const [end, row] of [
      [from, rowOf.get(parent)!],
      [to, rowOf.get(child)!]
    ] as const) {
      // Toward the other end of the edge.
      const step =
        end === from
          ? Math.sign(to.cross - end.cross)
          : Math.sign(from.cross - end.cross)
      if (step === 0) continue
      // Walk along the row as long as the line has not left it.
      const reach = Math.abs(slope) * row.half
      let at = row.places.get(end)! + step
      for (; at >= 0 && at < row.boxes.length; at += step) {
        const box = row.boxes[at]
        const aside = Math.abs(box.cross - end.cross)
        // Where the line is as far aside as the near and the far border.
        const near = Math.max(0, aside - box.breadth + 1) / Math.abs(slope)
        if (near < box.depth - 1) return true
        if (aside - row.breadth > reach) break
      }
    }
  }
  return false
}

interface TreeRow {
  readonly boxes: TreeBox[]
  readonly places: Map<TreeBox, number>
  /** Half the size of its largest node along and across the tree. */
  half: number
  breadth: number
}

interface TreeBox {
  readonly cross: number
  readonly primary: number
  /** Half the size across and along the tree. */
  readonly breadth: number
  readonly depth: number
}

/**
 * Right-angled routes from each parent to its children. An edge that is already
 * a straight line along the tree gets no route.
 */
export function routeTreeEdges(
  snapshot: Pick<LayoutInput, 'edges'>,
  options: {
    readonly treeEdges: ReadonlySet<string>
    readonly depth: ReadonlyMap<string, number>
    readonly horizontal: boolean
    readonly elbows: ReadonlyMap<string, TreeElbow>
    /** The final position of a node. */
    readonly center: (key: string) => Point
    /** How far packing moved the component of a node. */
    readonly shift: (key: string) => Point
  }
): readonly LayoutEdgeRoute[] {
  const { treeEdges, depth, horizontal, elbows, center, shift } = options
  // `cross` runs along the ranks of the tree and `primary` across them.
  const at = (cross: number, primary: number): Point =>
    Object.freeze(
      horizontal ? { x: primary, y: cross } : { x: cross, y: primary }
    )
  const axes = ({ x, y }: Point): [cross: number, primary: number] =>
    horizontal ? [y, x] : [x, y]
  const routes: LayoutEdgeRoute[] = []
  for (const { id, key, sourceKey, targetKey } of snapshot.edges) {
    if (!treeEdges.has(key)) continue
    const down = depth.get(sourceKey)! < depth.get(targetKey)!
    const [parentKey, childKey] = down
      ? [sourceKey, targetKey]
      : [targetKey, sourceKey]
    const parent = center(parentKey)
    const child = center(childKey)
    const { bus, line } = elbows.get(childKey)!
    const [parentCross] = axes(parent)
    const [childCross, childPrimary] = axes(child)
    const [shiftCross, shiftPrimary] = axes(shift(childKey))
    const busPrimary = axes(bus)[1] + shiftPrimary
    const points = [parent]
    if (line) {
      const lineCross = axes(line)[0] + shiftCross
      points.push(
        at(parentCross, busPrimary),
        at(lineCross, busPrimary),
        at(lineCross, childPrimary)
      )
    } else if (Math.abs(parentCross - childCross) > 1e-6)
      points.push(at(parentCross, busPrimary), at(childCross, busPrimary))
    else continue
    points.push(child)
    routes.push(
      Object.freeze({
        id,
        key,
        kind: 'polyline' as const,
        points: Object.freeze(down ? points : points.reverse())
      })
    )
  }
  return Object.freeze(routes)
}
