import type { GraphBounds, Point } from '@graphspotlight/core'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import { resolveFixedNodeKeys, resolveMeasuredNodes } from './no-overlap.js'
import type {
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutResult
} from './types.js'
import {
  boundsFromGeometryBoxes,
  freezeLayoutResult,
  validatePoint
} from './utils.js'

export interface ComponentPackingOptions {
  readonly gap?: number
  /** Wrapping target; a wider component occupies its own row. */
  readonly rowWidth?: number
  readonly origin?: Point
  /** Pinning one member anchors its entire weakly connected component. */
  readonly fixedNodeKeys?: readonly string[]
  readonly maxPairChecks?: number
}

export interface PackedComponent {
  readonly nodeKeys: readonly string[]
  readonly bounds: GraphBounds
  readonly translation: Point
  readonly fixed: boolean
}

export interface ComponentPackingResult {
  readonly result: LayoutResult
  readonly components: readonly PackedComponent[]
  readonly diagnostics: {
    readonly status: 'packed' | 'fixed-conflict' | 'work-limit'
    readonly componentCount: number
    readonly movedComponents: number
    readonly fixedConflicts: number | null
    readonly pairChecks: number
  }
}

/** Translate weak components into deterministic shelves of measured padded boxes. */
export function applyComponentPacking<NodeData = unknown, EdgeData = unknown>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  candidate: LayoutResult,
  geometry: LayoutGeometrySnapshot,
  options: ComponentPackingOptions = {}
): ComponentPackingResult {
  return packMeasuredComponents(snapshot, candidate, geometry, options)
}

export function packMeasuredComponents<NodeData, EdgeData>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  candidate: LayoutResult,
  geometry: LayoutGeometrySnapshot,
  options: ComponentPackingOptions,
  reservedWidths?: ReadonlyMap<string, number>
): ComponentPackingResult {
  const measured = freezeLayoutGeometrySnapshot(geometry)
  const nodes = resolveMeasuredNodes(snapshot, candidate, measured)
  const fixed = resolveFixedNodeKeys(options.fixedNodeKeys, nodes)
  const gap = options.gap ?? 40
  if (!Number.isFinite(gap) || gap < 0) {
    throw new RangeError('Component gap must be finite and non-negative.')
  }
  if (
    options.rowWidth !== undefined &&
    (!Number.isFinite(options.rowWidth) || options.rowWidth <= 0)
  ) {
    throw new RangeError('Component row width must be finite and positive.')
  }
  const origin = options.origin ?? { x: 0, y: 0 }
  validatePoint(origin, 'Component packing origin')
  const maxPairChecks = options.maxPairChecks ?? 100000
  if (!Number.isSafeInteger(maxPairChecks) || maxPairChecks < 0) {
    throw new RangeError(
      'Component maximum pair checks must be a non-negative safe integer.'
    )
  }

  const adjacency = new Map(
    snapshot.nodes.map((node) => [node.key, [] as string[]])
  )
  for (const edge of snapshot.edges) {
    const source = adjacency.get(edge.sourceKey)
    const target = adjacency.get(edge.targetKey)
    if (source === undefined || target === undefined) {
      throw new Error(
        'Component edge endpoints must belong to the active snapshot.'
      )
    }
    source.push(edge.targetKey)
    target.push(edge.sourceKey)
  }
  const nodeByKey = new Map(nodes.map((node) => [node.key, node]))
  const visited = new Set<string>()
  const groups = [] as {
    nodes: typeof nodes
    bounds: GraphBounds
    fixed: boolean
    order: number
    translation: Point
  }[]
  for (const source of snapshot.nodes) {
    if (visited.has(source.key)) continue
    const queue = [source.key]
    visited.add(source.key)
    for (let index = 0; index < queue.length; index += 1) {
      for (const next of adjacency.get(queue[index])!) {
        if (!visited.has(next)) {
          visited.add(next)
          queue.push(next)
        }
      }
    }
    const members = queue.map((key) => nodeByKey.get(key)!)
    const bounds = checkedBounds(members, reservedWidths)!
    groups.push({
      nodes: members,
      bounds,
      fixed: queue.some((key) => fixed.has(key)),
      order: groups.length,
      translation: { x: 0, y: 0 }
    })
  }

  const anchored = groups.filter((group) => group.fixed)
  const movable = groups
    .filter((group) => !group.fixed)
    .sort((a, b) => b.bounds.height - a.bounds.height || a.order - b.order)
  let pairChecks = 0
  let conflicts: number | null = 0
  fixedPairs: for (let first = 0; first < anchored.length; first += 1) {
    for (let second = first + 1; second < anchored.length; second += 1) {
      if (pairChecks === maxPairChecks) {
        conflicts = null
        break fixedPairs
      }
      pairChecks += 1
      if (!separated(anchored[first].bounds, anchored[second].bounds, gap)) {
        conflicts += 1
      }
    }
  }
  // Guard the full envelope, not only individual finite coordinates.
  checkedBounds(nodes, reservedWidths)
  let startX = origin.x
  for (const group of anchored)
    startX = Math.max(startX, group.bounds.maxX + gap)
  let area = 0
  let widest = 0
  for (const group of movable) {
    area += (group.bounds.width + gap) * (group.bounds.height + gap)
    widest = Math.max(widest, group.bounds.width)
  }
  const rowWidth = options.rowWidth ?? Math.max(widest, Math.sqrt(area))
  if (!Number.isFinite(rowWidth))
    throw new RangeError('Component packing area overflow.')
  const numericGap =
    Math.max(1, Math.abs(startX), Math.abs(origin.y), rowWidth, gap) * 1e-12
  if (anchored.length > 0) startX += numericGap
  let x = startX
  let y = origin.y
  let rowHeight = 0
  let rowHasItems = false
  let movedComponents = 0
  for (const group of movable) {
    if (rowHasItems && x - startX + group.bounds.width > rowWidth) {
      x = startX
      y += rowHeight + gap + numericGap
      rowHeight = 0
      rowHasItems = false
    }
    const translation = { x: x - group.bounds.minX, y: y - group.bounds.minY }
    validatePoint(translation, 'Component translation')
    for (const node of group.nodes) {
      node.position.x = x + (node.position.x - group.bounds.minX)
      node.position.y = y + (node.position.y - group.bounds.minY)
      validatePoint(node.position, 'Packed node position')
    }
    group.translation = translation
    group.bounds = checkedBounds(group.nodes, reservedWidths)!
    if (
      group.bounds.minX < x - numericGap / 2 ||
      group.bounds.minY < y - numericGap / 2
    ) {
      throw new RangeError(
        'Component translation exceeds coordinate precision.'
      )
    }
    if (translation.x !== 0 || translation.y !== 0) movedComponents += 1
    x = group.bounds.maxX + gap + numericGap
    rowHeight = Math.max(rowHeight, group.bounds.height)
    rowHasItems = true
  }
  const result = freezeLayoutResult(
    nodes,
    checkedBounds(nodes, reservedWidths),
    measured.provenance
  )
  return Object.freeze({
    result,
    components: Object.freeze(
      groups.map((group) =>
        Object.freeze({
          nodeKeys: Object.freeze(group.nodes.map((node) => node.key)),
          bounds: group.bounds,
          translation: Object.freeze(group.translation),
          fixed: group.fixed
        })
      )
    ),
    diagnostics: Object.freeze({
      status:
        conflicts === null
          ? 'work-limit'
          : conflicts > 0
            ? 'fixed-conflict'
            : 'packed',
      componentCount: groups.length,
      movedComponents,
      fixedConflicts: conflicts,
      pairChecks
    })
  })
}

function checkedBounds(
  nodes: Parameters<typeof boundsFromGeometryBoxes>[0],
  reservedWidths?: ReadonlyMap<string, number>
): GraphBounds | null {
  for (const node of nodes) {
    const box = boundsFromGeometryBoxes([node], reservedWidths)!
    const reservedWidth =
      node.key === undefined ? undefined : reservedWidths?.get(node.key)
    const width =
      reservedWidth ?? node.size.width + node.padding.left + node.padding.right
    const height = node.size.height + node.padding.top + node.padding.bottom
    // A compact footprint may grow by one representable step after translation.
    const xResolution =
      reservedWidth === undefined
        ? 0
        : Math.max(Math.abs(box.minX), Math.abs(box.maxX)) * Number.EPSILON
    if (
      (reservedWidth !== undefined && box.width < reservedWidth) ||
      Math.abs(box.width - width) > Math.max(1, width) * 1e-7 + xResolution ||
      Math.abs(box.height - height) > Math.max(1, height) * 1e-7
    ) {
      throw new RangeError('Component body bounds exceed coordinate precision.')
    }
  }
  const bounds = boundsFromGeometryBoxes(nodes, reservedWidths)
  if (bounds !== null && !Object.values(bounds).every(Number.isFinite)) {
    throw new RangeError('Component bounds must remain finite.')
  }
  return bounds
}

function separated(
  first: GraphBounds,
  second: GraphBounds,
  gap: number
): boolean {
  return (
    first.maxX + gap <= second.minX ||
    second.maxX + gap <= first.minX ||
    first.maxY + gap <= second.minY ||
    second.maxY + gap <= first.minY
  )
}
