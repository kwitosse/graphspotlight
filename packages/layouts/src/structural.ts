import type { GraphNode, Point } from '@graphspotlight/core'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import { packMeasuredComponents } from './component-packing.js'
import { boundsFromGeometryBoxes, freezeLayoutResult } from './utils.js'
import type {
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodeGeometry,
  LayoutResult,
  LayoutRunContext,
  LayoutViewIdentity
} from './types.js'

export interface StructuralLayoutOptions {
  readonly origin?: Point
  readonly nodeGap?: number
  readonly componentGap?: number
  readonly fixedNodeKeys?: readonly string[]
  readonly controlledNodeKeys?: readonly string[]
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxComponentChecks?: number
}
export type StructuralOptions = Required<StructuralLayoutOptions>
export interface StructuralArc {
  readonly nodeKey: string
  readonly edgeKey: string
}
export interface StructuralNode<N> {
  readonly source: GraphNode<N>
  readonly geometry: LayoutNodeGeometry
  readonly radius: number
}
export interface StructuralGraph<N, E> {
  readonly snapshot: LayoutInput<N, E>
  readonly nodes: readonly StructuralNode<N>[]
  readonly byKey: ReadonlyMap<string, StructuralNode<N>>
  readonly components: readonly (readonly string[])[]
  readonly outgoing: ReadonlyMap<string, readonly StructuralArc[]>
  readonly incoming: ReadonlyMap<string, readonly StructuralArc[]>
  readonly weak: ReadonlyMap<string, readonly string[]>
  readonly geometry: LayoutGeometrySnapshot
  readonly reservedWidths?: ReadonlyMap<string, number>
  readonly measured: boolean
  readonly pointNodeKeys: readonly string[]
  readonly options: StructuralOptions
}
export const STRUCTURAL_CLEARANCE = 0.00001
const MAX_COORDINATE = 1_000_000_000
export const compareKeys = (a: string, b: string) =>
  a < b ? -1 : a > b ? 1 : 0
export function structuralPoint(x: number, y: number): Point {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    Math.abs(x) > MAX_COORDINATE ||
    Math.abs(y) > MAX_COORDINATE
  )
    throw new RangeError(
      'Structural layout coordinates must be finite and within one billion world units.'
    )
  return Object.freeze({ x, y })
}
export function structuralGap(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0 || value > MAX_COORDINATE)
    throw new RangeError(
      `${label} must be finite, nonnegative and at most one billion.`
    )
  return value
}
export function normalizeStructuralOptions(
  options: StructuralLayoutOptions
): StructuralOptions {
  const keys = (input: readonly string[] | undefined) => {
    const value = input ?? []
    if (!Array.isArray(value) || value.some((key) => typeof key !== 'string'))
      throw new TypeError('Structural pin keys must be an array of strings.')
    return Object.freeze([...new Set(value)])
  }
  const result = {
    origin: structuralPoint(
      (options.origin ?? { x: 0, y: 0 }).x,
      (options.origin ?? { x: 0, y: 0 }).y
    ),
    nodeGap: structuralGap(options.nodeGap ?? 24, 'Node gap'),
    componentGap: structuralGap(options.componentGap ?? 96, 'Component gap'),
    fixedNodeKeys: keys(options.fixedNodeKeys),
    controlledNodeKeys: keys(options.controlledNodeKeys),
    maxNodes: options.maxNodes ?? 10000,
    maxEdges: options.maxEdges ?? 50000,
    maxComponentChecks: options.maxComponentChecks ?? 100000
  }
  for (const [name, min, max] of [
    ['maxNodes', 1, Infinity],
    ['maxEdges', 1, Infinity],
    ['maxComponentChecks', 0, 1000000]
  ] as const) {
    const value = result[name]
    if (!Number.isSafeInteger(value) || value < min || value > max)
      throw new RangeError(
        `${name} must be a whole number from ${min}${max < Infinity ? ` to ${max}` : ''}.`
      )
  }
  return Object.freeze(result)
}
export function prepareStructuralGraph<N, E>(
  snapshot: LayoutInput<N, E>,
  context: LayoutRunContext | undefined,
  options: StructuralOptions,
  minimumPaddedWidth?: (key: string) => number
): StructuralGraph<N, E> {
  if (!Array.isArray(snapshot.nodes) || !Array.isArray(snapshot.edges))
    throw new TypeError('A layout needs a graph with nodes and edges.')
  const nodeCount = snapshot.nodes.length
  const edgeCount = snapshot.edges.length
  const raise = [
    ...(nodeCount > options.maxNodes ? [`maxNodes: ${nodeCount}`] : []),
    ...(edgeCount > options.maxEdges ? [`maxEdges: ${edgeCount}`] : [])
  ]
  if (raise.length)
    throw new RangeError(
      `The graph has ${nodeCount} nodes and ${edgeCount} edges, but this layout takes up to ${options.maxNodes} nodes and ${options.maxEdges} edges. ` +
        `Pass { ${raise.join(', ')} } to the layout to allow it, which can block the page for a moment, or use createAutoLayout.`
    )
  for (const artifact of ['edgeRoutes', 'labelPlacements'] as const) {
    const request = context?.output?.[artifact]
    if (
      request !== undefined &&
      !['ignore', 'if-supported', 'required'].includes(request)
    )
      throw new TypeError('Unknown structural artifact request.')
    if (request === 'required')
      throw new Error(`Structural layouts do not provide ${artifact}.`)
  }
  const sourceByKey = new Map<string, GraphNode<N>>()
  const ids = new Set<string>()
  for (const node of snapshot.nodes) {
    if (
      typeof node.key !== 'string' ||
      sourceByKey.has(node.key) ||
      ids.has(String(node.id)) ||
      (typeof node.id !== 'string' && typeof node.id !== 'number') ||
      (typeof node.id === 'number' && !Number.isFinite(node.id))
    )
      throw new Error(
        'Structural nodes require unique finite IDs and string internal keys.'
      )
    sourceByKey.set(node.key, node)
    ids.add(String(node.id))
    if (node.position !== null)
      structuralPoint(node.position.x, node.position.y)
  }
  const view = (
    snapshot as LayoutInput<N, E> & { readonly view?: LayoutViewIdentity }
  ).view
  if (
    context?.geometry &&
    (context.geometry.nodes.length > options.maxNodes ||
      context.geometry.labels.length > 250000)
  )
    throw new RangeError(
      'Structural measurements exceed the bounded geometry input.'
    )
  const geometry = freezeLayoutGeometrySnapshot(
    context?.geometry ?? {
      units: 'world',
      provenance: {
        graphVersion: snapshot.version,
        ...(view ? { view } : {}),
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: [],
      labels: []
    }
  )
  if (
    geometry.provenance.graphVersion !== snapshot.version ||
    geometry.provenance.view?.id !== view?.id ||
    geometry.provenance.view?.version !== view?.version
  )
    throw new Error('Structural geometry belongs to a different graph or view.')
  const edgeKeys = new Set<string>(),
    edgeIds = new Set<string>(),
    edgeByKey = new Map(snapshot.edges.map((edge) => [edge.key, edge]))
  const weakSets = new Map(
      snapshot.nodes.map((node) => [node.key, new Set<string>()])
    ),
    outgoing = new Map(
      snapshot.nodes.map((node) => [node.key, [] as StructuralArc[]])
    ),
    incoming = new Map(
      snapshot.nodes.map((node) => [node.key, [] as StructuralArc[]])
    )
  for (const edge of [...snapshot.edges].sort((a, b) =>
    compareKeys(a.key, b.key)
  )) {
    if (
      typeof edge.key !== 'string' ||
      edgeKeys.has(edge.key) ||
      edgeIds.has(String(edge.id)) ||
      (typeof edge.id !== 'string' && typeof edge.id !== 'number') ||
      (typeof edge.id === 'number' && !Number.isFinite(edge.id)) ||
      !sourceByKey.has(edge.sourceKey) ||
      !sourceByKey.has(edge.targetKey) ||
      typeof edge.directed !== 'boolean'
    )
      throw new Error(
        'Structural edges require unique keys and known endpoints.'
      )
    edgeKeys.add(edge.key)
    edgeIds.add(String(edge.id))
    if (edge.sourceKey !== edge.targetKey) {
      weakSets.get(edge.sourceKey)!.add(edge.targetKey)
      weakSets.get(edge.targetKey)!.add(edge.sourceKey)
    }
    outgoing
      .get(edge.sourceKey)!
      .push({ nodeKey: edge.targetKey, edgeKey: edge.key })
    incoming
      .get(edge.targetKey)!
      .push({ nodeKey: edge.sourceKey, edgeKey: edge.key })
    if (!edge.directed && edge.sourceKey !== edge.targetKey) {
      outgoing
        .get(edge.targetKey)!
        .push({ nodeKey: edge.sourceKey, edgeKey: edge.key })
      incoming
        .get(edge.sourceKey)!
        .push({ nodeKey: edge.targetKey, edgeKey: edge.key })
    }
  }
  const measurements = new Map<string, LayoutNodeGeometry>()
  for (const node of geometry.nodes) {
    if (sourceByKey.get(node.key)?.id !== node.id)
      throw new Error('Structural geometry references an unknown node.')
    measurements.set(node.key, node)
  }
  for (const label of geometry.labels) {
    const owner =
      label.ownerType === 'node'
        ? sourceByKey.get(label.ownerKey)
        : edgeByKey.get(label.ownerKey)
    if (owner?.id !== label.ownerId)
      throw new Error('Structural label geometry references an unknown owner.')
  }
  const pointNodeKeys: string[] = []
  const reservedWidths =
    minimumPaddedWidth === undefined ? undefined : new Map<string, number>()
  let widened = false
  const nodes = [...sourceByKey.values()]
    .sort((a, b) => compareKeys(a.key, b.key))
    .map((source) => {
      const measured = measurements.get(source.key)
      if (!measured) pointNodeKeys.push(source.key)
      let box =
        measured ??
        Object.freeze({
          id: source.id,
          key: source.key,
          size: Object.freeze({ width: 0, height: 0 }),
          padding: Object.freeze({ left: 0, right: 0, top: 0, bottom: 0 })
        })
      if (minimumPaddedWidth !== undefined) {
        const paddedWidth =
          box.size.width + box.padding.left + box.padding.right
        const reservedWidth = Math.max(
          minimumPaddedWidth(source.key),
          paddedWidth
        )
        reservedWidths!.set(source.key, reservedWidth)
        if (paddedWidth < reservedWidth) {
          box = Object.freeze({
            ...box,
            size: Object.freeze({
              ...box.size,
              width: reservedWidth - (box.padding.left + box.padding.right)
            })
          })
          widened = true
        }
      }
      const radius = Math.hypot(
        box.size.width / 2 + Math.max(box.padding.left, box.padding.right),
        box.size.height / 2 + Math.max(box.padding.top, box.padding.bottom)
      )
      if (!Number.isFinite(radius) || radius > MAX_COORDINATE)
        throw new RangeError(
          'Structural body radius exceeds representable geometry.'
        )
      return Object.freeze({ source, geometry: box, radius })
    })
  const weak = new Map(
    [...weakSets].map(([key, neighbors]) => [
      key,
      Object.freeze([...neighbors].sort(compareKeys))
    ])
  )
  for (const adjacency of [outgoing, incoming])
    for (const arcs of adjacency.values())
      arcs.sort(
        (a, b) =>
          compareKeys(a.nodeKey, b.nodeKey) || compareKeys(a.edgeKey, b.edgeKey)
      )
  const seen = new Set<string>(),
    components: string[][] = []
  for (const node of nodes) {
    if (seen.has(node.source.key)) continue
    const queue = [node.source.key]
    seen.add(queue[0])
    for (let i = 0; i < queue.length; i++)
      for (const neighbor of weak.get(queue[i])!)
        if (!seen.has(neighbor)) {
          seen.add(neighbor)
          queue.push(neighbor)
        }
    components.push(queue.sort(compareKeys))
  }
  return {
    snapshot,
    nodes,
    byKey: new Map(nodes.map((node) => [node.source.key, node])),
    components,
    outgoing,
    incoming,
    weak,
    // Pass the same reserved footprints to component packing as to placement.
    geometry: widened
      ? freezeLayoutGeometrySnapshot({
          ...geometry,
          nodes: nodes.map((node) => node.geometry)
        })
      : geometry,
    ...(reservedWidths?.size ? { reservedWidths } : {}),
    measured: context?.geometry !== undefined,
    pointNodeKeys: Object.freeze(pointNodeKeys),
    options
  }
}

/** Preserve exact component pins, then reuse the bounded measured component packer. */
export function finishStructural<N, E>(
  graph: StructuralGraph<N, E>,
  candidate: ReadonlyMap<string, Point>,
  anchorKey: string | undefined
): {
  result: LayoutResult
  translations: ReadonlyMap<string, Point>
  fixedNodeKeys: readonly string[]
} {
  const pins = new Set(
      [
        ...graph.options.fixedNodeKeys,
        ...graph.options.controlledNodeKeys
      ].filter((key) => graph.byKey.has(key))
    ),
    positions = new Map(candidate)
  for (const component of graph.components) {
    const fixed = component.filter((key) => pins.has(key))
    if (!fixed.length) continue
    const first = graph.byKey.get(fixed[0])!.source.position
    if (first === null)
      throw new Error(
        `Structural fixed node ${fixed[0]} requires an existing position.`
      )
    const current = positions.get(fixed[0])!
    const dx = first.x - current.x,
      dy = first.y - current.y
    for (const key of component) {
      const previous = positions.get(key)
      if (!previous)
        throw new Error('Structural layout did not position every node.')
      const translatedX = previous.x + dx,
        translatedY = previous.y + dy
      if (pins.has(key)) {
        const source = graph.byKey.get(key)!.source.position
        if (
          source === null ||
          Math.abs(translatedX - source.x) >
            4 *
              Number.EPSILON *
              Math.max(
                1,
                Math.abs(previous.x),
                Math.abs(source.x),
                Math.abs(dx)
              ) ||
          Math.abs(translatedY - source.y) >
            4 *
              Number.EPSILON *
              Math.max(
                1,
                Math.abs(previous.y),
                Math.abs(source.y),
                Math.abs(dy)
              )
        )
          throw new Error(
            'Structural pins do not admit one compatible component translation.'
          )
        // Keep controlled coordinates exact; only ordinary floating-point
        // cancellation is tolerated when comparing component translations.
        positions.set(key, source)
      } else {
        positions.set(key, structuralPoint(translatedX, translatedY))
      }
    }
  }
  const sortedSnapshot = {
    ...graph.snapshot,
    nodes: graph.nodes.map((node) => node.source),
    edges: [...graph.snapshot.edges].sort((a, b) => compareKeys(a.key, b.key))
  }
  const complete = graph.nodes.map((node) => {
    const position = positions.get(node.source.key)
    if (!position)
      throw new Error('Structural layout did not position every node.')
    return {
      id: node.source.id,
      key: node.source.key,
      position: structuralPoint(position.x, position.y)
    }
  })
  const boxes = () =>
    complete.map((node) => ({
      position: node.position,
      ...graph.byKey.get(node.key)!.geometry
    }))
  const packed = packMeasuredComponents(
    sortedSnapshot,
    freezeLayoutResult(
      complete,
      boundsFromGeometryBoxes(boxes(), graph.reservedWidths),
      graph.geometry.provenance
    ),
    graph.geometry,
    {
      gap: graph.options.componentGap,
      origin: graph.options.origin,
      fixedNodeKeys: pins.size
        ? [...pins]
        : anchorKey !== undefined
          ? [anchorKey]
          : [],
      maxPairChecks: graph.options.maxComponentChecks
    },
    graph.reservedWidths
  )
  if (packed.diagnostics.status !== 'packed')
    throw new Error(
      `Structural fixed components cannot be separated: ${packed.diagnostics.status}.`
    )
  const packedPositions = new Map(
    packed.result.positions.map((node) => [node.key, node.position])
  )
  for (const position of packedPositions.values())
    structuralPoint(position.x, position.y)
  const translations = new Map<string, Point>()
  for (const component of graph.components) {
    const key = component[0],
      before = candidate.get(key)!,
      after = packedPositions.get(key)!
    translations.set(
      key,
      structuralPoint(after.x - before.x, after.y - before.y)
    )
  }
  const output = graph.snapshot.nodes
    .filter((node) => !pins.has(node.key))
    .map((node) => ({
      id: node.id,
      key: node.key,
      position: packedPositions.get(node.key)!
    }))
  return {
    result: freezeLayoutResult(
      output,
      packed.result.bounds,
      graph.measured ? graph.geometry.provenance : undefined
    ),
    translations,
    fixedNodeKeys: Object.freeze([...pins].sort(compareKeys))
  }
}
