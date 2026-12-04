import type { GraphMlDocument } from '@graphspotlight/adapter-graphml'
import {
  parseTemplateDocument,
  serializeTemplateDocument,
  sidecarKey,
  TemplateError
} from './profile.js'

type Group = readonly [
  id: string,
  parentId: string | null,
  nodeIds: readonly string[]
]
type Port = readonly [nodeId: string, portId: string]
type Endpoints = readonly [
  edgeId: string,
  sourcePortId: string | null,
  targetPortId: string | null
]
export type TemplateStructure = readonly [
  groups: readonly Group[],
  ports: readonly Port[],
  endpoints: readonly Endpoints[]
]

const limits = {
  bytes: 256 * 1024,
  groups: 256,
  depth: 16,
  ports: 4096,
  endpoints: 4096
}
const utf8 = new TextEncoder()

function invalid(message: string): never {
  throw new TemplateError('SIDECAR_STRUCTURE', message)
}

function tuple(input: unknown, length: number, label: string): unknown[] {
  if (!Array.isArray(input) || input.length !== length)
    invalid(`${label} must be an array of length ${length}.`)
  return input
}

function list(input: unknown, max: number, label: string): unknown[] {
  if (!Array.isArray(input)) invalid(`${label} must be an array.`)
  if (input.length > max)
    throw new TemplateError('SIDECAR_LIMIT', `Too many entries in ${label}.`)
  return input
}

function localId(input: unknown, label: string): string {
  if (typeof input !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(input))
    invalid(
      `${label} must be a portable nonempty ID of at most 128 characters.`
    )
  return input
}

function nodeRef(input: unknown, nodes: ReadonlySet<string>): string {
  if (typeof input !== 'string' || !nodes.has(input))
    invalid('Unknown node reference.')
  return input
}

function validateStructure(
  document: GraphMlDocument,
  input: unknown
): TemplateStructure {
  const [groupRows, portRows, endpointRows] = tuple(input, 3, 'Structure')
  const nodes = new Set(document.graph.nodes.map(({ id }) => String(id)))
  const edges = new Map(
    (document.graph.edges ?? []).map((edge) => [String(edge.id), edge])
  )
  const parents = new Map<string, string | null>()
  const memberships = new Set<string>()
  const groups: Group[] = list(groupRows, limits.groups, 'groups').map(
    (row) => {
      const [group, parent, members] = tuple(row, 3, 'Group')
      const id = localId(group, 'Group ID')
      if (parents.has(id)) invalid(`Duplicate group ${id}.`)
      const parentId = parent === null ? null : localId(parent, 'Parent ID')
      parents.set(id, parentId)
      const nodeIds = list(members, nodes.size, 'members').map((member) => {
        const node = nodeRef(member, nodes)
        if (memberships.has(node))
          invalid(`Node ${node} has more than one direct membership.`)
        memberships.add(node)
        return node
      })
      return [id, parentId, nodeIds]
    }
  )
  for (const [id, parent] of parents) {
    const visited = new Set([id])
    let current = parent
    while (current !== null) {
      if (visited.has(current)) invalid(`Group cycle at ${current}.`)
      if (visited.size >= limits.depth)
        throw new TemplateError(
          'SIDECAR_LIMIT',
          'Group nesting exceeds 16 levels.'
        )
      visited.add(current)
      const next = parents.get(current)
      if (next === undefined) invalid(`Unknown parent group ${current}.`)
      current = next
    }
  }

  const portsByNode = new Map<string, Set<string>>()
  const ports: Port[] = list(portRows, limits.ports, 'ports').map((row) => {
    const [owner, port] = tuple(row, 2, 'Port')
    const node = nodeRef(owner, nodes)
    const id = localId(port, 'Port ID')
    let nodePorts = portsByNode.get(node)
    if (!nodePorts) portsByNode.set(node, (nodePorts = new Set()))
    if (nodePorts.has(id)) invalid(`Duplicate port ${id} on ${node}.`)
    nodePorts.add(id)
    return [node, id]
  })
  const endpoint = (value: unknown, owner: string) => {
    if (value === null) return null
    const id = localId(value, 'Endpoint port ID')
    if (!portsByNode.get(owner)?.has(id))
      invalid(`Unknown port ${id} on endpoint ${owner}.`)
    return id
  }
  const seen = new Set<string>()
  const endpoints: Endpoints[] = list(
    endpointRows,
    limits.endpoints,
    'endpoints'
  ).map((row) => {
    const [id, source, target] = tuple(row, 3, 'Endpoints')
    if (typeof id !== 'string') invalid('Invalid edge reference.')
    const edge = edges.get(id)
    if (!edge) invalid(`Unknown edge ${id}.`)
    if (seen.has(id)) invalid(`Duplicate endpoint assignment for ${id}.`)
    if (!(edge.directed ?? document.edgeDefault === 'directed'))
      invalid(`Port endpoints require a directed edge: ${id}.`)
    if (source === null && target === null)
      invalid(`No port specified for ${id}.`)
    seen.add(id)
    return [
      id,
      endpoint(source, String(edge.source)),
      endpoint(target, String(edge.target))
    ]
  })
  return [groups, ports, endpoints]
}

async function digest(xml: string) {
  const bytes = await crypto.subtle.digest('SHA-256', utf8.encode(xml))
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

function checkBytes(text: string) {
  if (text.length > limits.bytes || utf8.encode(text).length > limits.bytes)
    throw new TemplateError(
      'SIDECAR_LIMIT',
      'Sidecar exceeds 256 KiB of UTF-8.'
    )
}

export interface TemplateBundle {
  readonly document: GraphMlDocument
  readonly structure?: TemplateStructure
}

export async function openTemplate(
  xml: string,
  sidecar?: string
): Promise<TemplateBundle & { readonly migratedFrom: 1 | null }> {
  const result = parseTemplateDocument(xml)
  const required = result.document.graphData[sidecarKey] === true
  if (!required && sidecar === undefined) return result
  if (!required || sidecar === undefined)
    throw new TemplateError(
      'SIDECAR_REQUIRED',
      'Supply a sidecar exactly when this profile requires one.'
    )

  checkBytes(sidecar)
  let data: unknown
  try {
    data = JSON.parse(sidecar)
  } catch {
    throw new TemplateError('SIDECAR_JSON', 'The sidecar is not valid JSON.')
  }
  const [version, hash, ...rows] = tuple(data, 5, 'Sidecar')
  if (version !== 1)
    throw new TemplateError('SIDECAR_VERSION', 'Expected sidecar version 1.')
  if (
    typeof hash !== 'string' ||
    !/^[0-9a-f]{64}$/.test(hash) ||
    hash !== (await digest(serializeTemplateDocument(result.document)))
  )
    throw new TemplateError(
      'SIDECAR_GRAPH',
      'Sidecar digest does not match this GraphML document.'
    )
  return { ...result, structure: validateStructure(result.document, rows) }
}

export async function writeTemplate(bundle: TemplateBundle) {
  const xml = serializeTemplateDocument(bundle.document)
  const required = bundle.document.graphData[sidecarKey] === true
  if (!required && bundle.structure === undefined) return { xml }
  if (!required || bundle.structure === undefined)
    throw new TemplateError(
      'SIDECAR_REQUIRED',
      'Supply structure exactly when this profile requires a sidecar.'
    )
  const structure = validateStructure(bundle.document, bundle.structure)
  const sidecar = JSON.stringify([1, await digest(xml), ...structure]) + '\n'
  checkBytes(sidecar)
  return { xml, sidecar }
}
