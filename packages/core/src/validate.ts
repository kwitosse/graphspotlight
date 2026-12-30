import { GraphError, type GraphIssue } from './errors.js'
import {
  createGeneratedEdgeId,
  isKeyBefore,
  isValidGraphId,
  normalizeGraphId
} from './ids.js'
import { NumberedKeys } from './numbered-keys.js'
import {
  everyPlainObjectValue,
  inspectPlainArray,
  isPoint,
  isRecord
} from './plain-values.js'
import type {
  GraphAttributeValue,
  GraphId,
  GraphLabel,
  Point,
  RawEdge,
  RawGraph,
  RawGraphInput,
  RawNode
} from './types.js'

function describeId(id: GraphId): string {
  return JSON.stringify(id)
}

/** Names the fields an item has instead, such as `name` or `from`. */
function describeFields(item: object): string {
  const names = Object.keys(item)
  if (names.length === 0) return ' It is empty.'
  const rest = names.length > 6 ? ' and more' : ''
  return ` It has ${names.slice(0, 6).map(describeId).join(', ')}${rest}.`
}

// Attributes are nearly always shallow. A cycle always gets deeper than this,
// so shallow values need no ancestor bookkeeping.
const UNTRACKED_ATTRIBUTE_DEPTH = 8
/** Tells which edge names a missing node. An edge without an id has only its ends. */
export function missingEdgeEndMessage(
  end: 'source' | 'target',
  edge: Pick<RawEdge, 'id' | 'source' | 'target'>
): string {
  const { id, source, target } = edge
  const name = id === undefined ? 'the edge' : `edge ${JSON.stringify(id)}`
  return `Edge ${end} ${JSON.stringify(edge[end])} does not reference an existing node. Check ${name} from ${JSON.stringify(source)} to ${JSON.stringify(target)}.`
}

/** What one pass over a graph remembers from item to item. */
interface ValidationPass {
  readonly ancestors: Set<object>
  /** Items often share their attributes, so the last valid ones are known. */
  valid?: object
}

function isGraphAttributeValue(
  value: unknown,
  depth: number,
  ancestors: Set<object>
): value is GraphAttributeValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return true
  }

  if (typeof value !== 'object') return false
  const tracked = depth >= UNTRACKED_ATTRIBUTE_DEPTH
  if (tracked) {
    if (ancestors.has(value)) return false
    ancestors.add(value)
  }

  try {
    if (Array.isArray(value)) {
      const inspection = inspectPlainArray(value)
      return (
        inspection.ok &&
        inspection.values.every((item) =>
          isGraphAttributeValue(item, depth + 1, ancestors)
        )
      )
    }

    return everyPlainObjectValue(
      value,
      isGraphAttributeValue,
      depth + 1,
      ancestors
    )
  } finally {
    if (tracked) ancestors.delete(value)
  }
}

export function isLabel(label: unknown): label is GraphLabel | undefined {
  return label == null || typeof label === 'string' || typeof label === 'number'
}

function validateOptionalLabel(
  label: unknown,
  issues: GraphIssue[],
  itemType: 'node' | 'edge',
  itemId: GraphId | undefined,
  index: number
): void {
  if (isLabel(label)) return
  issues.push({
    code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
    message: `${itemType === 'node' ? 'Node' : 'Edge'} label must be text, a number or null, at index ${index}.`,
    itemType,
    itemId,
    field: 'label'
  })
}

function validateOptionalAttributes(
  attributes: unknown,
  issues: GraphIssue[],
  itemType: 'node' | 'edge',
  itemId: GraphId | undefined,
  index: number,
  pass: ValidationPass
): void {
  if (attributes === undefined || attributes === pass.valid) return
  if (
    isRecord(attributes) &&
    isGraphAttributeValue(attributes, 0, pass.ancestors)
  ) {
    pass.valid = attributes
    return
  }
  issues.push({
    code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
    message: `${itemType === 'node' ? 'Node' : 'Edge'} at index ${index} attributes must contain only string, number, boolean, null, array, or plain-object values without cycles.`,
    itemType,
    itemId,
    field: 'attributes'
  })
}

function validatePosition(
  position: unknown,
  issues: GraphIssue[],
  itemId: GraphId | undefined,
  index: number
): position is Point | undefined {
  if (position === undefined) {
    return true
  }

  if (isPoint(position)) return true
  issues.push({
    code: 'INVALID_POSITION',
    message: `Node position ${
      isRecord(position)
        ? 'x and y must be finite numbers.'
        : 'must be an object with finite x and y values.'
    } Check node ${itemId === undefined ? `at index ${index}` : describeId(itemId)}.`,
    itemType: 'node',
    itemId,
    field: 'position'
  })
  return false
}

function validateNode(
  rawNode: unknown,
  index: number,
  issues: GraphIssue[],
  pass: ValidationPass
): rawNode is RawNode {
  if (!isRecord(rawNode)) {
    issues.push({
      code: 'INVALID_NODE',
      message: `Node at index ${index} must be an object.`,
      itemType: 'node'
    })
    return false
  }

  const itemId = isValidGraphId(rawNode.id) ? rawNode.id : undefined

  if (!isValidGraphId(rawNode.id)) {
    issues.push({
      code: 'INVALID_NODE',
      message: `Node at index ${index} must have a string or finite number id.${rawNode.id === undefined ? describeFields(rawNode) : ''}`,
      itemType: 'node',
      field: 'id'
    })
  }

  validatePosition(rawNode.position, issues, itemId, index)
  validateOptionalLabel(rawNode.label, issues, 'node', itemId, index)
  validateOptionalAttributes(
    rawNode.attributes,
    issues,
    'node',
    itemId,
    index,
    pass
  )

  return true
}

function validateEdge(
  rawEdge: unknown,
  index: number,
  issues: GraphIssue[],
  pass: ValidationPass
): rawEdge is RawEdge {
  if (!isRecord(rawEdge)) {
    issues.push({
      code: 'INVALID_EDGE',
      message: `Edge at index ${index} must be an object.`,
      itemType: 'edge'
    })
    return false
  }

  const itemId = isValidGraphId(rawEdge.id) ? rawEdge.id : undefined

  if (rawEdge.id !== undefined && !isValidGraphId(rawEdge.id)) {
    issues.push({
      code: 'INVALID_EDGE',
      message: `Edge at index ${index} must have a string or finite number id when id is provided.`,
      itemType: 'edge',
      field: 'id'
    })
  }

  if (!isValidGraphId(rawEdge.source)) {
    issues.push({
      code: 'INVALID_EDGE',
      message: `Edge at index ${index} must have a string or finite number source id.${rawEdge.source === undefined ? describeFields(rawEdge) : ''}`,
      itemType: 'edge',
      itemId,
      field: 'source'
    })
  }

  if (!isValidGraphId(rawEdge.target)) {
    issues.push({
      code: 'INVALID_EDGE',
      message: `Edge at index ${index} must have a string or finite number target id.${rawEdge.target === undefined ? describeFields(rawEdge) : ''}`,
      itemType: 'edge',
      itemId,
      field: 'target'
    })
  }

  validateOptionalLabel(rawEdge.label, issues, 'edge', itemId, index)
  if (rawEdge.directed !== undefined && typeof rawEdge.directed !== 'boolean') {
    issues.push({
      code: 'INVALID_EDGE',
      message: `Edge at index ${index} must have a boolean directed value when directed is provided.`,
      itemType: 'edge',
      itemId,
      field: 'directed'
    })
  }
  validateOptionalAttributes(
    rawEdge.attributes,
    issues,
    'edge',
    itemId,
    index,
    pass
  )

  return true
}

export function validateRawGraph<NodeData = unknown, EdgeData = unknown>(
  graph: unknown
): asserts graph is RawGraph<NodeData, EdgeData> {
  runAtOnce(readRawGraph(graph, sameRecord, sameRecord))
}

interface Identified {
  readonly id?: GraphId
}

function sameRecord<Item>(item: Item): Item {
  return item
}

const STEP_ITEMS = 1000

export function runAtOnce<Result>(work: Generator<void, Result>): Result {
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}

/**
 * Validates a graph and passes each item to its reader in the same pass, up to
 * the first issue. Returns what the readers made, by normalized explicit ID.
 */
export function* readRawGraph<
  NodeRecord extends Identified,
  EdgeRecord extends Identified
>(
  graph: unknown,
  readNode: (node: RawNode, index: number) => NodeRecord,
  /** Also gets what `readNode` made of both ends, if all items are valid. */
  readEdge: (
    edge: RawEdge,
    index: number,
    source: NodeRecord,
    target: NodeRecord
  ) => EdgeRecord
): Generator<
  void,
  {
    readonly nodes: Map<string, NodeRecord> | NumberedKeys
    /** Undefined if every edge has an id that comes after the one before. */
    readonly edges: Map<string, EdgeRecord> | undefined
  }
> {
  const issues: GraphIssue[] = []

  if (!isRecord(graph)) {
    throw new GraphError([
      {
        code: 'INVALID_GRAPH',
        message: `Graph input must be an object with nodes and edges, not ${Array.isArray(graph) ? 'a list' : String(graph)}. While data loads, pass { nodes: [], edges: [] }.`,
        itemType: 'graph'
      }
    ])
  }

  if (!Array.isArray(graph.nodes)) {
    issues.push({
      code: 'INVALID_GRAPH',
      message: `Graph input must include a nodes array.${graph.nodes === undefined ? describeFields(graph) : ''}`,
      itemType: 'graph',
      field: 'nodes'
    })
  }

  if (graph.edges !== undefined && !Array.isArray(graph.edges)) {
    issues.push({
      code: 'INVALID_GRAPH',
      message: 'Graph edges must be an array when provided.',
      itemType: 'graph',
      field: 'edges'
    })
  }

  const rawNodes = Array.isArray(graph.nodes) ? graph.nodes : []
  const rawEdges = Array.isArray(graph.edges) ? graph.edges : []
  // An item read as invalid is never returned, so its raw form is enough here.
  const numbered = yield* numberIds(rawNodes)
  const numberedNodes: Identified[] = []
  const nodesByKey = numbered ? undefined : new Map<string, Identified>()
  const pass: ValidationPass = { ancestors: new Set() }
  // Ids that only count up are never there twice, and need no lookup.
  const edgesByKey = haveOrderedIds(rawEdges)
    ? undefined
    : new Map<string, Identified>()

  for (let index = 0; index < rawNodes.length; index += 1) {
    if (index % STEP_ITEMS === STEP_ITEMS - 1) yield
    const rawNode: unknown = rawNodes[index]
    if (
      !validateNode(rawNode, index, issues, pass) ||
      !isValidGraphId(rawNode.id)
    ) {
      continue
    }

    if (!nodesByKey) {
      numberedNodes.push(
        issues.length === 0 ? readNode(rawNode, index) : rawNode
      )
      continue
    }

    const key = normalizeGraphId(rawNode.id)
    const existingId = nodesByKey.get(key)?.id

    if (existingId !== undefined) {
      issues.push({
        code: 'DUPLICATE_NODE_ID',
        message: `Node id ${describeId(rawNode.id)} duplicates existing node id ${describeId(existingId)} after normalization. Give every node its own id.`,
        itemType: 'node',
        itemId: rawNode.id,
        field: 'id'
      })
      continue
    }

    nodesByKey.set(
      key,
      issues.length === 0 ? readNode(rawNode, index) : rawNode
    )
  }

  const findNode = numbered
    ? (id: GraphId) => numberedNodes[numbered.find(id)]
    : (id: GraphId) => nodesByKey?.get(normalizeGraphId(id))
  for (let start = 0; start < rawEdges.length; start += STEP_ITEMS) {
    yield
    collectEdgeIssues(
      rawEdges,
      findNode,
      edgesByKey,
      issues,
      readEdge as EdgeReader,
      undefined,
      start,
      Math.min(start + STEP_ITEMS, rawEdges.length)
    )
  }

  // Only an explicit id can collide with a generated one.
  const checkedEdges = edgesByKey?.size ? rawEdges.length : 0
  for (let index = 0; index < checkedEdges; index += 1) {
    const rawEdge: unknown = rawEdges[index]
    if (!isRecord(rawEdge) || rawEdge.id !== undefined) {
      continue
    }

    if (!isValidGraphId(rawEdge.source) || !isValidGraphId(rawEdge.target)) {
      continue
    }

    const generatedId = createGeneratedEdgeId(
      normalizeGraphId(rawEdge.source),
      normalizeGraphId(rawEdge.target),
      index
    )
    const generatedKey = normalizeGraphId(generatedId)

    if (edgesByKey?.has(generatedKey)) {
      issues.push({
        code: 'GENERATED_EDGE_ID_COLLISION',
        message: `Generated edge id ${describeId(generatedId)} collides with an explicit edge id.`,
        itemType: 'edge',
        itemId: generatedId,
        field: 'id'
      })
    }
  }

  if (issues.length > 0) {
    throw new GraphError(issues)
  }
  return {
    nodes: numbered ?? (nodesByKey as Map<string, NodeRecord>),
    edges: edgesByKey as Map<string, EdgeRecord> | undefined
  }
}

function* numberIds(
  nodes: readonly unknown[]
): Generator<void, NumberedKeys | undefined> {
  const ids: GraphId[] = []
  for (const node of nodes) {
    if (!isRecord(node) || !isValidGraphId(node.id)) return undefined
    ids.push(node.id)
  }
  return yield* NumberedKeys.from(ids, STEP_ITEMS)
}

function haveOrderedIds(edges: readonly unknown[]): boolean {
  let last = ''
  for (const edge of edges) {
    if (!isRecord(edge) || !isValidGraphId(edge.id)) return false
    const key = normalizeGraphId(edge.id)
    if (!isKeyBefore(last, key)) return false
    last = key
  }
  return true
}

type EdgeReader = (
  edge: RawEdge,
  index: number,
  source: unknown,
  target: unknown
) => Identified

function collectEdgeIssues(
  rawEdges: readonly unknown[],
  /** Returns nothing if there is no such node. */
  findNode: (id: GraphId) => unknown,
  /** Undefined if no id can be there twice. */
  edgesByKey: Map<string, Identified> | undefined,
  issues: GraphIssue[],
  readEdge: EdgeReader,
  edgeIndex: (index: number) => number = (index) => index,
  start = 0,
  end = rawEdges.length
): void {
  const pass: ValidationPass = { ancestors: new Set() }
  for (let inputIndex = start; inputIndex < end; inputIndex += 1) {
    const rawEdge = rawEdges[inputIndex]
    const index = edgeIndex(inputIndex)
    if (!validateEdge(rawEdge, index, issues, pass)) {
      continue
    }

    let newKey: string | undefined
    if (edgesByKey && rawEdge.id !== undefined && isValidGraphId(rawEdge.id)) {
      const key = normalizeGraphId(rawEdge.id)
      const existingId = edgesByKey.get(key)?.id

      if (existingId !== undefined) {
        issues.push({
          code: 'DUPLICATE_EDGE_ID',
          message: `Edge id ${describeId(rawEdge.id)} duplicates existing edge id ${describeId(existingId)} after normalization.`,
          itemType: 'edge',
          itemId: rawEdge.id,
          field: 'id'
        })
      } else {
        newKey = key
      }
    }

    let source: unknown
    if (isValidGraphId(rawEdge.source)) {
      source = findNode(rawEdge.source)

      if (!source) {
        issues.push({
          code: 'MISSING_EDGE_SOURCE',
          message: missingEdgeEndMessage('source', rawEdge),
          itemType: 'edge',
          itemId: isValidGraphId(rawEdge.id) ? rawEdge.id : undefined,
          field: 'source'
        })
      }
    }

    let target: unknown
    if (isValidGraphId(rawEdge.target)) {
      target = findNode(rawEdge.target)

      if (!target) {
        issues.push({
          code: 'MISSING_EDGE_TARGET',
          message: missingEdgeEndMessage('target', rawEdge),
          itemType: 'edge',
          itemId: isValidGraphId(rawEdge.id) ? rawEdge.id : undefined,
          field: 'target'
        })
      }
    }

    const record =
      issues.length === 0 ? readEdge(rawEdge, index, source, target) : rawEdge
    if (newKey !== undefined) edgesByKey?.set(newKey, record)
  }
}

// Reconciliation has already checked explicit IDs and validated incoming nodes.
// Retained runtime records are canonical and need no second attribute traversal.
export function validateReconciliationEdges(
  edges: readonly RawEdge[],
  hasNode: (key: string) => boolean,
  edgeIndex: (index: number) => number
): void {
  const issues: GraphIssue[] = []
  collectEdgeIssues(
    edges,
    (id) => hasNode(normalizeGraphId(id)),
    new Map(),
    issues,
    sameRecord,
    edgeIndex
  )
  if (issues.length > 0) throw new GraphError(issues)
}

/** An edge that `skipInvalidEdges` left out. */
export interface SkippedEdge {
  /** Undefined when the edge has no usable id. */
  readonly id: GraphId | undefined
  readonly source: GraphId | undefined
  readonly target: GraphId | undefined
  /** The place of the edge in the `edges` list of the input. */
  readonly index: number
  /** What is wrong with the edge. */
  readonly issues: readonly GraphIssue[]
}

export interface SkipInvalidEdgesResult<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** The input itself when all of its edges are valid. */
  readonly graph: RawGraphInput<NodeData, EdgeData>
  readonly skippedEdges: readonly SkippedEdge[]
}

/**
 * Leaves out the edges that would make a graph invalid, for example those that
 * point to a missing node, and lists them. Of two edges with the same id, the
 * first stays. Nodes are not checked: loading the graph still reports theirs.
 */
export function skipInvalidEdges<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>
): SkipInvalidEdgesResult<NodeData, EdgeData> {
  const skippedEdges: SkippedEdge[] = []
  // Loading reports input that is no graph.
  if (
    !isRecord(graph) ||
    !Array.isArray(graph.nodes) ||
    !Array.isArray(graph.edges)
  )
    return { graph, skippedEdges }

  const nodeKeys = new Set(
    (graph.nodes as readonly (RawNode | undefined)[]).flatMap((node) =>
      isValidGraphId(node?.id) ? normalizeGraphId(node.id) : []
    )
  )
  const edgesByKey = new Map<string, Identified>()
  const edges = graph.edges.filter((edge: RawEdge | undefined, index) => {
    const issues: GraphIssue[] = []
    const [id, source, target] = [edge?.id, edge?.source, edge?.target].map(
      (value) => (isValidGraphId(value) ? value : undefined)
    )
    const key = id === undefined ? '' : normalizeGraphId(id)
    const isFirst = !edgesByKey.has(key)
    collectEdgeIssues(
      [edge],
      (id) => nodeKeys.has(normalizeGraphId(id)),
      edgesByKey,
      issues,
      sameRecord,
      () => index
    )
    if (issues.length === 0) return true
    // A skipped edge does not take its id away from a later one.
    if (isFirst) edgesByKey.delete(key)
    skippedEdges.push({ id, source, target, index, issues })
    return false
  })
  return {
    graph: skippedEdges.length > 0 ? { ...graph, edges } : graph,
    skippedEdges
  }
}
