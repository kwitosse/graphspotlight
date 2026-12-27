/**
 * Property tests for random GraphStore mutation sequences (ADOPT-13 #184).
 *
 * A small reference model replays every operation. After each step the store
 * must agree with the model on IDs, order, provenance (source/target keys,
 * generated edge IDs), adjacency indexes, bounds, versions and events. Failed
 * operations, including failed batches, must leave the store untouched.
 *
 * Replay one failing sequence with
 * `GRAPHORA_PROPERTY_SEED=<seed> pnpm vitest run tests/core-mutation-properties.test.ts`.
 * `GRAPHORA_PROPERTY_RUNS` raises the number of sequences for a longer soak.
 */
import { describe, expect, it } from 'vitest'

import {
  GraphError,
  createGraphStore,
  type GraphBatchOperation,
  type GraphErrorCode,
  type GraphEvent,
  type GraphId,
  type GraphStore,
  type Point,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'

type Data = { readonly tag: string } | undefined

interface ModelNode {
  readonly id: GraphId
  readonly key: string
  readonly label: string | undefined
  readonly data: Data
  readonly position: Point | null
}

interface ModelEdge {
  readonly id: GraphId
  readonly key: string
  readonly sourceKey: string
  readonly targetKey: string
  readonly directed: boolean
  readonly label: string | undefined
  readonly data: Data
}

interface Model {
  nodes: Map<string, ModelNode>
  edges: Map<string, ModelEdge>
  sequence: number
}

type Step =
  | { readonly kind: 'add-node'; readonly node: RawNode<Data> }
  | { readonly kind: 'add-edge'; readonly edge: RawEdge<Data> }
  | { readonly kind: 'remove-node'; readonly id: GraphId }
  | { readonly kind: 'remove-edge'; readonly id: GraphId }
  | { readonly kind: 'update-node-data'; readonly id: GraphId; data: Data }
  | { readonly kind: 'update-edge-data'; readonly id: GraphId; data: Data }
  | {
      readonly kind: 'update-node-position'
      readonly id: GraphId
      readonly position: Point | null
    }
  | {
      readonly kind: 'batch'
      readonly operations: readonly GraphBatchOperation<Data, Data>[]
    }
  | { readonly kind: 'load'; readonly graph: RawGraph<Data, Data> }
  | { readonly kind: 'clear' }

class Rejection extends Error {
  constructor(readonly code: GraphErrorCode) {
    super(code)
  }
}

// Numeric and string IDs collide after normalization on purpose ("1" vs 1).
const NODE_IDS: readonly GraphId[] = ['a', 'b', 'c', 'd', 1, '1', 2, 'x y', 'ü']
const EDGE_IDS: readonly GraphId[] = ['e1', 'e2', 'e3', 7, '7', 'ä→ö']
const LABELS = [undefined, 'Alpha', 'Βήτα', '']

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

class Random {
  private readonly next: () => number

  constructor(seed: number) {
    this.next = mulberry32(seed)
  }

  int(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive)
  }

  chance(probability: number): boolean {
    return this.next() < probability
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)] as T
  }
}

function key(id: GraphId): string {
  return String(id)
}

function existingOrRandom(
  random: Random,
  existing: readonly GraphId[],
  pool: readonly GraphId[]
): GraphId {
  return existing.length > 0 && random.chance(0.8)
    ? random.pick(existing)
    : random.pick(pool)
}

function randomPosition(random: Random): Point | null {
  if (random.chance(0.25)) return null
  return { x: random.int(201) - 100, y: random.int(201) - 100 }
}

function randomData(random: Random): Data {
  return random.chance(0.3) ? undefined : { tag: `t${random.int(5)}` }
}

function randomRawNode(random: Random, id: GraphId): RawNode<Data> {
  const position = randomPosition(random)
  return {
    id,
    label: random.pick(LABELS),
    data: randomData(random),
    ...(position === null ? {} : { position })
  }
}

function randomRawEdge(
  random: Random,
  nodeIds: readonly GraphId[],
  withId: boolean
): RawEdge<Data> {
  return {
    ...(withId ? { id: random.pick(EDGE_IDS) } : {}),
    source: existingOrRandom(random, nodeIds, NODE_IDS),
    target: existingOrRandom(random, nodeIds, NODE_IDS),
    directed: random.chance(0.8),
    label: random.pick(LABELS),
    data: randomData(random)
  }
}

function randomBatchOperation(
  random: Random,
  nodeIds: readonly GraphId[],
  edgeIds: readonly GraphId[]
): GraphBatchOperation<Data, Data> {
  switch (random.int(9)) {
    case 0:
      return {
        type: 'add-node',
        node: randomRawNode(random, random.pick(NODE_IDS))
      }
    case 1:
      return {
        type: 'add-edge',
        edge: randomRawEdge(random, nodeIds, random.chance(0.4))
      }
    case 2:
      return {
        type: 'remove-node',
        id: existingOrRandom(random, nodeIds, NODE_IDS)
      }
    case 3:
      return {
        type: 'remove-edge',
        id: existingOrRandom(random, edgeIds, EDGE_IDS)
      }
    case 4:
      return {
        type: 'update-node-label',
        id: existingOrRandom(random, nodeIds, NODE_IDS),
        label: random.pick(LABELS)
      }
    case 5:
      return {
        type: 'update-edge-label',
        id: existingOrRandom(random, edgeIds, EDGE_IDS),
        label: random.pick(LABELS)
      }
    case 6: {
      const operation = {
        type: 'update-edge-endpoints' as const,
        id: existingOrRandom(random, edgeIds, EDGE_IDS),
        source: existingOrRandom(random, nodeIds, NODE_IDS),
        target: existingOrRandom(random, nodeIds, NODE_IDS)
      }
      return random.chance(0.5)
        ? { ...operation, directed: random.chance(0.5) }
        : operation
    }
    case 7:
      return {
        type: 'update-node-data',
        id: existingOrRandom(random, nodeIds, NODE_IDS),
        data: randomData(random)
      }
    default:
      return {
        type: 'update-node-position',
        id: existingOrRandom(random, nodeIds, NODE_IDS),
        position: randomPosition(random)
      }
  }
}

function randomGraph(random: Random): RawGraph<Data, Data> {
  const nodes: RawNode<Data>[] = []
  const used = new Set<string>()
  for (const id of NODE_IDS) {
    if (!used.has(key(id)) && random.chance(0.5)) {
      used.add(key(id))
      nodes.push(randomRawNode(random, id))
    }
  }
  const nodeIds = nodes.map((node) => node.id)
  const edges: RawEdge<Data>[] = []
  const edgeKeys = new Set<string>()
  if (nodeIds.length > 0) {
    for (let index = 0; index < random.int(6); index += 1) {
      const edge = {
        ...randomRawEdge(random, nodeIds, random.chance(0.5)),
        source: random.pick(nodeIds),
        target: random.pick(nodeIds)
      }
      const edgeKey =
        edge.id === undefined
          ? `__edge:${key(edge.source)}->${key(edge.target)}:${String(edges.length)}`
          : key(edge.id)
      if (edgeKeys.has(edgeKey)) continue
      edgeKeys.add(edgeKey)
      edges.push(edge)
    }
  }
  return { nodes, edges }
}

function randomStep(random: Random, model: Model): Step {
  const nodeIds = [...model.nodes.values()].map((node) => node.id)
  const edgeIds = [...model.edges.values()].map((edge) => edge.id)
  const roll = random.int(100)

  if (roll < 22) {
    return {
      kind: 'add-node',
      node: randomRawNode(random, random.pick(NODE_IDS))
    }
  }
  if (roll < 44) {
    return {
      kind: 'add-edge',
      edge: randomRawEdge(random, nodeIds, random.chance(0.4))
    }
  }
  if (roll < 52) {
    return {
      kind: 'remove-node',
      id: existingOrRandom(random, nodeIds, NODE_IDS)
    }
  }
  if (roll < 60) {
    return {
      kind: 'remove-edge',
      id: existingOrRandom(random, edgeIds, EDGE_IDS)
    }
  }
  if (roll < 65) {
    return {
      kind: 'update-node-data',
      id: existingOrRandom(random, nodeIds, NODE_IDS),
      data: randomData(random)
    }
  }
  if (roll < 70) {
    return {
      kind: 'update-edge-data',
      id: existingOrRandom(random, edgeIds, EDGE_IDS),
      data: randomData(random)
    }
  }
  if (roll < 76) {
    return {
      kind: 'update-node-position',
      id: existingOrRandom(random, nodeIds, NODE_IDS),
      position: randomPosition(random)
    }
  }
  if (roll < 96) {
    // Batches see the IDs that earlier operations in the same batch add.
    const operations: GraphBatchOperation<Data, Data>[] = []
    const batchNodeIds = [...nodeIds]
    const batchEdgeIds = [...edgeIds]
    for (let index = 0; index < 1 + random.int(5); index += 1) {
      const operation = randomBatchOperation(random, batchNodeIds, batchEdgeIds)
      if (operation.type === 'add-node') batchNodeIds.push(operation.node.id)
      if (operation.type === 'add-edge' && operation.edge.id !== undefined)
        batchEdgeIds.push(operation.edge.id)
      operations.push(operation)
    }
    return { kind: 'batch', operations }
  }
  if (roll < 98) return { kind: 'load', graph: randomGraph(random) }
  return { kind: 'clear' }
}

function cloneModel(model: Model): Model {
  return {
    nodes: new Map(model.nodes),
    edges: new Map(model.edges),
    sequence: model.sequence
  }
}

function requireNode(model: Model, id: GraphId): ModelNode {
  const node = model.nodes.get(key(id))
  if (node === undefined) throw new Rejection('UNKNOWN_NODE_ID')
  return node
}

function requireEdge(model: Model, id: GraphId): ModelEdge {
  const edge = model.edges.get(key(id))
  if (edge === undefined) throw new Rejection('UNKNOWN_EDGE_ID')
  return edge
}

function modelAddNode(model: Model, raw: RawNode<Data>): void {
  if (model.nodes.has(key(raw.id))) throw new Rejection('DUPLICATE_NODE_ID')
  model.nodes.set(key(raw.id), {
    id: raw.id,
    key: key(raw.id),
    label: raw.label,
    data: raw.data,
    position: raw.position ?? null
  })
}

function sequenceAfter(id: GraphId): number {
  const match = /^__edge:.*:(\d+)$/.exec(key(id))
  return match === null ? 0 : Number(match[1]) + 1
}

function modelAddEdge(model: Model, raw: RawEdge<Data>): void {
  const sourceKey = key(raw.source)
  const targetKey = key(raw.target)
  if (!model.nodes.has(sourceKey)) throw new Rejection('MISSING_EDGE_SOURCE')
  if (!model.nodes.has(targetKey)) throw new Rejection('MISSING_EDGE_TARGET')
  const generated = raw.id === undefined
  const id =
    raw.id ?? `__edge:${sourceKey}->${targetKey}:${String(model.sequence)}`
  if (model.edges.has(key(id))) {
    throw new Rejection(
      generated ? 'GENERATED_EDGE_ID_COLLISION' : 'DUPLICATE_EDGE_ID'
    )
  }
  model.edges.set(key(id), {
    id,
    key: key(id),
    sourceKey,
    targetKey,
    directed: raw.directed ?? true,
    label: raw.label,
    data: raw.data
  })
  model.sequence = Math.max(model.sequence, sequenceAfter(id))
}

function modelRemoveNode(model: Model, id: GraphId): void {
  const node = requireNode(model, id)
  model.nodes.delete(node.key)
  for (const edge of [...model.edges.values()]) {
    if (edge.sourceKey === node.key || edge.targetKey === node.key) {
      model.edges.delete(edge.key)
    }
  }
}

function modelBatchOperation(
  model: Model,
  operation: GraphBatchOperation<Data, Data>
): void {
  switch (operation.type) {
    case 'add-node':
      modelAddNode(model, operation.node)
      return
    case 'add-edge':
      modelAddEdge(model, operation.edge)
      return
    case 'remove-node':
      modelRemoveNode(model, operation.id)
      return
    case 'remove-edge':
      model.edges.delete(requireEdge(model, operation.id).key)
      return
    case 'update-node-label': {
      const node = requireNode(model, operation.id)
      model.nodes.set(node.key, { ...node, label: operation.label })
      return
    }
    case 'update-edge-label': {
      const edge = requireEdge(model, operation.id)
      model.edges.set(edge.key, { ...edge, label: operation.label })
      return
    }
    case 'update-edge-endpoints': {
      const edge = requireEdge(model, operation.id)
      const source = requireNode(model, operation.source)
      const target = requireNode(model, operation.target)
      // Rewiring keeps the edge's identity and its place in edge order.
      model.edges.set(edge.key, {
        ...edge,
        sourceKey: source.key,
        targetKey: target.key,
        directed: operation.directed ?? edge.directed
      })
      return
    }
    case 'update-node-data': {
      const node = requireNode(model, operation.id)
      model.nodes.set(node.key, { ...node, data: operation.data })
      return
    }
    case 'update-node-position': {
      const node = requireNode(model, operation.id)
      model.nodes.set(node.key, {
        ...node,
        position: operation.position
      })
      return
    }
    default:
      throw new Error(`Model does not cover ${operation.type}.`)
  }
}

/** Apply a step to a copy of the model; returns the next model or a rejection. */
function applyToModel(model: Model, step: Step): Model {
  const next = cloneModel(model)
  switch (step.kind) {
    case 'add-node':
      modelAddNode(next, step.node)
      break
    case 'add-edge':
      modelAddEdge(next, step.edge)
      break
    case 'remove-node':
      modelRemoveNode(next, step.id)
      break
    case 'remove-edge':
      next.edges.delete(requireEdge(next, step.id).key)
      break
    case 'update-node-data': {
      const node = requireNode(next, step.id)
      next.nodes.set(node.key, { ...node, data: step.data })
      break
    }
    case 'update-edge-data': {
      const edge = requireEdge(next, step.id)
      next.edges.set(edge.key, { ...edge, data: step.data })
      break
    }
    case 'update-node-position': {
      const node = requireNode(next, step.id)
      next.nodes.set(node.key, { ...node, position: step.position })
      break
    }
    case 'batch':
      for (const operation of step.operations) {
        modelBatchOperation(next, operation)
      }
      break
    case 'load': {
      next.nodes = new Map()
      next.edges = new Map()
      for (const node of step.graph.nodes) modelAddNode(next, node)
      const edges = step.graph.edges ?? []
      for (const [index, edge] of edges.entries()) {
        const id =
          edge.id ??
          `__edge:${key(edge.source)}->${key(edge.target)}:${String(index)}`
        next.edges.set(key(id), {
          id,
          key: key(id),
          sourceKey: key(edge.source),
          targetKey: key(edge.target),
          directed: edge.directed ?? true,
          label: edge.label,
          data: edge.data
        })
      }
      next.sequence = Math.max(
        next.sequence,
        edges.length,
        ...edges.map((edge) =>
          edge.id === undefined ? 0 : sequenceAfter(edge.id)
        )
      )
      break
    }
    case 'clear':
      next.nodes = new Map()
      next.edges = new Map()
      break
  }
  return next
}

function applyToStore(store: GraphStore<Data, Data>, step: Step): number {
  switch (step.kind) {
    case 'add-node':
      return store.addNode(step.node).version
    case 'add-edge':
      return store.addEdge(step.edge).version
    case 'remove-node':
      return store.removeNode(step.id).version
    case 'remove-edge':
      return store.removeEdge(step.id).version
    case 'update-node-data':
      return store.updateNodeData(step.id, step.data).version
    case 'update-edge-data':
      return store.updateEdgeData(step.id, step.data).version
    case 'update-node-position':
      return store.updateNodePosition(step.id, step.position).version
    case 'batch':
      return store.applyBatch(step.operations).version
    case 'load':
      return store.loadGraph(step.graph).version
    case 'clear':
      return store.clear().version
  }
}

function expectedBounds(model: Model): unknown {
  const positions = [...model.nodes.values()]
    .map((node) => node.position)
    .filter((position): position is Point => position !== null)
  if (positions.length === 0) return null
  const xs = positions.map((point) => point.x)
  const ys = positions.map((point) => point.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const maxX = Math.max(...xs)
  const maxY = Math.max(...ys)
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

function edgeKeys(edges: readonly { key: string }[]): string[] {
  return edges.map((edge) => edge.key)
}

function expectStoreMatchesModel(
  store: GraphStore<Data, Data>,
  model: Model
): void {
  const nodes = store.getNodes()
  const edges = store.getEdges()
  const modelNodes = [...model.nodes.values()]
  const modelEdges = [...model.edges.values()]

  expect(Object.isFrozen(nodes)).toBe(true)
  expect(Object.isFrozen(edges)).toBe(true)

  // IDs, order, dense indexes and node fields.
  expect(
    nodes.map((node, index) => ({
      id: node.id,
      key: node.key,
      label: node.label,
      data: node.data,
      position: node.position,
      needsLayout: node.needsLayout,
      index: node.index === index
    }))
  ).toEqual(
    modelNodes.map((node) => ({
      id: node.id,
      key: node.key,
      label: node.label,
      data: node.data,
      position: node.position,
      needsLayout: node.position === null,
      index: true
    }))
  )

  // Edge identity and provenance of endpoints.
  expect(
    edges.map((edge, index) => ({
      id: edge.id,
      key: edge.key,
      sourceKey: edge.sourceKey,
      targetKey: edge.targetKey,
      sourceMatches: key(edge.source) === edge.sourceKey,
      targetMatches: key(edge.target) === edge.targetKey,
      directed: edge.directed,
      label: edge.label,
      data: edge.data,
      generatedId: edge.generatedId,
      index: edge.index === index
    }))
  ).toEqual(
    modelEdges.map((edge) => ({
      id: edge.id,
      key: edge.key,
      sourceKey: edge.sourceKey,
      targetKey: edge.targetKey,
      sourceMatches: true,
      targetMatches: true,
      directed: edge.directed,
      label: edge.label,
      data: edge.data,
      generatedId: key(edge.id).startsWith('__edge:'),
      index: true
    }))
  )

  for (const id of NODE_IDS) {
    expect(store.getNode(id)?.key).toBe(model.nodes.get(key(id))?.key)
  }
  for (const id of EDGE_IDS) {
    expect(store.getEdge(id)?.key).toBe(model.edges.get(key(id))?.key)
  }

  // Adjacency indexes agree with a scan of the edge list, in edge order.
  for (const node of modelNodes) {
    const outgoing = modelEdges.filter((edge) => edge.sourceKey === node.key)
    const incoming = modelEdges.filter((edge) => edge.targetKey === node.key)
    const incident = modelEdges.filter(
      (edge) => edge.sourceKey === node.key || edge.targetKey === node.key
    )
    expect(edgeKeys(store.getOutgoingEdges(node.id))).toEqual(
      edgeKeys(outgoing)
    )
    expect(edgeKeys(store.getIncomingEdges(node.id))).toEqual(
      edgeKeys(incoming)
    )
    expect(edgeKeys(store.getIncidentEdges(node.id))).toEqual(
      edgeKeys(incident)
    )

    const neighbors = new Set<string>()
    for (const edge of outgoing) neighbors.add(edge.targetKey)
    for (const edge of incoming) neighbors.add(edge.sourceKey)
    neighbors.delete(node.key)
    expect(
      store
        .getNeighbors(node.id)
        .map((neighbor) => neighbor.key)
        .sort()
    ).toEqual([...neighbors].sort())

    for (const other of modelNodes) {
      expect(edgeKeys(store.getEdgesBetween(node.id, other.id))).toEqual(
        edgeKeys(
          modelEdges.filter(
            (edge) =>
              edge.sourceKey === node.key && edge.targetKey === other.key
          )
        )
      )
      expect(
        edgeKeys(store.getEdgesBetween(node.id, other.id, { directed: false }))
      ).toEqual(
        edgeKeys(
          modelEdges.filter(
            (edge) =>
              (edge.sourceKey === node.key && edge.targetKey === other.key) ||
              (edge.sourceKey === other.key && edge.targetKey === node.key)
          )
        )
      )
    }
  }

  for (const id of NODE_IDS) {
    if (!model.nodes.has(key(id))) {
      expect(store.getIncidentEdges(id)).toEqual([])
      expect(store.getNeighbors(id)).toEqual([])
    }
  }

  expect(store.getBounds()).toEqual(expectedBounds(model))
}

function describeStep(step: Step): string {
  return JSON.stringify(step)
}

/**
 * Reading after every step hides mistakes in work that the store puts off until
 * the next read, so `readEvery` leaves some steps unread.
 */
function runSequence(seed: number, steps: number, readEvery = 1): void {
  const random = new Random(seed)
  const store = createGraphStore<Data, Data>()
  let model: Model = { nodes: new Map(), edges: new Map(), sequence: 0 }
  const events: GraphEvent<Data, Data>[] = []
  store.onAny((event) => events.push(event))
  const history: string[] = []

  for (let stepIndex = 0; stepIndex < steps; stepIndex += 1) {
    const step = randomStep(random, model)
    history.push(describeStep(step))
    const context = `seed ${String(seed)}, step ${String(stepIndex)}:\n${history.join('\n')}`
    const versionBefore = store.getVersion()
    const reads = stepIndex % readEvery === readEvery - 1
    const snapshotBefore = reads ? store.snapshot() : undefined
    events.length = 0

    let expected: Model | Rejection
    try {
      expected = applyToModel(model, step)
    } catch (error) {
      if (!(error instanceof Rejection)) throw error
      expected = error
    }

    let actualVersion: number | undefined
    let actualError: unknown
    try {
      actualVersion = applyToStore(store, step)
    } catch (error) {
      actualError = error
    }

    if (expected instanceof Rejection) {
      expect(actualError, context).toBeInstanceOf(GraphError)
      expect(
        (actualError as GraphError).issues.map((issue) => issue.code),
        context
      ).toContain(expected.code)
      // Failed mutations, including batches, are atomic.
      expect(store.getVersion(), context).toBe(versionBefore)
      if (snapshotBefore !== undefined) {
        expect(store.snapshot().nodes, context).toBe(snapshotBefore.nodes)
        expect(store.snapshot().edges, context).toBe(snapshotBefore.edges)
      }
      expect(events, context).toEqual([])
    } else {
      expect(actualError, context).toBeUndefined()
      model = expected
      expect(actualVersion, context).toBe(versionBefore + 1)
      expect(store.getVersion(), context).toBe(versionBefore + 1)
      expect(events.length, context).toBeGreaterThan(0)
      expect(
        events.every((event) => event.version === actualVersion),
        context
      ).toBe(true)
      expect(events.at(-1)?.type, context).toBe('graph:changed')
    }

    if (!reads) continue
    try {
      expectStoreMatchesModel(store, model)
    } catch (error) {
      throw new Error(`${context}\n\n${String(error)}`, { cause: error })
    }
  }
}

const fixedSeed = process.env.GRAPHORA_PROPERTY_SEED
const runs = Number(process.env.GRAPHORA_PROPERTY_RUNS ?? 150)
const seeds =
  fixedSeed === undefined
    ? Array.from({ length: runs }, (_, index) => 0x9e3779b1 ^ (index * 7919))
    : [Number(fixedSeed)]

describe('GraphStore random mutation sequences', () => {
  it(`keeps IDs, adjacency, provenance and versions consistent (${String(seeds.length)} seeded sequences)`, () => {
    for (const seed of seeds) {
      runSequence(seed >>> 0, 60)
    }
  })

  it('stays consistent when several changes happen between two reads', () => {
    for (const seed of seeds) {
      runSequence(seed >>> 0, 60, 2 + ((seed >>> 0) % 9))
    }
  })

  it('rejects a whole batch when a later operation fails', () => {
    const store = createGraphStore<Data, Data>({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'e1', source: 'a', target: 'b' }]
    })
    const before = store.snapshot()

    expect(() =>
      store.applyBatch([
        { type: 'remove-node', id: 'a' },
        { type: 'add-node', node: { id: 'c' } },
        { type: 'add-edge', edge: { source: 'a', target: 'c' } }
      ])
    ).toThrow(GraphError)

    expect(store.snapshot()).toEqual(before)
    expect(store.getIncidentEdges('a').map((edge) => edge.id)).toEqual(['e1'])
  })

  it('keeps edge order when a batch rewires an edge', () => {
    const store = createGraphStore<Data, Data>({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'c' }
      ]
    })

    store.applyBatch([
      { type: 'update-edge-endpoints', id: 'e1', source: 'c', target: 'a' }
    ])

    expect(store.getEdges().map((edge) => [edge.id, edge.index])).toEqual([
      ['e1', 0],
      ['e2', 1]
    ])
    expect(store.getOutgoingEdges('c').map((edge) => edge.id)).toEqual(['e1'])
    expect(store.getOutgoingEdges('a')).toEqual([])
  })
})
