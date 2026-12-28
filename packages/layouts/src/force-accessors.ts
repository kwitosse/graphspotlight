import type { GraphEdge, GraphId, GraphNode, Point } from '@graphspotlight/core'
import { createLayoutAbortError } from './abort-error.js'
import type { LayoutInput, LayoutViewIdentity } from './types.js'
import type { ResolvedForceLayoutOptions } from './force.js'

export interface ForceNodeContext {
  /** Endpoint incidence count: loops count twice and parallel edges individually. */
  readonly degree: number
  readonly inDegree: number
  readonly outDegree: number
  readonly undirectedDegree: number
}
export interface ForceEdgeContext<N = unknown> {
  readonly source: GraphNode<N>
  readonly target: GraphNode<N>
  readonly sourceTopology: ForceNodeContext
  readonly targetTopology: ForceNodeContext
}
/** Pure, synchronous, evaluated once per captured run/session, never per tick. */
export interface ForceAccessors<N = unknown, E = unknown> {
  readonly nodeCharge?: (
    node: GraphNode<N>,
    context: ForceNodeContext
  ) => number
  readonly nodeCollisionRadius?: (
    node: GraphNode<N>,
    context: ForceNodeContext
  ) => number
  readonly nodeCenterStrength?: (
    node: GraphNode<N>,
    context: ForceNodeContext
  ) => number
  /** Relative inertia in [1e-9, 1e9]. One preserves the ordinary force impulse. */
  readonly nodeMass?: (node: GraphNode<N>, context: ForceNodeContext) => number
  readonly linkDistance?: (
    edge: GraphEdge<E>,
    context: ForceEdgeContext<N>
  ) => number
  readonly linkStrength?: (
    edge: GraphEdge<E>,
    context: ForceEdgeContext<N>
  ) => number
  readonly maxNodes?: number
  readonly maxEdges?: number
}
export class ForceAccessorError extends Error {
  readonly accessor: string
  readonly itemKey: string
  constructor(accessor: string, itemKey: string, cause: unknown) {
    super(
      `Force accessor ${accessor} failed for key ${JSON.stringify(itemKey)}.`,
      { cause }
    )
    this.name = 'ForceAccessorError'
    this.accessor = accessor
    this.itemKey = itemKey
  }
}

const nodeFields = [
  'nodeCharge',
  'nodeCollisionRadius',
  'nodeCenterStrength',
  'nodeMass'
] as const
const edgeFields = ['linkDistance', 'linkStrength'] as const
const fields = [...nodeFields, ...edgeFields] as const
type Field = (typeof fields)[number]
const maximum = 1e9

/** Internal wire representation. Never exported from the package entry point. */
export interface CompiledForceProfile {
  readonly graphVersion: number
  readonly view?: LayoutViewIdentity
  readonly maxNodes: number
  readonly maxEdges: number
  readonly nodes: readonly {
    readonly id: GraphId
    readonly key: string
    readonly position: Point | null
  }[]
  readonly edges: readonly {
    readonly id: GraphId
    readonly key: string
    readonly source: GraphId
    readonly target: GraphId
    readonly sourceKey: string
    readonly targetKey: string
    readonly directed: boolean
  }[]
  readonly values: Readonly<Partial<Record<Field, readonly number[]>>>
}

export function normalizeForceAccessors<N, E>(
  input: ForceAccessors<N, E> | undefined
): Readonly<ForceAccessors<N, E>> | undefined {
  if (input === undefined) return undefined
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new TypeError('Force accessors must be an object.')
  const allowed: readonly string[] = [...fields, 'maxNodes', 'maxEdges']
  for (const key of Object.keys(input))
    if (!allowed.includes(key))
      throw new TypeError(
        `Force accessors have the unknown key ${JSON.stringify(key)}. Allowed: ${allowed.join(', ')}.`
      )
  const copy = { ...input }
  for (const field of fields)
    if (copy[field] !== undefined && typeof copy[field] !== 'function')
      throw new TypeError(`Force accessor ${field} must be a function.`)
  budget(copy.maxNodes ?? 5000, 20000, 'nodes')
  budget(copy.maxEdges ?? 20000, 100000, 'edges')
  return Object.freeze(copy)
}

export function compileForceProfile<N, E>(
  input: LayoutInput<N, E>,
  accessors: Readonly<ForceAccessors<N, E>>,
  current: () => boolean
): CompiledForceProfile {
  assertCurrent(current)
  const maxNodes = budget(accessors.maxNodes ?? 5000, 20000, 'nodes'),
    maxEdges = budget(accessors.maxEdges ?? 20000, 100000, 'edges')
  const byKey = validateInput(input, maxNodes, maxEdges)
  const graphVersion = input.version,
    nodeRecords = [...input.nodes],
    edgeRecords = [...input.edges]
  const topology = new Map(
    nodeRecords.map((node) => [
      node.key,
      { degree: 0, inDegree: 0, outDegree: 0, undirectedDegree: 0 }
    ])
  )
  for (const edge of edgeRecords) {
    const source = topology.get(edge.sourceKey)!,
      target = topology.get(edge.targetKey)!
    source.degree++
    target.degree++
    if (edge.directed) {
      source.outDegree++
      target.inDegree++
    } else {
      source.undirectedDegree++
      target.undirectedDegree++
    }
  }
  for (const value of topology.values()) Object.freeze(value)
  const nodes = Object.freeze(
    nodeRecords.map((node) =>
      Object.freeze({
        id: node.id,
        key: node.key,
        position:
          node.position === null ? null : Object.freeze({ ...node.position })
      })
    )
  )
  const edges = Object.freeze(
    edgeRecords.map((edge) =>
      Object.freeze({
        id: edge.id,
        key: edge.key,
        source: edge.source,
        target: edge.target,
        sourceKey: edge.sourceKey,
        targetKey: edge.targetKey,
        directed: edge.directed
      })
    )
  )
  const view = readView(input)
  const values: Partial<Record<Field, number[]>> = {}
  for (const field of fields)
    if (accessors[field] !== undefined) values[field] = []
  for (const node of nodeRecords) {
    const context = topology.get(node.key)!
    for (const field of nodeFields) {
      const accessor = accessors[field]
      if (accessor)
        values[field]!.push(
          evaluate(field, node.key, () => accessor(node, context), current)
        )
    }
  }
  for (const edge of edgeRecords) {
    const context: ForceEdgeContext<N> = Object.freeze({
      source: byKey.get(edge.sourceKey)!,
      target: byKey.get(edge.targetKey)!,
      sourceTopology: topology.get(edge.sourceKey)!,
      targetTopology: topology.get(edge.targetKey)!
    })
    for (const field of edgeFields) {
      const accessor = accessors[field]
      if (accessor)
        values[field]!.push(
          evaluate(field, edge.key, () => accessor(edge, context), current)
        )
    }
  }
  for (const list of Object.values(values)) Object.freeze(list)
  const profile: CompiledForceProfile = Object.freeze({
    graphVersion,
    ...(view ? { view } : {}),
    maxNodes,
    maxEdges,
    nodes,
    edges,
    values: Object.freeze(values)
  })
  assertCurrent(current)
  validateForceProfile(input, profile)
  return profile
}

/** Check exact source/view/order/positions and every numeric value before allocation. */
export function validateForceProfile<N, E>(
  input: LayoutInput<N, E>,
  profile: CompiledForceProfile
): void {
  if (!profile || typeof profile !== 'object')
    throw new TypeError('Invalid compiled force profile.')
  const maxNodes = budget(profile.maxNodes, 20000, 'nodes'),
    maxEdges = budget(profile.maxEdges, 100000, 'edges')
  validateInput(input, maxNodes, maxEdges)
  const view = readView(input)
  if (
    profile.graphVersion !== input.version ||
    profile.view?.id !== view?.id ||
    profile.view?.version !== view?.version ||
    !Array.isArray(profile.nodes) ||
    profile.nodes.length !== input.nodes.length ||
    !Array.isArray(profile.edges) ||
    profile.edges.length !== input.edges.length ||
    !profile.values ||
    typeof profile.values !== 'object'
  )
    throw new Error('Compiled force profile provenance or coverage mismatch.')
  for (let index = 0; index < input.nodes.length; index++) {
    const node = input.nodes[index],
      binding = profile.nodes[index]
    if (
      !binding ||
      binding.id !== node.id ||
      binding.key !== node.key ||
      (binding.position === null) !== (node.position === null) ||
      (binding.position !== null &&
        node.position !== null &&
        (binding.position.x !== node.position.x ||
          binding.position.y !== node.position.y))
    )
      throw new Error('Compiled force profile node/position binding mismatch.')
  }
  for (let index = 0; index < input.edges.length; index++) {
    const edge = input.edges[index],
      binding = profile.edges[index]
    if (
      !binding ||
      binding.id !== edge.id ||
      binding.key !== edge.key ||
      binding.source !== edge.source ||
      binding.target !== edge.target ||
      binding.sourceKey !== edge.sourceKey ||
      binding.targetKey !== edge.targetKey ||
      binding.directed !== edge.directed
    )
      throw new Error('Compiled force profile edge binding mismatch.')
  }
  for (const key of Object.keys(profile.values))
    if (!fields.includes(key as Field))
      throw new Error('Unknown compiled force field.')
  for (const field of fields) {
    const list = profile.values[field]
    if (list === undefined) continue
    const count = nodeFields.includes(field as (typeof nodeFields)[number])
      ? input.nodes.length
      : input.edges.length
    if (!Array.isArray(list) || list.length !== count)
      throw new Error('Compiled force profile numeric coverage mismatch.')
    for (let index = 0; index < list.length; index++)
      validateValue(field, list[index])
  }
}

export function assertCurrent(current: () => boolean, cause?: unknown): void {
  if (!current())
    throw createLayoutAbortError(
      'Force accessor request was superseded or cancelled.',
      'superseded',
      { cause }
    )
}
export function validateAccessorPosition(point: Point): void {
  validateAccessorCoordinates(point?.x, point?.y)
}
export function validateAccessorCoordinates(x: unknown, y: unknown): void {
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    Math.abs(x) > maximum ||
    Math.abs(y) > maximum
  )
    throw new RangeError(
      'Accessor force positions must be finite and bounded by 1e9.'
    )
}
export function assertAccessorIterations(iterations: number): void {
  if (!Number.isSafeInteger(iterations) || iterations < 0 || iterations > 10000)
    throw new RangeError(
      'Accessor force iterations must be an integer in [0, 10000].'
    )
}
export function assertAccessorOptions(
  options: ResolvedForceLayoutOptions
): void {
  assertAccessorIterations(options.iterations)
  validateAccessorPosition(options.center)
  validateValue('nodeCharge', options.chargeStrength)
  validateValue('nodeCollisionRadius', options.collisionRadius)
  validateValue('nodeCenterStrength', options.centerStrength)
  validateValue('linkDistance', options.linkDistance)
}
/** Strip app data/functions; preserve exact normalized bindings and view provenance. */
export function forceSnapshotDto<N, E>(input: LayoutInput<N, E>): LayoutInput {
  const view = readView(input)
  return {
    version: input.version,
    bounds: input.bounds,
    ...(view ? { view } : {}),
    nodes: input.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      label: node.label,
      position: node.position === null ? null : { ...node.position },
      needsLayout: node.needsLayout,
      index: node.index,
      attributes: {}
    })),
    edges: input.edges.map((edge) => ({
      id: edge.id,
      key: edge.key,
      source: edge.source,
      target: edge.target,
      sourceKey: edge.sourceKey,
      targetKey: edge.targetKey,
      label: edge.label,
      directed: edge.directed,
      generatedId: edge.generatedId,
      index: edge.index,
      attributes: {}
    }))
  }
}
function evaluate(
  field: Field,
  key: string,
  callback: () => number,
  current: () => boolean
): number {
  assertCurrent(current)
  try {
    const value = callback()
    assertCurrent(current)
    validateValue(field, value)
    return value
  } catch (cause) {
    assertCurrent(current, cause)
    throw new ForceAccessorError(field, key, cause)
  }
}
function validateValue(field: Field, value: number): void {
  const minimum =
      field === 'nodeCharge' ? -maximum : field === 'nodeMass' ? 1e-9 : 0,
    cap =
      field === 'linkStrength' || field === 'nodeCenterStrength' ? 1 : maximum
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > cap
  )
    throw new RangeError(
      `Force ${field} must be finite in [${minimum}, ${cap}].`
    )
}
function budget(value: number, cap: number, kind: string): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > cap)
    throw new RangeError(
      `Force accessor ${kind} budget must be an integer in [0, ${cap}].`
    )
  return value
}
function validId(value: unknown): value is GraphId {
  return (
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
}
function validateInput<N, E>(
  input: LayoutInput<N, E>,
  maxNodes: number,
  maxEdges: number
): Map<string, GraphNode<N>> {
  if (
    !input ||
    !Array.isArray(input.nodes) ||
    !Array.isArray(input.edges) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 0
  )
    throw new Error('Invalid force accessor snapshot.')
  if (input.nodes.length > maxNodes || input.edges.length > maxEdges)
    throw new RangeError('Force accessor graph exceeds its node/edge budget.')
  const nodes = new Map<string, GraphNode<N>>()
  for (const node of input.nodes) {
    if (
      !node ||
      !validId(node.id) ||
      node.key !== String(node.id) ||
      nodes.has(node.key)
    )
      throw new Error('Force nodes require unique Core-normalized IDs/keys.')
    if (node.position !== null) validateAccessorPosition(node.position)
    nodes.set(node.key, node)
  }
  const edges = new Set<string>()
  for (const edge of input.edges) {
    if (
      !edge ||
      !validId(edge.id) ||
      edge.key !== String(edge.id) ||
      edges.has(edge.key) ||
      !validId(edge.source) ||
      !validId(edge.target) ||
      edge.sourceKey !== String(edge.source) ||
      edge.targetKey !== String(edge.target) ||
      !nodes.has(edge.sourceKey) ||
      !nodes.has(edge.targetKey) ||
      typeof edge.directed !== 'boolean'
    )
      throw new Error(
        'Force edges require unique normalized IDs/keys and known endpoints.'
      )
    edges.add(edge.key)
  }
  readView(input)
  return nodes
}
function readView(input: LayoutInput): LayoutViewIdentity | undefined {
  const value = (input as LayoutInput & { view?: LayoutViewIdentity }).view
  if (value === undefined) return undefined
  if (
    !value ||
    typeof value.id !== 'string' ||
    value.id.length === 0 ||
    !Number.isSafeInteger(value.version) ||
    value.version < 0
  )
    throw new Error('Invalid force view identity.')
  return Object.freeze({ id: value.id, version: value.version })
}
