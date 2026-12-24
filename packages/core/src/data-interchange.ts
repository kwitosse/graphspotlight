import { GraphError } from './errors.js'
import { inspectPlainArray, inspectPlainObject } from './plain-values.js'
import type {
  GraphAttributes,
  GraphSnapshot,
  RawEdge,
  RawGraph,
  RawGraphInput,
  RawNode
} from './types.js'
import { validateRawGraph } from './validate.js'

export interface SerializeRawGraphOptions {
  /** JSON indentation: integer 0–10 or at most 10 JSON whitespace characters. */
  readonly space?: number | string
}

/** Parse JSON text and validate it as Graphora's canonical RawGraph shape. */
export function parseRawGraphJson<NodeData = unknown, EdgeData = unknown>(
  json: string
): RawGraph<NodeData, EdgeData> {
  if (typeof json !== 'string') {
    throw invalidJsonError('Graph JSON input must be a string.')
  }

  let candidate: unknown

  try {
    candidate = JSON.parse(json) as unknown
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : ''
    throw invalidJsonError(`Graph JSON could not be parsed.${detail}`)
  }

  validateRawGraph<NodeData, EdgeData>(candidate)
  return candidate
}

/** Serialize a validated RawGraph, rejecting opaque values JSON would lose. */
export function serializeRawGraph<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>,
  options: SerializeRawGraphOptions = {}
): string {
  validateRawGraph<NodeData, EdgeData>(graph)
  const serializable = copyRawGraphStructure(graph)
  assertJsonCompatible(serializable, '$', new Set<object>())
  return JSON.stringify(
    serializable,
    undefined,
    validatedJsonSpace(options.space)
  )
}

/** Convert a runtime snapshot to new RawGraph containers for persistence. */
export function snapshotToRawGraph<NodeData = unknown, EdgeData = unknown>(
  snapshot: GraphSnapshot<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const graph: RawGraph<NodeData, EdgeData> = {
    nodes: snapshot.nodes.map((node) => {
      const rawNode: RawNode<NodeData> = { id: node.id }
      if (node.data !== undefined) rawNode.data = node.data
      if (node.label !== undefined) rawNode.label = node.label
      if (node.position !== null) {
        rawNode.position = { x: node.position.x, y: node.position.y }
      }
      rawNode.attributes = { ...node.attributes }
      return rawNode
    }),
    edges: snapshot.edges.map((edge) => {
      const rawEdge: RawEdge<EdgeData> = {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        directed: edge.directed,
        attributes: { ...edge.attributes }
      }
      if (edge.data !== undefined) rawEdge.data = edge.data
      if (edge.label !== undefined) rawEdge.label = edge.label
      return rawEdge
    })
  }

  validateRawGraph(graph)
  return graph
}

function invalidJsonError(message: string): GraphError {
  return new GraphError([
    {
      code: 'INVALID_GRAPH',
      message,
      itemType: 'graph',
      field: 'json'
    }
  ])
}

function copyRawGraphStructure<NodeData, EdgeData>(
  graph: RawGraphInput<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const copy: RawGraph<NodeData, EdgeData> = {
    nodes: graph.nodes.map((node) => {
      const rawNode: RawNode<NodeData> = { id: node.id }
      if (node.data !== undefined) rawNode.data = node.data
      if (node.label !== undefined) rawNode.label = node.label
      if (node.position !== undefined) {
        rawNode.position = { x: node.position.x, y: node.position.y }
      }
      if (node.attributes !== undefined) {
        rawNode.attributes = copyAttributes(node.attributes)
      }
      return rawNode
    })
  }

  if (graph.edges !== undefined) {
    copy.edges = graph.edges.map((edge) => {
      const rawEdge: RawEdge<EdgeData> = {
        source: edge.source,
        target: edge.target
      }
      if (edge.id !== undefined) rawEdge.id = edge.id
      if (edge.data !== undefined) rawEdge.data = edge.data
      if (edge.label !== undefined) rawEdge.label = edge.label
      if (edge.directed !== undefined) rawEdge.directed = edge.directed
      if (edge.attributes !== undefined) {
        rawEdge.attributes = copyAttributes(edge.attributes)
      }
      return rawEdge
    })
  }

  return copy
}

function copyAttributes(attributes: GraphAttributes): GraphAttributes {
  return { ...attributes }
}

function assertJsonCompatible(
  value: unknown,
  path: string,
  ancestors: Set<object>
): void {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw unsupportedJsonValue(path, 'a non-finite number')
    }
    return
  }

  if (typeof value !== 'object') {
    throw unsupportedJsonValue(path, typeof value)
  }

  if (ancestors.has(value)) {
    throw unsupportedJsonValue(path, 'a circular reference')
  }

  ancestors.add(value)
  try {
    if (Array.isArray(value)) {
      const inspection = inspectPlainArray(value)
      if (!inspection.ok) throw unsupportedJsonValue(path, inspection.reason)
      for (const [index, item] of inspection.values.entries()) {
        assertJsonCompatible(item, `${path}[${index}]`, ancestors)
      }
      return
    }

    const inspection = inspectPlainObject(value)
    if (!inspection.ok) throw unsupportedJsonValue(path, inspection.reason)
    for (const entry of inspection.values) {
      assertJsonCompatible(
        entry.value,
        jsonPropertyPath(path, entry.key),
        ancestors
      )
    }
  } finally {
    ancestors.delete(value)
  }
}

function jsonPropertyPath(path: string, key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
    ? `${path}.${key}`
    : `${path}[${JSON.stringify(key)}]`
}

function unsupportedJsonValue(path: string, kind: string): TypeError {
  return new TypeError(
    `Cannot serialize graph JSON: ${path} contains ${kind}. Convert opaque data to JSON-compatible values first.`
  )
}

function validatedJsonSpace(
  space: number | string | undefined
): number | string | undefined {
  if (space === undefined) return undefined
  if (
    typeof space === 'number' &&
    Number.isInteger(space) &&
    space >= 0 &&
    space <= 10
  ) {
    return space
  }
  if (
    typeof space === 'string' &&
    space.length <= 10 &&
    [...space].every(
      (character) =>
        character === ' ' ||
        character === '\t' ||
        character === '\n' ||
        character === '\r'
    )
  ) {
    return space
  }
  throw new TypeError(
    'serializeRawGraph options.space must be an integer from 0 to 10 or at most 10 JSON whitespace characters.'
  )
}
