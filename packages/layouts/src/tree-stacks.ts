import type { Point } from '@graphspotlight/core'
import { span } from './tree-contours.js'
import type { LayoutEdgeRoute, LayoutInput } from './types.js'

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

/** Calls `place` with the cross and primary center of every stacked node. */
export function placeStack(
  stack: LeafStack,
  start: number,
  firstCenter: number,
  options: Pick<LeafStackOptions, 'crossSpan' | 'gap'> & {
    readonly primarySpan: (key: string) => number
    readonly place: (key: string, cross: number, primary: number) => void
  }
): void {
  for (const { line, keys } of stack.columns) {
    let primary = firstCenter - options.primarySpan(keys[0]) / 2
    for (const key of keys) {
      const height = options.primarySpan(key)
      options.place(
        key,
        start + line + STACK_INDENT + options.crossSpan(key) / 2,
        primary + height / 2
      )
      primary = span(primary + height + options.gap)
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
