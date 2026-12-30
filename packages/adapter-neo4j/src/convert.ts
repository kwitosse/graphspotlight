import type { GraphLabel, RawEdge, RawNode } from '@graphspotlight/core'
import type {
  Neo4jGraphOptions,
  Neo4jGraphResult,
  Neo4jIssue,
  Neo4jNodeData,
  Neo4jNodeInfo,
  Neo4jRelationshipData,
  Neo4jResult
} from './types.js'
import {
  isObject,
  isTyped,
  neo4jValue,
  toProperties,
  type Fields
} from './values.js'

const missingOutcomes = {
  placeholder: 'A placeholder stands in for it.',
  skip: 'Its relationships were left out.',
  keep: 'Its relationships were kept, so the graph you load them into needs the node.'
}

type FoundRelationship = Neo4jRelationshipData & {
  id: string
  source: string | undefined
  target: string | undefined
}

/**
 * Turns the result of any Cypher query into nodes and edges. It finds nodes,
 * relationships and paths in every column, also inside lists and maps, and
 * keeps one copy of each. IDs are the `elementId` of the database, so a second
 * result updates the graph instead of adding copies.
 *
 * @throws When the input is not a query result, or when the Query API reported
 * an error instead of data.
 */
export function neo4jToGraph(
  result: Neo4jResult,
  options: Neo4jGraphOptions = {}
): Neo4jGraphResult {
  const {
    missingNodes = 'placeholder',
    addTo,
    nodeLabel = defaultNodeLabel,
    relationshipLabel = ({ type }) => type
  } = options
  const outcome = missingOutcomes[missingNodes]
  if (outcome === undefined)
    throw new TypeError("missingNodes must be 'placeholder', 'skip' or 'keep'.")

  const rows = readRows(result)
  const found = collect(rows)
  const issues: Neo4jIssue[] = []
  if (rows.length > 0 && found.nodes.size + found.relationships.size === 0)
    issues.push({
      code: 'NO_GRAPH_VALUES',
      message:
        'The result has rows but no nodes or relationships. Return whole values, such as RETURN n, r, m, not single properties such as RETURN n.name.'
    })

  const nodes = new Map<string, RawNode<Neo4jNodeData>>(
    addTo?.nodes.map((node) => [String(node.id), node])
  )
  for (const { id, labels, properties } of found.nodes.values()) {
    const { data: known, ...previous } = nodes.get(id) ?? { id }
    const data = { ...known, labels, properties }
    delete data.placeholder
    nodes.set(id, {
      ...withLabel(previous, nodeLabel({ id, labels, properties })),
      data
    })
  }

  const edges = new Map<string, RawEdge<Neo4jRelationshipData>>(
    addTo?.edges?.map((edge) => [String(edge.id), edge])
  )
  const missing = new Map<string, string[]>()
  for (const item of found.relationships.values()) {
    const { id, source, target, type, properties } = item
    if (source === undefined || target === undefined) {
      issues.push({
        code: 'INCOMPLETE_RELATIONSHIP',
        message: `Relationship ${id} was left out because it does not name its start and end node.`,
        relationshipId: id
      })
      continue
    }
    const absent = [...new Set([source, target])].filter((end) => {
      const node = nodes.get(end)
      return !node || missing.has(end)
    })
    for (const end of absent) {
      const waiting = missing.get(end)
      if (waiting) waiting.push(id)
      else missing.set(end, [id])
      if (missingNodes === 'placeholder' && !nodes.has(end))
        nodes.set(end, {
          id: end,
          label: 'Not loaded',
          data: { labels: [], properties: {}, placeholder: true }
        })
    }
    if (absent.length > 0 && missingNodes === 'skip') continue
    const known = edges.get(id)
    edges.set(id, {
      ...withLabel(
        { ...known, id: known?.id ?? id, source, target, directed: true },
        relationshipLabel({ id, source, target, type, properties })
      ),
      data: { ...known?.data, type, properties }
    })
  }
  for (const [nodeId, relationshipIds] of missing)
    issues.push({
      code: 'MISSING_NODE',
      message: `Node ${nodeId} is not in the result. ${outcome} Return both ends of a relationship to get the node.`,
      nodeId,
      relationshipIds
    })

  return {
    graph: { nodes: [...nodes.values()], edges: [...edges.values()] },
    issues
  }
}

function withLabel<T extends { label?: GraphLabel }>(
  item: T,
  label: string | undefined
): T {
  const next = { ...item }
  if (label === undefined) delete next.label
  else next.label = label
  return next
}

function defaultNodeLabel({ labels, properties }: Neo4jNodeInfo): string {
  for (const name of [properties.name, properties.title])
    if (typeof name === 'number' || (typeof name === 'string' && name.trim()))
      return String(name)
  return labels[0] ?? 'Node'
}

/** The part of the input that holds values, one entry per row. */
function readRows(result: unknown): readonly unknown[] {
  if (Array.isArray(result)) return result
  if (isObject(result)) {
    if (typeof result.then === 'function')
      throw new TypeError(
        'Await the query before you pass its result to neo4jToGraph.'
      )
    if (Array.isArray(result.errors) && result.errors.length > 0)
      throw new Error(
        `Neo4j reported an error: ${result.errors
          .map((error: unknown) =>
            isObject(error) && error.message ? error.message : String(error)
          )
          .join(' ')}`
      )
    if (Array.isArray(result.records)) return result.records
    if (isObject(result.data) && Array.isArray(result.data.values))
      return result.data.values
  }
  throw new TypeError(
    'Expected Neo4j records, plain rows, { records } or the JSON body of the Query API.'
  )
}

function collect(rows: readonly unknown[]) {
  const nodes = new Map<string, Neo4jNodeInfo>()
  const relationships = new Map<string, FoundRelationship>()

  const visit = (input: unknown): void => {
    const typed = isTyped(input)
    const value = typed ? input._value : input
    if (!isObject(value) || ArrayBuffer.isView(value)) return
    if (Array.isArray(value)) return value.forEach(visit)

    const id = identify(value.elementId ?? value._element_id ?? value.identity)
    const properties = value.properties ?? value._properties
    if (id !== undefined && isObject(properties)) {
      const labels = value.labels ?? value._labels
      const type = value.type ?? value._type
      if (Array.isArray(labels)) {
        if (!nodes.has(id))
          nodes.set(id, {
            id,
            labels: labels.map(String),
            properties: toProperties(properties)
          })
        return
      }
      if (typeof type === 'string') {
        if (!relationships.has(id))
          relationships.set(id, {
            id,
            type,
            properties: toProperties(properties),
            source: endpoint(
              value,
              'startNodeElementId',
              '_start_node_element_id',
              'start'
            ),
            target: endpoint(
              value,
              'endNodeElementId',
              '_end_node_element_id',
              'end'
            )
          })
        return
      }
    }
    // A record of the driver keeps its values in `_fields`. Its public way in
    // is `get`, so a record from another driver version works as well.
    const { keys, get } = value
    if (Array.isArray(keys) && typeof get === 'function')
      keys.forEach((_key, index) => visit(get.call(value, index)))
    // A path: the segments first, so the nodes keep the order of the path.
    else if (Array.isArray(value.segments) && 'start' in value) {
      visit(value.start)
      value.segments.forEach(visit)
      visit(value.end)
    } else Object.values(value).forEach(visit)
  }
  rows.forEach(visit)
  return { nodes, relationships }
}

function endpoint(value: Fields, ...names: string[]): string | undefined {
  for (const name of names) {
    const id = identify(value[name])
    if (id !== undefined) return id
  }
  return undefined
}

function identify(value: unknown): string | undefined {
  if (typeof value === 'string') return value || undefined
  const id = neo4jValue(value)
  return typeof id === 'number' || typeof id === 'string'
    ? String(id)
    : undefined
}
