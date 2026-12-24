import type { GraphBounds, Point } from '@graphspotlight/core'

import { freezeLayoutGeometrySnapshot } from './geometry.js'
import type {
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodeGeometry,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
import {
  boundsFromGeometryBoxes,
  boundsFromPoints,
  freezeLayoutResult,
  validateFiniteNumber,
  validateInteger,
  validatePoint
} from './utils.js'

export const DEFAULT_NO_OVERLAP_MINIMUM_DISTANCE = 48
export const DEFAULT_NO_OVERLAP_ITERATIONS = 8
export const DEFAULT_MEASURED_NO_OVERLAP_ITERATIONS = 128
export const DEFAULT_MEASURED_NO_OVERLAP_PAIR_CHECKS_PER_NODE = 128
export const MINIMUM_MEASURED_NO_OVERLAP_PAIR_CHECKS = 4096

export interface NoOverlapOptions {
  readonly minimumDistance?: number
  readonly iterations?: number
}

interface NormalizedNoOverlapOptions {
  readonly minimumDistance: number
  readonly iterations: number
}

interface MutableLayoutNodePosition {
  readonly id: LayoutNodePosition['id']
  readonly key: LayoutNodePosition['key']
  readonly position: Point
}

export interface MeasuredNoOverlapOptions {
  readonly fixedNodeKeys?: readonly string[]
  readonly maxIterations?: number
  readonly maxPairChecks?: number
}

export type MeasuredNoOverlapStatus =
  'separated' | 'residual-overlap' | 'work-limit'

export interface MeasuredNoOverlapDiagnostics {
  readonly status: MeasuredNoOverlapStatus
  readonly iterations: number
  readonly pairChecks: number
  readonly moves: number
  /** Exact when verification completed; null when the pair-check budget ended. */
  readonly residualOverlaps: number | null
  readonly workLimitReached: boolean
}

export interface MeasuredNoOverlapResult {
  readonly result: LayoutResult
  readonly diagnostics: MeasuredNoOverlapDiagnostics
}

export interface MutableMeasuredNode extends MutableLayoutNodePosition {
  readonly index: number
  readonly size: LayoutNodeGeometry['size']
  readonly padding: LayoutNodeGeometry['padding']
}

interface ObstacleBounds {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly centerX: number
  readonly centerY: number
  readonly hasArea: boolean
}

interface OverlapScan {
  readonly complete: boolean
  readonly pairs: readonly (readonly [number, number])[]
  readonly pairChecks: number
}

/**
 * Moves the positions of a layout result apart until they keep
 * `minimumDistance`, or `iterations` is used up. Returns a new result and does
 * not consider node sizes.
 */
export function applyNoOverlap(
  result: LayoutResult,
  options: NoOverlapOptions = {}
): LayoutResult {
  const normalizedOptions = normalizeNoOverlapOptions(options)
  const positions = result.positions.map(
    (nodePosition): MutableLayoutNodePosition => ({
      id: nodePosition.id,
      key: nodePosition.key,
      position: {
        x: nodePosition.position.x,
        y: nodePosition.position.y
      }
    })
  )

  if (
    positions.length <= 1 ||
    normalizedOptions.minimumDistance === 0 ||
    normalizedOptions.iterations === 0
  ) {
    return freezeFromMutablePositions(positions)
  }

  for (
    let iteration = 0;
    iteration < normalizedOptions.iterations;
    iteration += 1
  ) {
    let moved = false

    const minimumDistance = normalizedOptions.minimumDistance
    for (let firstIndex = 0; firstIndex < positions.length; firstIndex += 1) {
      const first = positions[firstIndex].position
      for (
        let secondIndex = firstIndex + 1;
        secondIndex < positions.length;
        secondIndex += 1
      ) {
        const second = positions[secondIndex].position
        // Exact early reject: hypot(dx, dy) >= max(|dx|, |dy|), so either
        // axis gap alone proves the pair is already far enough apart.
        if (
          Math.abs(second.x - first.x) >= minimumDistance ||
          Math.abs(second.y - first.y) >= minimumDistance
        )
          continue
        moved =
          separatePair(
            first,
            second,
            minimumDistance,
            firstIndex,
            secondIndex
          ) || moved
      }
    }

    if (!moved) {
      break
    }
  }

  return freezeFromMutablePositions(positions)
}

/**
 * Separate complete candidate positions using measured padded node rectangles.
 * The legacy point-distance `applyNoOverlap` behavior remains unchanged.
 */
export function applyMeasuredNoOverlap<NodeData = unknown, EdgeData = unknown>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  candidate: LayoutResult,
  geometry: LayoutGeometrySnapshot,
  options: MeasuredNoOverlapOptions = {}
): MeasuredNoOverlapResult {
  const frozenGeometry = freezeLayoutGeometrySnapshot(geometry)
  const nodes = resolveMeasuredNodes(snapshot, candidate, frozenGeometry)
  const fixed = resolveFixedNodeKeys(options.fixedNodeKeys, nodes)
  const normalized = normalizeMeasuredNoOverlapOptions(options, nodes.length)
  let pairChecks = 0
  let moves = 0
  let iterations = 0

  for (; iterations < normalized.maxIterations; iterations += 1) {
    const scan = scanOverlaps(nodes, normalized.maxPairChecks - pairChecks)
    pairChecks += scan.pairChecks
    if (!scan.complete) {
      return freezeMeasuredResult(
        nodes,
        frozenGeometry,
        'work-limit',
        iterations,
        pairChecks,
        moves,
        null
      )
    }
    if (scan.pairs.length === 0) {
      return freezeMeasuredResult(
        nodes,
        frozenGeometry,
        'separated',
        iterations,
        pairChecks,
        moves,
        0
      )
    }

    const previousMoves = moves
    for (const [firstIndex, secondIndex] of scan.pairs) {
      if (separateMeasuredPair(nodes[firstIndex], nodes[secondIndex], fixed)) {
        moves += 1
      }
    }
    if (moves === previousMoves) {
      iterations += 1
      break
    }
  }

  const verification = scanOverlaps(
    nodes,
    normalized.maxPairChecks - pairChecks
  )
  pairChecks += verification.pairChecks
  if (!verification.complete) {
    return freezeMeasuredResult(
      nodes,
      frozenGeometry,
      'work-limit',
      iterations,
      pairChecks,
      moves,
      null
    )
  }

  const residualOverlaps = verification.pairs.length
  return freezeMeasuredResult(
    nodes,
    frozenGeometry,
    residualOverlaps === 0 ? 'separated' : 'residual-overlap',
    iterations,
    pairChecks,
    moves,
    residualOverlaps
  )
}

export function resolveMeasuredNodes<NodeData, EdgeData>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  candidate: LayoutResult,
  geometry: LayoutGeometrySnapshot
): MutableMeasuredNode[] {
  validateCandidateBounds(candidate.bounds)
  if (
    candidate.edgeRoutes !== undefined ||
    candidate.labelPlacements !== undefined
  ) {
    throw new Error(
      'Measured no-overlap candidates must not contain route or label artifact updates.'
    )
  }
  if (geometry.provenance.graphVersion !== snapshot.version) {
    throw new Error(
      'Measured no-overlap geometry graph version does not match the layout input.'
    )
  }
  if (
    !viewIdentityEquals(geometry.provenance.view, readSnapshotView(snapshot))
  ) {
    throw new Error(
      'Measured no-overlap geometry view does not match the layout input.'
    )
  }
  if (
    candidate.provenance !== undefined &&
    !provenanceEquals(candidate.provenance, geometry.provenance)
  ) {
    throw new Error(
      'Measured no-overlap candidate provenance does not match its geometry.'
    )
  }

  const snapshotByKey = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const geometryByKey = new Map<string, LayoutNodeGeometry>()
  for (const measured of geometry.nodes) {
    const node = snapshotByKey.get(measured.key)
    if (node === undefined || node.id !== measured.id) {
      throw new Error(
        `Measured no-overlap geometry references unknown node ${JSON.stringify(measured.id)}.`
      )
    }
    geometryByKey.set(measured.key, measured)
  }

  if (candidate.positions.length !== snapshot.nodes.length) {
    throw new Error(
      'Measured no-overlap requires one candidate position for every active node.'
    )
  }
  const candidatesByKey = new Map<string, LayoutNodePosition>()
  for (const item of candidate.positions) {
    validatePoint(
      item.position,
      `Measured no-overlap node ${JSON.stringify(item.id)}`
    )
    const node = snapshotByKey.get(item.key)
    if (node === undefined || node.id !== item.id) {
      throw new Error(
        `Measured no-overlap candidate references unknown node ${JSON.stringify(item.id)}.`
      )
    }
    if (candidatesByKey.has(item.key)) {
      throw new Error(
        `Measured no-overlap candidate contains duplicate node key ${JSON.stringify(item.key)}.`
      )
    }
    candidatesByKey.set(item.key, item)
  }

  const zero = Object.freeze({ width: 0, height: 0 })
  const zeroPadding = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 })
  for (const node of snapshot.nodes) {
    if (!candidatesByKey.has(node.key)) {
      throw new Error(
        `Measured no-overlap candidate is missing node ${JSON.stringify(node.id)}.`
      )
    }
  }

  const nodes = candidate.positions.map((candidatePosition, index) => {
    const measured = geometryByKey.get(candidatePosition.key)
    return {
      id: candidatePosition.id,
      key: candidatePosition.key,
      index,
      position: {
        x: candidatePosition.position.x,
        y: candidatePosition.position.y
      },
      size: measured?.size ?? zero,
      padding: measured?.padding ?? zeroPadding
    }
  })
  for (const node of nodes) obstacleBounds(node)
  return nodes
}

/** Shared deterministic broad phase; optional affected scope is insertion-only. */
export function* measuredCandidatePairs(
  nodes: readonly MutableMeasuredNode[],
  affected?: ReadonlySet<number>
): Generator<readonly [MutableMeasuredNode, MutableMeasuredNode]> {
  const entries = nodes
    .map((node) => ({ node, bounds: obstacleBounds(node) }))
    .filter((entry) => entry.bounds.hasArea)
    .sort(
      (first, second) =>
        first.bounds.left - second.bounds.left ||
        first.bounds.right - second.bounds.right ||
        first.node.index - second.node.index
    )
  if (affected !== undefined) {
    for (const first of entries.filter((entry) =>
      affected.has(entry.node.index)
    )) {
      for (const second of entries) {
        if (
          first.node.index === second.node.index ||
          (affected.has(second.node.index) &&
            second.node.index < first.node.index)
        )
          continue
        if (
          first.bounds.left < second.bounds.right &&
          first.bounds.right > second.bounds.left
        )
          yield [first.node, second.node]
      }
    }
    return
  }
  for (let first = 0; first < entries.length; first += 1) {
    for (let second = first + 1; second < entries.length; second += 1) {
      if (entries[second].bounds.left >= entries[first].bounds.right) break
      yield [entries[first].node, entries[second].node]
    }
  }
}

function scanOverlaps(
  nodes: readonly MutableMeasuredNode[],
  remainingPairChecks: number
): OverlapScan {
  const pairs: [number, number][] = []
  let pairChecks = 0
  for (const [first, second] of measuredCandidatePairs(nodes)) {
    if (pairChecks >= remainingPairChecks) {
      return { complete: false, pairs, pairChecks }
    }
    pairChecks += 1
    if (rectanglesOverlap(obstacleBounds(first), obstacleBounds(second))) {
      pairs.push(
        first.index < second.index
          ? [first.index, second.index]
          : [second.index, first.index]
      )
    }
  }

  pairs.sort((first, second) => first[0] - second[0] || first[1] - second[1])
  return { complete: true, pairs, pairChecks }
}

export function separateMeasuredPair(
  first: MutableMeasuredNode,
  second: MutableMeasuredNode,
  fixed: ReadonlySet<string>,
  axis: 'minimum' | 'alternate' = 'minimum'
): boolean {
  if (fixed.has(first.key) && fixed.has(second.key)) return false
  const firstBounds = obstacleBounds(first)
  const secondBounds = obstacleBounds(second)
  if (!rectanglesOverlap(firstBounds, secondBounds)) return false

  const moveSecondRight = firstBounds.right - secondBounds.left
  const moveSecondLeft = secondBounds.right - firstBounds.left
  const moveSecondDown = firstBounds.bottom - secondBounds.top
  const moveSecondUp = secondBounds.bottom - firstBounds.top
  const horizontal =
    firstBounds.centerX < secondBounds.centerX
      ? moveSecondRight
      : firstBounds.centerX > secondBounds.centerX
        ? -moveSecondLeft
        : (first.index + second.index) % 2 === 0
          ? moveSecondRight
          : -moveSecondLeft
  const vertical =
    firstBounds.centerY < secondBounds.centerY
      ? moveSecondDown
      : firstBounds.centerY > secondBounds.centerY
        ? -moveSecondUp
        : (first.index + second.index) % 2 === 0
          ? -moveSecondUp
          : moveSecondDown
  const minimumHorizontal =
    Math.abs(horizontal) < Math.abs(vertical) ||
    (Math.abs(horizontal) === Math.abs(vertical) &&
      (first.index + second.index) % 2 === 1)
  const useHorizontal =
    axis === 'alternate' ? !minimumHorizontal : minimumHorizontal
  const translation = useHorizontal ? horizontal : vertical
  const numericGap =
    Math.max(
      firstBounds.right - firstBounds.left,
      firstBounds.bottom - firstBounds.top,
      secondBounds.right - secondBounds.left,
      secondBounds.bottom - secondBounds.top,
      1
    ) * 1e-7
  const separatingTranslation =
    translation < 0 ? translation - numericGap : translation + numericGap

  const firstShare = fixed.has(first.key) ? 0 : fixed.has(second.key) ? 1 : 0.5
  const secondShare = fixed.has(second.key) ? 0 : fixed.has(first.key) ? 1 : 0.5
  if (useHorizontal) {
    first.position.x -= separatingTranslation * firstShare
    second.position.x += separatingTranslation * secondShare
  } else {
    first.position.y -= separatingTranslation * firstShare
    second.position.y += separatingTranslation * secondShare
  }
  return true
}

export function obstacleBounds(node: MutableMeasuredNode): ObstacleBounds {
  const left = node.position.x - node.size.width / 2 - node.padding.left
  const right = node.position.x + node.size.width / 2 + node.padding.right
  const top = node.position.y - node.size.height / 2 - node.padding.top
  const bottom = node.position.y + node.size.height / 2 + node.padding.bottom
  const width = right - left
  const height = bottom - top
  if (
    !Number.isFinite(left) ||
    !Number.isFinite(top) ||
    !Number.isFinite(right) ||
    !Number.isFinite(bottom) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    throw new RangeError(
      `Measured no-overlap obstacle bounds for node ${JSON.stringify(node.id)} must remain finite.`
    )
  }
  return {
    left,
    top,
    right,
    bottom,
    centerX: left / 2 + right / 2,
    centerY: top / 2 + bottom / 2,
    hasArea: right > left && bottom > top
  }
}

export function rectanglesOverlap(
  first: ObstacleBounds,
  second: ObstacleBounds
): boolean {
  return (
    first.hasArea &&
    second.hasArea &&
    first.left < second.right &&
    first.right > second.left &&
    first.top < second.bottom &&
    first.bottom > second.top
  )
}

function freezeMeasuredResult(
  nodes: readonly MutableMeasuredNode[],
  geometry: LayoutGeometrySnapshot,
  status: MeasuredNoOverlapStatus,
  iterations: number,
  pairChecks: number,
  moves: number,
  residualOverlaps: number | null
): MeasuredNoOverlapResult {
  const bounds = boundsFromGeometryBoxes(nodes)
  validateCandidateBounds(bounds, 'Measured no-overlap result bounds')
  const result = freezeLayoutResult(nodes, bounds, geometry.provenance)
  const diagnostics = Object.freeze({
    status,
    iterations,
    pairChecks,
    moves,
    residualOverlaps,
    workLimitReached: status === 'work-limit'
  })
  return Object.freeze({ result, diagnostics })
}

function normalizeMeasuredNoOverlapOptions(
  options: MeasuredNoOverlapOptions,
  nodeCount: number
): Required<Omit<MeasuredNoOverlapOptions, 'fixedNodeKeys'>> {
  const maxIterations =
    options.maxIterations ?? DEFAULT_MEASURED_NO_OVERLAP_ITERATIONS
  const maxPairChecks =
    options.maxPairChecks ??
    Math.max(
      MINIMUM_MEASURED_NO_OVERLAP_PAIR_CHECKS,
      nodeCount * DEFAULT_MEASURED_NO_OVERLAP_PAIR_CHECKS_PER_NODE
    )
  validateInteger(maxIterations, 'Measured no-overlap maximum iterations')
  validateInteger(maxPairChecks, 'Measured no-overlap maximum pair checks')
  if (maxIterations < 0) {
    throw new RangeError(
      'Measured no-overlap maximum iterations must be greater than or equal to 0.'
    )
  }
  if (maxPairChecks < 0 || !Number.isSafeInteger(maxPairChecks)) {
    throw new RangeError(
      'Measured no-overlap maximum pair checks must be a non-negative safe integer.'
    )
  }
  return Object.freeze({ maxIterations, maxPairChecks })
}

function provenanceEquals(
  first: LayoutGeometrySnapshot['provenance'],
  second: LayoutGeometrySnapshot['provenance']
): boolean {
  return (
    first.graphVersion === second.graphVersion &&
    first.styleRevision === second.styleRevision &&
    first.metricsRevision === second.metricsRevision &&
    first.view?.id === second.view?.id &&
    first.view?.version === second.view?.version
  )
}

function readSnapshotView<NodeData, EdgeData>(
  snapshot: LayoutInput<NodeData, EdgeData>
): LayoutGeometrySnapshot['provenance']['view'] {
  const view = (
    snapshot as LayoutInput<NodeData, EdgeData> & {
      readonly view?: unknown
    }
  ).view
  if (view === undefined) return undefined
  const id = (view as { readonly id?: unknown } | null)?.id
  const version = (view as { readonly version?: unknown } | null)?.version
  if (
    typeof view !== 'object' ||
    view === null ||
    typeof id !== 'string' ||
    id.length === 0 ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 0
  ) {
    throw new TypeError(
      'Measured no-overlap layout input view must contain a nonempty id and non-negative safe integer version.'
    )
  }
  return { id, version }
}

function viewIdentityEquals(
  first: LayoutGeometrySnapshot['provenance']['view'],
  second: LayoutGeometrySnapshot['provenance']['view']
): boolean {
  if (first === undefined || second === undefined) return first === second
  return first.id === second.id && first.version === second.version
}

function validateCandidateBounds(
  bounds: GraphBounds | null,
  label = 'Measured no-overlap candidate bounds'
): void {
  if (bounds === null) return
  if (typeof bounds !== 'object') {
    throw new TypeError(`${label} must be an object or null.`)
  }
  for (const field of [
    'minX',
    'minY',
    'maxX',
    'maxY',
    'width',
    'height'
  ] as const) {
    if (!Number.isFinite(bounds[field])) {
      throw new RangeError(`${label} ${field} must be finite.`)
    }
  }
  if (
    bounds.maxX < bounds.minX ||
    bounds.maxY < bounds.minY ||
    bounds.width < 0 ||
    bounds.height < 0 ||
    bounds.width !== bounds.maxX - bounds.minX ||
    bounds.height !== bounds.maxY - bounds.minY
  ) {
    throw new RangeError(`${label} are inconsistent.`)
  }
}

function separatePair(
  first: Point,
  second: Point,
  minimumDistance: number,
  firstIndex: number,
  secondIndex: number
): boolean {
  let dx = second.x - first.x
  let dy = second.y - first.y
  let distance = Math.hypot(dx, dy)

  if (distance >= minimumDistance) {
    return false
  }

  if (distance === 0) {
    const axis = deterministicAxis(firstIndex, secondIndex)
    dx = axis.x
    dy = axis.y
    distance = 1
  }

  const push = (minimumDistance - distance) / 2
  const unitX = dx / distance
  const unitY = dy / distance

  first.x -= unitX * push
  first.y -= unitY * push
  second.x += unitX * push
  second.y += unitY * push

  return true
}

function deterministicAxis(firstIndex: number, secondIndex: number): Point {
  return (firstIndex + secondIndex) % 2 === 0 ? { x: 0, y: 1 } : { x: 1, y: 0 }
}

function freezeFromMutablePositions(
  positions: readonly MutableLayoutNodePosition[]
): LayoutResult {
  return freezeLayoutResult(
    positions,
    boundsFromPoints(positions.map((position) => position.position))
  )
}

function normalizeNoOverlapOptions(
  options: NoOverlapOptions
): NormalizedNoOverlapOptions {
  const minimumDistance =
    options.minimumDistance ?? DEFAULT_NO_OVERLAP_MINIMUM_DISTANCE
  const iterations = options.iterations ?? DEFAULT_NO_OVERLAP_ITERATIONS

  validateFiniteNumber(minimumDistance, 'No-overlap minimum distance')
  validateInteger(iterations, 'No-overlap iterations')

  if (minimumDistance < 0) {
    throw new RangeError(
      'No-overlap minimum distance must be greater than or equal to 0.'
    )
  }

  if (iterations < 0) {
    throw new RangeError(
      'No-overlap iterations must be greater than or equal to 0.'
    )
  }

  return Object.freeze({ minimumDistance, iterations })
}

/** Internal shared validation for measured layout postprocessors. */
export function resolveFixedNodeKeys(
  keys: readonly string[] | undefined,
  nodes: readonly { readonly key: string }[]
): ReadonlySet<string> {
  if (keys !== undefined && !Array.isArray(keys)) {
    throw new TypeError('Fixed node keys must be an array.')
  }
  const active = new Set(nodes.map((node) => node.key))
  const fixed = new Set<string>()
  for (const key of keys ?? []) {
    if (!active.has(key) || fixed.has(key)) {
      throw new Error('Fixed node keys must be unique active node keys.')
    }
    fixed.add(key)
  }
  return fixed
}
