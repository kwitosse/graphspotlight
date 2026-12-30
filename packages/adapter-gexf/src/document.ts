import {
  validateRawGraph,
  type RawNode,
  type RawEdge
} from '@graphspotlight/core'
import type {
  GexfDocument,
  GexfScalar,
  GexfValues,
  GexfAttribute,
  GexfType,
  GexfEdgeMetadata,
  GexfReport
} from './types.js'
import {
  fail,
  bytes,
  identifier,
  scalar,
  within,
  type Notices,
  type Options
} from './shared.js'
import { copyVisuals } from './viz.js'
const types = new Set([
  'string',
  'boolean',
  'integer',
  'long',
  'float',
  'double'
])
export function fields(
  value: unknown,
  allowed?: readonly string[],
  max = allowed?.length ?? 250000
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(value))
  )
    fail('GEXF_STRUCTURE', 'Expected a plain own-data record.')
  const out = Object.create(null) as Record<string, unknown>
  let count = 0
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!
    if (typeof key !== 'string' || (allowed && !allowed.includes(key)))
      fail(
        'GEXF_UNSUPPORTED',
        `Unknown exchange field ${JSON.stringify(String(key).slice(0, 100))}.${allowed ? ` Allowed: ${allowed.join(', ')}.` : ''}`
      )
    if (++count > max) fail('GEXF_LIMIT', 'Record field budget exceeded.')
    if (!Object.hasOwn(descriptor, 'value'))
      fail('GEXF_STRUCTURE', 'Exchange records require own data properties.')
    out[key] = descriptor.value
  }
  return out
}
export function array(value: unknown, max: number): readonly unknown[] {
  if (!Array.isArray(value)) fail('GEXF_STRUCTURE', 'Expected an array.')
  if (value.length > max) fail('GEXF_LIMIT', 'Array item budget exceeded.')
  for (let i = 0; i < value.length; i++)
    if (
      !Object.hasOwn(
        Object.getOwnPropertyDescriptor(value, String(i)) ?? {},
        'value'
      )
    )
      fail('GEXF_STRUCTURE', 'Arrays require dense own data entries.')
  return value
}
export function token(value: string): string {
  return value.replace(/[\x20\t\r\n]+/g, ' ').replace(/^ | $/g, '')
}
export function calendar(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
    return false
  const date = new Date(value + 'T00:00:00Z')
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}
/** Validate and defensively copy one admitted semantic document. No XML parsing. */
export function normalizeDocument(
  input: unknown,
  opt: Options,
  imported?: {
    readonly report: Pick<GexfReport, 'normalizedTokens' | 'generatedEdgeIds'>
    readonly notices: Notices
  }
) {
  const importedReport = imported?.report
  const doc = fields(input, [
      'graph',
      'attributes',
      'edgeDefault',
      'edgeMetadata',
      'meta'
    ]),
    graph = fields(doc.graph, ['nodes', 'edges']),
    rawNodes = array(graph.nodes, opt.maxNodes),
    rawEdges = array(graph.edges ?? [], opt.maxEdges),
    definitions = array(doc.attributes, opt.maxKeys),
    metadata = fields(doc.edgeMetadata, undefined, opt.maxEdges),
    schema = {
      node: new Map<string, GexfAttribute>(),
      edge: new Map<string, GexfAttribute>()
    }
  if (doc.edgeDefault !== 'directed' && doc.edgeDefault !== 'undirected')
    fail('GEXF_STRUCTURE', 'Invalid default edge direction.')
  if (
    4 + rawNodes.length + rawEdges.length + definitions.length >
      opt.maxElements ||
    opt.maxDepth < 2 ||
    ((rawNodes.length || rawEdges.length || definitions.length) &&
      opt.maxDepth < 4)
  )
    fail(
      'GEXF_LIMIT',
      'Minimum document structure exceeds element/depth budget.'
    )
  let textCharacters = 0,
    dataEntries = 0,
    normalizedNumericIds = 0,
    normalizedTokens = importedReport?.normalizedTokens ?? 0
  const reserve = (value: string, max = opt.maxValueCharacters) => {
    if (
      value.length > max ||
      (textCharacters += value.length) > opt.maxTextCharacters
    )
      fail('GEXF_LIMIT', 'Character budget exceeded.')
    bytes(value)
    return value
  }
  const attrText = (value: unknown) => {
    if (typeof value !== 'string')
      fail('GEXF_VALUE', 'Expected string attribute.')
    return reserve(value, opt.maxIdCharacters)
  }
  const normalizeToken = (value: unknown) => {
    const text = attrText(value),
      normalized = token(text)
    if (text !== normalized) normalizedTokens++
    return normalized
  }
  const id = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      normalizedNumericIds++
      value = String(value)
    }
    return identifier(attrText(value), opt)
  }
  const attributes: GexfAttribute[] = []
  for (let i = 0; i < definitions.length; i++) {
    const raw = fields(definitions[i], [
      'id',
      'domain',
      'title',
      'type',
      'defaultValue'
    ])
    if (raw.domain !== 'node' && raw.domain !== 'edge')
      fail('GEXF_STRUCTURE', 'Schema domain must be node or edge.')
    if (typeof raw.type !== 'string' || !types.has(raw.type))
      fail('GEXF_UNSUPPORTED', 'Unsupported attribute type.')
    const key = identifier(attrText(raw.id), opt),
      domain = raw.domain,
      type = raw.type as GexfType
    if (schema[domain].has(key))
      fail('GEXF_ID', 'Duplicate schema ID in domain.', { keyId: key })
    const definition = Object.freeze({
      id: key,
      domain,
      title: attrText(raw.title),
      type,
      ...(raw.defaultValue === undefined
        ? {}
        : {
            defaultValue: within({ keyId: key }, () =>
              scalar(reserveScalar(raw.defaultValue), type, opt)
            )
          })
    })
    attributes.push(definition)
    schema[domain].set(key, definition)
  }
  function reserveScalar(value: unknown): unknown {
    if (typeof value === 'string') reserve(value)
    else if (typeof value === 'number') reserve(String(value))
    else if (typeof value === 'boolean') reserve(value ? 'true' : 'false')
    else fail('GEXF_VALUE', 'Only declared scalar values are supported.')
    return value
  }
  const copyValues = (input: unknown, domain: 'node' | 'edge'): GexfValues => {
    const values = fields(
        input ?? {},
        undefined,
        opt.maxDataEntries - dataEntries
      ),
      out = Object.create(null) as Record<string, GexfScalar>
    for (const key of Object.keys(values)) {
      if (++dataEntries > opt.maxDataEntries)
        fail('GEXF_LIMIT', 'Data-entry budget exceeded.')
      reserve(key, opt.maxIdCharacters)
      const definition = schema[domain].get(key)
      if (!definition)
        fail('GEXF_REFERENCE', 'Unknown/wrong-domain schema ID.', {
          keyId: key
        })
      out[key] = within({ keyId: key }, () =>
        scalar(reserveScalar(values[key]), definition.type, opt)
      )
    }
    for (const definition of schema[domain].values())
      if (
        !Object.hasOwn(out, definition.id) &&
        definition.defaultValue !== undefined
      ) {
        if (++dataEntries > opt.maxDataEntries)
          fail('GEXF_LIMIT', 'Default expansion exceeds data-entry budget.')
        reserveScalar(definition.defaultValue)
        out[definition.id] = definition.defaultValue
      }
    return Object.freeze(out)
  }
  const nodes: RawNode<GexfValues>[] = [],
    edges: RawEdge<GexfValues>[] = [],
    nodeIds = new Set<string>(),
    edgeIds = new Set<string>(),
    edgeMetadata = Object.create(null) as Record<string, GexfEdgeMetadata>
  for (let i = 0; i < rawNodes.length; i++) {
    const node = fields(rawNodes[i], [
        'id',
        'label',
        'data',
        'position',
        'attributes'
      ]),
      key = id(node.id)
    if (nodeIds.has(key)) fail('GEXF_ID', 'Duplicate node ID.', { itemId: key })
    nodeIds.add(key)
    nodes.push(
      Object.freeze({
        id: key,
        ...(node.label == null
          ? {}
          : { label: normalizeToken(String(node.label)) }),
        ...within({ itemId: key }, () => copyVisuals(node, 'node', fields)),
        data: within({ itemId: key }, () => copyValues(node.data, 'node'))
      })
    )
  }
  const slots = new Map<string, { kind?: string; id: string }[]>()
  for (let i = 0; i < rawEdges.length; i++) {
    const edge = fields(rawEdges[i], [
        'id',
        'source',
        'target',
        'directed',
        'label',
        'data',
        'attributes'
      ]),
      key = id(edge.id),
      source = id(edge.source),
      target = id(edge.target)
    if (edgeIds.has(key)) fail('GEXF_ID', 'Duplicate edge ID.', { itemId: key })
    if (!nodeIds.has(source) || !nodeIds.has(target))
      fail('GEXF_REFERENCE', 'Unknown edge endpoint.', { itemId: key })
    if (edge.directed !== undefined && typeof edge.directed !== 'boolean')
      fail('GEXF_VALUE', 'Directed flag must be boolean.')
    edgeIds.add(key)
    const directed = edge.directed ?? doc.edgeDefault === 'directed',
      rawMeta = fields(Object.hasOwn(metadata, key) ? metadata[key] : {}, [
        'kind',
        'weight'
      ]),
      kind =
        rawMeta.kind === undefined ? undefined : normalizeToken(rawMeta.kind)
    if (
      rawMeta.weight !== undefined &&
      (typeof rawMeta.weight !== 'number' || !Number.isFinite(rawMeta.weight))
    )
      fail('GEXF_VALUE', 'Weight must be a finite double.', { itemId: key })
    if (rawMeta.weight !== undefined) reserveScalar(rawMeta.weight)
    edgeMetadata[key] = Object.freeze({
      ...(kind === undefined ? {} : { kind }),
      ...(rawMeta.weight === undefined
        ? {}
        : { weight: rawMeta.weight as number })
    })
    for (const pair of directed || source === target
      ? [[source, target]]
      : [
          [source, target],
          [target, source]
        ]) {
      const slot = JSON.stringify(pair),
        list = slots.get(slot) ?? []
      list.push({ kind, id: key })
      slots.set(slot, list)
    }
    edges.push(
      Object.freeze({
        id: key,
        source,
        target,
        directed,
        ...(edge.label == null
          ? {}
          : { label: normalizeToken(String(edge.label)) }),
        ...within({ itemId: key }, () => copyVisuals(edge, 'edge', fields)),
        data: within({ itemId: key }, () => copyValues(edge.data, 'edge'))
      })
    )
  }
  const ambiguous = new Set<string>()
  for (const list of slots.values())
    if (list.length > 1) {
      const kinds = new Set<string>()
      for (const edge of list) {
        if (edge.kind === undefined || kinds.has(edge.kind)) {
          if (!imported)
            fail(
              'GEXF_UNSUPPORTED',
              'Parallel/overlapping slots require explicit distinct kinds (conservative mixed-direction subset). Set edgeMetadata[id].kind.',
              { itemId: edge.id }
            )
          ambiguous.add(edge.id)
        } else kinds.add(edge.kind)
      }
    }
  for (const id of ambiguous)
    imported!.notices.add(
      'GEXF_UNSUPPORTED',
      'Parallel edge without its own kind. It is imported, but export needs a distinct edgeMetadata[id].kind.',
      { id }
    )
  for (const key of Object.keys(metadata))
    if (!edgeIds.has(key))
      fail('GEXF_REFERENCE', 'Metadata references unknown edge.', {
        itemId: identifier(key, opt)
      })
  let meta: GexfDocument['meta']
  if (doc.meta !== undefined) {
    const raw = fields(doc.meta, [
        'creator',
        'keywords',
        'description',
        'lastmodifieddate'
      ]),
      out = Object.create(null) as Record<string, string>
    for (const key of Object.keys(raw)) {
      if (typeof raw[key] !== 'string')
        fail('GEXF_VALUE', 'Metadata must contain strings.')
      const value = reserve(raw[key] as string)
      if (key === 'lastmodifieddate' && !calendar(value))
        fail(
          'GEXF_UNSUPPORTED',
          'Date subset requires a valid YYYY-MM-DD calendar date.'
        )
      out[key] = value
    }
    meta = Object.freeze(out)
  }
  validateRawGraph({ nodes, edges })
  Object.freeze(nodes)
  Object.freeze(edges)
  const document: GexfDocument = Object.freeze({
    graph: Object.freeze({ nodes, edges }),
    attributes: Object.freeze(attributes),
    edgeDefault: doc.edgeDefault,
    edgeMetadata: Object.freeze(edgeMetadata),
    ...(meta === undefined ? {} : { meta })
  })
  return {
    document,
    report: Object.freeze({
      normalizedNumericIds,
      normalizedTokens,
      dataEntries,
      generatedEdgeIds: importedReport?.generatedEdgeIds ?? Object.freeze([])
    })
  }
}
