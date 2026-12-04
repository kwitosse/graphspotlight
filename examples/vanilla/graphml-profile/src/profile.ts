import {
  parseGraphMl,
  serializeGraphMl,
  type GraphMlDocument,
  type GraphMlIssue,
  type GraphMlKey,
  type GraphMlScalar,
  type GraphMlValues
} from '@graphspotlight/adapter-graphml'

export const profileVersionKey = 'gs_tpl_version'
export const sidecarKey = 'gs_tpl_requires_sidecar'
const nodeLabel = 'gs_tpl_node_label'
const nodeWidth = 'gs_tpl_node_width'
const nodeHeight = 'gs_tpl_node_height'
const nodeFill = 'gs_tpl_node_fill'
const edgeLabel = 'gs_tpl_edge_label'
const edgeStroke = 'gs_tpl_edge_stroke'
const edgeWidth = 'gs_tpl_edge_width'
const legacyLabel = 'gs_tpl_title'
const legacyWidth = 'gs_tpl_width_px'
const legacyHeight = 'gs_tpl_height_px'
const legacyNames = new Map([
  [legacyLabel, nodeLabel],
  [legacyWidth, nodeWidth],
  [legacyHeight, nodeHeight]
])
const colors = new Set([nodeFill, edgeStroke])
const sizes = new Set([
  nodeWidth,
  nodeHeight,
  edgeWidth,
  legacyWidth,
  legacyHeight
])
const sharedFields: readonly GraphMlKey[] = [
  { id: profileVersionKey, domain: 'graph', type: 'int' },
  { id: nodeFill, domain: 'node', type: 'string' },
  { id: edgeLabel, domain: 'edge', type: 'string' },
  { id: edgeStroke, domain: 'edge', type: 'string' },
  { id: edgeWidth, domain: 'edge', type: 'double' }
]
const fields: Record<1 | 2, readonly GraphMlKey[]> = {
  1: [
    ...sharedFields,
    { id: legacyLabel, domain: 'node', type: 'string' },
    { id: legacyWidth, domain: 'node', type: 'int' },
    { id: legacyHeight, domain: 'node', type: 'int' }
  ],
  2: [
    ...sharedFields,
    { id: sidecarKey, domain: 'graph', type: 'boolean' },
    { id: nodeLabel, domain: 'node', type: 'string' },
    { id: nodeWidth, domain: 'node', type: 'double' },
    { id: nodeHeight, domain: 'node', type: 'double' }
  ]
}
const reservedKeys = new Set([...fields[1], ...fields[2]].map(({ id }) => id))

export class TemplateError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'TemplateError'
  }
}

function graphMlError(issues: readonly GraphMlIssue[]): never {
  const issue = issues.find(({ severity }) => severity === 'error')
  throw new TemplateError(
    issue?.code ?? 'GRAPHML_ERROR',
    issue?.message ?? 'GraphML could not be exchanged.'
  )
}

function validateValue(id: string, value: GraphMlScalar) {
  if (
    sizes.has(id) &&
    (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
  )
    throw new TemplateError(
      'PROFILE_VALUE',
      `${id} must be a positive finite number.`
    )
  if (
    colors.has(id) &&
    (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
  )
    throw new TemplateError(
      'PROFILE_VALUE',
      `${id} must be a six-digit hex color.`
    )
}

function validateProfile(document: GraphMlDocument, version: 1 | 2) {
  const supported = new Map(fields[version].map((key) => [key.id, key]))
  const keys = new Map(document.keys.map((key) => [key.id, key]))
  for (const actual of document.keys) {
    if (!reservedKeys.has(actual.id)) continue
    const expected = supported.get(actual.id)
    if (
      !expected ||
      actual.domain !== expected.domain ||
      actual.type !== expected.type
    )
      throw new TemplateError(
        'PROFILE_KEY',
        `Reserved key ${actual.id} has an incompatible declaration for template profile ${version}.`
      )
    if (actual.defaultValue !== undefined)
      validateValue(actual.id, actual.defaultValue)
  }
  for (const id of version === 1
    ? [profileVersionKey]
    : [profileVersionKey, sidecarKey]) {
    if (
      !keys.has(id) ||
      keys.get(id)?.defaultValue !== undefined ||
      !Object.hasOwn(document.graphData, id)
    )
      throw new TemplateError(
        'PROFILE_MARKER',
        `${id} must be explicit graph data without a default.`
      )
  }
  const width = version === 1 ? legacyWidth : nodeWidth
  const height = version === 1 ? legacyHeight : nodeHeight
  for (const item of [
    ...document.graph.nodes,
    ...(document.graph.edges ?? [])
  ]) {
    const values = item.data ?? {}
    if (Object.hasOwn(values, width) !== Object.hasOwn(values, height))
      throw new TemplateError(
        'PROFILE_SIZE',
        `Both node dimensions are required on ${item.id}.`
      )
    for (const [id, value] of Object.entries(values)) validateValue(id, value)
  }
}

function migrate(document: GraphMlDocument): GraphMlDocument {
  const rename = (values: GraphMlValues = {}): GraphMlValues =>
    Object.fromEntries(
      Object.entries(values).map(([id, value]) => [
        legacyNames.get(id) ?? id,
        value
      ])
    )
  return {
    ...document,
    graphData: {
      ...document.graphData,
      [profileVersionKey]: 2,
      [sidecarKey]: false
    },
    keys: [
      ...document.keys.map((key): GraphMlKey => {
        const id = legacyNames.get(key.id)
        return id
          ? { ...key, id, type: key.id === legacyLabel ? 'string' : 'double' }
          : key
      }),
      { id: sidecarKey, domain: 'graph', type: 'boolean' }
    ],
    graph: {
      ...document.graph,
      nodes: document.graph.nodes.map((node) => ({
        ...node,
        data: rename(node.data)
      }))
    }
  }
}

/** Example-level profile over the public flat adapter. */
export function parseTemplateDocument(xml: string): {
  readonly document: GraphMlDocument
  readonly migratedFrom: 1 | null
} {
  const result = parseGraphMl(xml)
  if (!result.ok) graphMlError(result.issues)
  const version = result.document.graphData[profileVersionKey]
  if (version !== 1 && version !== 2)
    throw new TemplateError(
      'PROFILE_VERSION',
      'Expected explicit template profile version 1 or 2.'
    )
  validateProfile(result.document, version)
  const document = version === 1 ? migrate(result.document) : result.document
  if (version === 1) validateProfile(document, 2)
  return { document, migratedFrom: version === 1 ? 1 : null }
}

export function serializeTemplateDocument(document: GraphMlDocument): string {
  const result = serializeGraphMl(document)
  if (!result.ok) graphMlError(result.issues)
  const edges = document.graph.edges ?? []
  if (
    result.report.normalizedNumericIds !== 0 ||
    edges.some(
      (edge) =>
        typeof edge.source !== 'string' || typeof edge.target !== 'string'
    )
  )
    throw new TemplateError(
      'PROFILE_ID',
      'Template IDs must already be strings.'
    )
  if (edges.some((edge) => typeof edge.directed !== 'boolean'))
    throw new TemplateError(
      'PROFILE_DIRECTION',
      'Every template edge must have an effective direction.'
    )
  const check = parseTemplateDocument(result.xml)
  if (check.migratedFrom !== null)
    throw new TemplateError(
      'PROFILE_VERSION',
      'Export expects the current template profile.'
    )
  return result.xml
}
