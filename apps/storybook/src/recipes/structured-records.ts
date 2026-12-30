import {
  createGraphStore,
  validateRawGraph,
  type GraphId,
  type GraphLabel,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import type { GraphViewGroup, GraphViewGrouping } from '@graphspotlight/engine'
import type {
  ObstaclePortSide,
  ObstaclePortSides
} from '@graphspotlight/layouts'

interface Port {
  readonly id: string
  readonly side: ObstaclePortSide
}

interface NodeRecord {
  readonly id?: GraphId
  readonly label?: GraphLabel
  readonly ports?: readonly Port[]
}

interface Connection {
  readonly id?: GraphId
  readonly directed?: boolean
  readonly sourcePort?: string
  readonly targetPort?: string
}

export interface TreeRecord extends NodeRecord {
  readonly fromParent?: Connection
  readonly children?: readonly TreeRecord[]
  readonly neighbors?: never
}

export interface AdjacencyRecord extends NodeRecord {
  readonly neighbors?: readonly (Connection & { readonly target: GraphId })[]
  readonly children?: never
  readonly fromParent?: never
}

export interface GroupRecord {
  readonly id?: string
  readonly label?: string
  readonly nodeIds?: readonly GraphId[]
  readonly groups?: readonly GroupRecord[]
}

export interface StructuredRecords {
  readonly graph: RawGraph
  readonly grouping: GraphViewGrouping
  readonly portSides: ReadonlyMap<string, ObstaclePortSides>
}

export class StructuredRecordError extends Error {
  constructor(
    readonly code:
      | 'LIMIT'
      | 'INVALID_ID'
      | 'INVALID_VALUE'
      | 'DUPLICATE_ID'
      | 'CYCLE'
      | 'SHARED_ENTRY'
      | 'UNKNOWN_NODE'
      | 'UNKNOWN_PORT'
      | 'DUPLICATE_MEMBERSHIP',
    readonly path: string,
    message: string
  ) {
    super(path + ': ' + message)
    this.name = 'StructuredRecordError'
  }
}

function fail(
  code: StructuredRecordError['code'],
  path: string,
  message: string
): never {
  throw new StructuredRecordError(code, path, message)
}

const prefix = '~record/'
const limits = { nodes: 500, edges: 1000, groups: 100, depth: 16, ports: 16 }
const sides = new Set<ObstaclePortSide>(['top', 'right', 'bottom', 'left'])

function bounded<T>(
  values: readonly T[] = [],
  max: number,
  path: string
): readonly T[] {
  if (!Array.isArray(values)) fail('INVALID_VALUE', path, 'Expected an array.')
  if (values.length > max) fail('LIMIT', path, 'Too many entries.')
  for (let index = 0; index < values.length; index++) {
    if (values[index] === undefined || values[index] === null)
      fail('INVALID_VALUE', path + '[' + (index + 1) + ']', 'Missing entry.')
  }
  return values
}

function key(id: GraphId, path: string) {
  if (
    (typeof id !== 'string' && !Number.isFinite(id)) ||
    String(id).length > 128 ||
    String(id).trim() === ''
  )
    fail(
      'INVALID_ID',
      path,
      'Use a nonempty ID of at most 128 characters or a finite number.'
    )
  return String(id)
}

function recordId(
  id: GraphId | undefined,
  kind: 'node' | 'tree-edge' | 'adj-edge' | 'group',
  position: string,
  path: string
) {
  if (id === undefined) return prefix + kind + '/' + position
  const explicit = key(id, path + '.id')
  if (explicit.startsWith(prefix))
    fail(
      'INVALID_ID',
      path + '.id',
      'The ~record/ prefix is reserved for generated IDs.'
    )
  // Reserve array-shaped projection IDs before the graph reaches the engine.
  if (kind !== 'group' && explicit.startsWith('['))
    fail(
      'INVALID_ID',
      path + '.id',
      'The "[" prefix is reserved for view projections.'
    )
  return explicit
}

function checkRecord(record: unknown, path: string): void {
  if (typeof record !== 'object' || record === null || Array.isArray(record))
    fail('INVALID_VALUE', path, 'Expected a record.')
}

function checkLabel(label: GraphLabel | undefined, path: string) {
  if (label == null || typeof label === 'number') return
  if (typeof label !== 'string' || label.length > 160)
    fail('INVALID_VALUE', path + '.label', 'Use at most 160 characters.')
}

function walkForest<T extends object>(
  roots: readonly T[],
  max: number,
  kind: 'tree' | 'groups',
  children: (entry: T) => readonly T[] | undefined,
  visit: (entry: T, index: string, path: string, parent?: string) => string
) {
  const active = new Set<T>()
  const seen = new Set<T>()
  function walk(
    entries: readonly T[] | undefined,
    ancestry = '',
    depth = 1,
    parent?: string
  ) {
    bounded(entries, max, kind).forEach((entry, index) => {
      const position = ancestry + (index + 1)
      const path = kind + '[' + position + ']'
      if (depth > limits.depth || seen.size >= max)
        fail('LIMIT', path, 'Forest exceeds its size or depth limit.')
      checkRecord(entry, path)
      if (active.has(entry)) fail('CYCLE', path, 'An ancestor is repeated.')
      if (seen.has(entry))
        fail('SHARED_ENTRY', path, 'The same object is used more than once.')
      active.add(entry)
      seen.add(entry)
      const id = visit(entry, position, path, parent)
      walk(children(entry), position + '/', depth + 1, id)
      active.delete(entry)
    })
  }
  walk(roots)
}

function collectRecords() {
  const nodes: RawNode[] = []
  const edges: RawEdge[] = []
  const portsByNode = new Map<string, Map<string, ObstaclePortSide>>()
  const portSides = new Map<string, ObstaclePortSides>()
  const edgeIds = new Set<string>()

  function node(record: NodeRecord, id: string, path: string) {
    if (portsByNode.has(id))
      fail('DUPLICATE_ID', path + '.id', 'Repeated node ID.')
    checkLabel(record.label, path)
    const ports = new Map<string, ObstaclePortSide>()
    for (const [index, port] of bounded(
      record.ports,
      limits.ports,
      path + '.ports'
    ).entries()) {
      const portPath = path + '.ports[' + (index + 1) + ']'
      const id = key(port.id, portPath + '.id')
      if (ports.has(id))
        fail('DUPLICATE_ID', portPath + '.id', 'Repeated port ID on this node.')
      if (!sides.has(port.side))
        fail('INVALID_VALUE', portPath + '.side', 'Unknown port side.')
      ports.set(id, port.side)
    }
    portsByNode.set(id, ports)
    nodes.push({
      id,
      label: record.label,
      ...(ports.size && {
        attributes: { ports: Array.from(ports, ([id, side]) => ({ id, side })) }
      })
    })
  }

  function portSide(endpoint: string, port: string | undefined, path: string) {
    const ports = portsByNode.get(endpoint)
    if (!ports) fail('UNKNOWN_NODE', path, 'Endpoint has no node record.')
    if (port === undefined) return
    const side = ports.get(key(port, path))
    if (side === undefined)
      fail('UNKNOWN_PORT', path, 'Named port is missing on this endpoint.')
    return side
  }

  function edge(
    record: Connection,
    id: string,
    source: string,
    target: string,
    path: string
  ) {
    if (edges.length >= limits.edges) fail('LIMIT', path, 'Too many edges.')
    if (edgeIds.has(id)) fail('DUPLICATE_ID', path + '.id', 'Repeated edge ID.')
    if (record.directed !== undefined && typeof record.directed !== 'boolean')
      fail('INVALID_VALUE', path + '.directed', 'Use true or false.')
    if (!portsByNode.has(target))
      fail('UNKNOWN_NODE', path + '.target', 'Target has no node record.')
    const sourceSide = portSide(source, record.sourcePort, path + '.sourcePort')
    const targetSide = portSide(target, record.targetPort, path + '.targetPort')
    const attributes = {
      ...(record.sourcePort !== undefined && {
        sourcePort: String(record.sourcePort)
      }),
      ...(record.targetPort !== undefined && {
        targetPort: String(record.targetPort)
      })
    }
    edges.push({
      id,
      source,
      target,
      directed: record.directed ?? true,
      ...(sourceSide || targetSide ? { attributes } : {})
    })
    edgeIds.add(id)
    if (sourceSide || targetSide)
      portSides.set(id, {
        ...(sourceSide && { source: sourceSide }),
        ...(targetSide && { target: targetSide })
      })
  }

  function finish(groups: readonly GroupRecord[]): StructuredRecords {
    const graph = { nodes, edges }
    const output: GraphViewGroup[] = []
    const groupIds = new Set<string>()
    const membership = new Set<string>()
    walkForest(
      groups,
      limits.groups,
      'groups',
      (group) => group.groups,
      (group, position, path, parentId) => {
        const id = recordId(group.id, 'group', position, path)
        if (groupIds.has(id))
          fail('DUPLICATE_ID', path + '.id', 'Repeated group ID.')
        checkLabel(group.label, path)
        const nodeIds = bounded(
          group.nodeIds,
          limits.nodes,
          path + '.nodeIds'
        ).map((id, index) => {
          const field = path + '.nodeIds[' + (index + 1) + ']'
          const nodeId = key(id, field)
          if (!portsByNode.has(nodeId))
            fail('UNKNOWN_NODE', field, 'Group member has no node record.')
          if (membership.has(nodeId))
            fail(
              'DUPLICATE_MEMBERSHIP',
              field,
              'Node already has a direct group.'
            )
          membership.add(nodeId)
          return nodeId
        })
        groupIds.add(id)
        output.push({ id, label: group.label, parentId, nodeIds })
        return id
      }
    )
    validateRawGraph(graph)
    return { graph, grouping: { groups: output }, portSides }
  }

  return { node, edge, finish }
}

export function recordsFromTree(
  roots: readonly TreeRecord[],
  groups: readonly GroupRecord[] = []
): StructuredRecords {
  const records = collectRecords()
  walkForest(
    roots,
    limits.nodes,
    'tree',
    (entry) => entry.children,
    (entry, position, path, parent) => {
      if ('neighbors' in entry)
        fail(
          'INVALID_VALUE',
          path + '.neighbors',
          'Use adjacency rows for neighbors.'
        )
      const id = recordId(entry.id, 'node', position, path)
      records.node(entry, id, path)
      if (parent !== undefined) {
        const link = entry.fromParent ?? {}
        const field = path + '.fromParent'
        records.edge(
          link,
          recordId(link.id, 'tree-edge', position, field),
          parent,
          id,
          field
        )
      } else if (entry.fromParent !== undefined) {
        fail(
          'INVALID_VALUE',
          path + '.fromParent',
          'A root has no incoming tree link.'
        )
      }
      return id
    }
  )
  return records.finish(groups)
}

export function recordsFromAdjacency(
  rows: readonly AdjacencyRecord[],
  groups: readonly GroupRecord[] = []
): StructuredRecords {
  const records = collectRecords()
  const ids = bounded(rows, limits.nodes, 'rows').map((row, index) => {
    const position = String(index + 1)
    const path = 'rows[' + position + ']'
    checkRecord(row, path)
    if ('children' in row)
      fail(
        'INVALID_VALUE',
        path + '.children',
        'Use tree records for children.'
      )
    if ('fromParent' in row)
      fail(
        'INVALID_VALUE',
        path + '.fromParent',
        'Use tree records for parent connections.'
      )
    const id = recordId(row.id, 'node', position, path)
    records.node(row, id, path)
    return id
  })
  for (const [index, row] of rows.entries()) {
    const neighbors = 'rows[' + (index + 1) + '].neighbors'
    bounded(row.neighbors, limits.edges, neighbors).forEach((link, offset) => {
      const path = neighbors + '[' + (offset + 1) + ']'
      const position = index + 1 + '/' + (offset + 1)
      records.edge(
        link,
        recordId(link.id, 'adj-edge', position, path),
        ids[index],
        key(link.target, path + '.target'),
        path
      )
    })
  }
  return records.finish(groups)
}

const groups: readonly GroupRecord[] = [
  {
    id: 'platform',
    label: 'Platform',
    nodeIds: ['gateway'],
    groups: [{ label: 'Processing', nodeIds: ['worker'] }]
  }
]
const gateway = {
  id: 'gateway',
  label: 'Gateway',
  ports: [{ id: 'send', side: 'right' }]
} as const
const worker = {
  id: 'worker',
  label: 'Worker',
  ports: [{ id: 'receive', side: 'left' }]
} as const

export function inspectStructuredRecords(
  preset: 'tree' | 'adjacency' | 'missing-port'
) {
  const link = {
    sourcePort: 'send',
    targetPort: preset === 'missing-port' ? 'absent' : 'receive'
  }
  const result =
    preset === 'tree'
      ? recordsFromTree(
          [
            {
              ...gateway,
              children: [
                {
                  ...worker,
                  fromParent: link,
                  children: [{ label: 'Archive' }]
                }
              ]
            }
          ],
          groups
        )
      : recordsFromAdjacency(
          [
            {
              ...gateway,
              neighbors: [
                { ...link, target: 'worker' },
                { target: 'worker', directed: false }
              ]
            },
            { ...worker, neighbors: [{ target: 'gateway' }] },
            { label: 'Archive' }
          ],
          groups
        )
  const snapshot = createGraphStore(result.graph).snapshot()
  return {
    nodes: snapshot.nodes.map(({ id, label, attributes }) => ({
      id,
      label,
      attributes
    })),
    edges: snapshot.edges.map(
      ({ id, source, target, directed, attributes }) => ({
        id,
        source,
        target,
        directed,
        attributes,
        routingSides: result.portSides.get(String(id))
      })
    ),
    groups: result.grouping.groups
  }
}
