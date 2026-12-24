import { GraphError, type GraphIssue } from './errors.js'
import {
  createGeneratedEdgeId,
  isValidGraphId,
  normalizeGraphId
} from './ids.js'
import { everyPlainObjectValue, inspectPlainArray } from './plain-values.js'
import type {
  GraphAttributeValue,
  GraphId,
  Point,
  RawEdge,
  RawGraph,
  RawNode
} from './types.js'

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function describeId(id: GraphId): string {
  return JSON.stringify(id)
}

/** Tells which edge names a missing node. An edge without an id has only its ends. */
export function missingEdgeEndMessage(
  end: 'source' | 'target',
  edge: Pick<RawEdge, 'id' | 'source' | 'target'>
): string {
  const { id, source, target } = edge
  const name = id === undefined ? 'the edge' : `edge ${JSON.stringify(id)}`
  return `Edge ${end} ${JSON.stringify(edge[end])} does not reference an existing node. Check ${name} from ${JSON.stringify(source)} to ${JSON.stringify(target)}.`
}

function isGraphAttributeValue(
  value: unknown,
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

  if (typeof value !== 'object' || ancestors.has(value)) return false
  ancestors.add(value)

  try {
    if (Array.isArray(value)) {
      const inspection = inspectPlainArray(value)
      return (
        inspection.ok &&
        inspection.values.every((item) =>
          isGraphAttributeValue(item, ancestors)
        )
      )
    }

    return everyPlainObjectValue(value, (item) =>
      isGraphAttributeValue(item, ancestors)
    )
  } finally {
    ancestors.delete(value)
  }
}

function validateOptionalLabel(
  label: unknown,
  issues: GraphIssue[],
  itemType: 'node' | 'edge',
  itemId: GraphId | undefined,
  index: number
): void {
  if (label === undefined || typeof label === 'string') return
  issues.push({
    code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
    message: `${itemType === 'node' ? 'Node' : 'Edge'} at index ${index} must have a string label when label is provided.`,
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
  ancestors: Set<object>
): void {
  if (attributes === undefined) return
  if (isRecord(attributes) && isGraphAttributeValue(attributes, ancestors)) {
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
  itemId: GraphId | undefined
): position is Point | undefined {
  if (position === undefined) {
    return true
  }

  if (!isRecord(position)) {
    issues.push({
      code: 'INVALID_POSITION',
      message: 'Node position must be an object with finite x and y values.',
      itemType: 'node',
      itemId,
      field: 'position'
    })
    return false
  }

  if (
    typeof position.x !== 'number' ||
    !Number.isFinite(position.x) ||
    typeof position.y !== 'number' ||
    !Number.isFinite(position.y)
  ) {
    issues.push({
      code: 'INVALID_POSITION',
      message: 'Node position x and y must be finite numbers.',
      itemType: 'node',
      itemId,
      field: 'position'
    })
    return false
  }

  return true
}

function validateNode(
  rawNode: unknown,
  index: number,
  issues: GraphIssue[],
  ancestors: Set<object>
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
      message: `Node at index ${index} must have a string or finite number id.`,
      itemType: 'node',
      field: 'id'
    })
  }

  validatePosition(rawNode.position, issues, itemId)
  validateOptionalLabel(rawNode.label, issues, 'node', itemId, index)
  validateOptionalAttributes(
    rawNode.attributes,
    issues,
    'node',
    itemId,
    index,
    ancestors
  )

  return true
}

function validateEdge(
  rawEdge: unknown,
  index: number,
  issues: GraphIssue[],
  ancestors: Set<object>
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
      message: `Edge at index ${index} must have a string or finite number source id.`,
      itemType: 'edge',
      itemId,
      field: 'source'
    })
  }

  if (!isValidGraphId(rawEdge.target)) {
    issues.push({
      code: 'INVALID_EDGE',
      message: `Edge at index ${index} must have a string or finite number target id.`,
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
    ancestors
  )

  return true
}

export function validateRawGraph<NodeData = unknown, EdgeData = unknown>(
  graph: unknown
): asserts graph is RawGraph<NodeData, EdgeData> {
  const issues: GraphIssue[] = []

  if (!isRecord(graph)) {
    throw new GraphError([
      {
        code: 'INVALID_GRAPH',
        message: 'Graph input must be an object.',
        itemType: 'graph'
      }
    ])
  }

  if (!Array.isArray(graph.nodes)) {
    issues.push({
      code: 'INVALID_GRAPH',
      message: 'Graph input must include a nodes array.',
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
  const nodeKeys = new Map<string, GraphId>()
  const ancestors = new Set<object>()
  const explicitEdgeKeys = new Map<string, GraphId>()

  for (const [index, rawNode] of rawNodes.entries()) {
    if (
      !validateNode(rawNode, index, issues, ancestors) ||
      !isValidGraphId(rawNode.id)
    ) {
      continue
    }

    const key = normalizeGraphId(rawNode.id)
    const existingId = nodeKeys.get(key)

    if (existingId !== undefined) {
      issues.push({
        code: 'DUPLICATE_NODE_ID',
        message: `Node id ${describeId(rawNode.id)} duplicates existing node id ${describeId(existingId)} after normalization.`,
        itemType: 'node',
        itemId: rawNode.id,
        field: 'id'
      })
      continue
    }

    nodeKeys.set(key, rawNode.id)
  }

  collectEdgeIssues(
    rawEdges,
    (key) => nodeKeys.has(key),
    explicitEdgeKeys,
    issues
  )

  for (const [index, rawEdge] of rawEdges.entries()) {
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

    if (explicitEdgeKeys.has(generatedKey)) {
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
}

function collectEdgeIssues(
  rawEdges: readonly unknown[],
  hasNode: (key: string) => boolean,
  explicitEdgeKeys: Map<string, GraphId>,
  issues: GraphIssue[],
  edgeIndex: (index: number) => number = (index) => index
): void {
  const ancestors = new Set<object>()
  for (const [inputIndex, rawEdge] of rawEdges.entries()) {
    const index = edgeIndex(inputIndex)
    if (!validateEdge(rawEdge, index, issues, ancestors)) {
      continue
    }

    if (rawEdge.id !== undefined && isValidGraphId(rawEdge.id)) {
      const key = normalizeGraphId(rawEdge.id)
      const existingId = explicitEdgeKeys.get(key)

      if (existingId !== undefined) {
        issues.push({
          code: 'DUPLICATE_EDGE_ID',
          message: `Edge id ${describeId(rawEdge.id)} duplicates existing edge id ${describeId(existingId)} after normalization.`,
          itemType: 'edge',
          itemId: rawEdge.id,
          field: 'id'
        })
      } else {
        explicitEdgeKeys.set(key, rawEdge.id)
      }
    }

    if (isValidGraphId(rawEdge.source)) {
      const sourceKey = normalizeGraphId(rawEdge.source)

      if (!hasNode(sourceKey)) {
        issues.push({
          code: 'MISSING_EDGE_SOURCE',
          message: missingEdgeEndMessage('source', rawEdge),
          itemType: 'edge',
          itemId: isValidGraphId(rawEdge.id) ? rawEdge.id : undefined,
          field: 'source'
        })
      }
    }

    if (isValidGraphId(rawEdge.target)) {
      const targetKey = normalizeGraphId(rawEdge.target)

      if (!hasNode(targetKey)) {
        issues.push({
          code: 'MISSING_EDGE_TARGET',
          message: missingEdgeEndMessage('target', rawEdge),
          itemType: 'edge',
          itemId: isValidGraphId(rawEdge.id) ? rawEdge.id : undefined,
          field: 'target'
        })
      }
    }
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
  collectEdgeIssues(edges, hasNode, new Map(), issues, edgeIndex)
  if (issues.length > 0) throw new GraphError(issues)
}
