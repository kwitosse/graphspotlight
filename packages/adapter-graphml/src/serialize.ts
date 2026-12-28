import {
  validateRawGraph,
  type RawNode,
  type RawEdge
} from '@graphspotlight/core'
import type {
  GraphMlDocument,
  GraphMlOptions,
  GraphMlExportResult,
  GraphMlKey,
  GraphMlDomain,
  GraphMlIssue,
  GraphMlValues,
  GraphMlScalar
} from './types.js'
import {
  GRAPHML_NS,
  Notices,
  isNameToken,
  options,
  bytes,
  identifier,
  scalar,
  within,
  numberText,
  escaped,
  fail,
  failure
} from './shared.js'

/** Fixed vocabulary, bounded escaped output; never embeds raw application XML. */
export function serializeGraphMl(
  document: GraphMlDocument,
  input: GraphMlOptions = {}
): GraphMlExportResult {
  let maxIssues = 100
  try {
    const opt = options(input)
    maxIssues = opt.maxIssues
    if (
      !document ||
      !Array.isArray(document.keys) ||
      !document.graph ||
      !Array.isArray(document.graph.nodes) ||
      (document.graph.edges !== undefined &&
        !Array.isArray(document.graph.edges))
    )
      fail(
        'GRAPHML_STRUCTURE',
        'Expected a GraphML document with graph and keys.'
      )
    const notices = new Notices(maxIssues)
    const exportId = (value: unknown): string => {
      const id = identifier(value, opt)
      if (!isNameToken(id))
        notices.add(
          'GRAPHML_ID',
          'IDs with spaces or symbols are written unchanged. Tools that enforce the GraphML schema may refuse them.',
          { id }
        )
      return id
    }
    const { graph } = document,
      edges = graph.edges ?? []
    const fields = (value: object, names: readonly string[]) => {
      for (const name in value)
        if (Object.hasOwn(value, name))
          if (!names.includes(name)) {
            if (name.length > opt.maxIdCharacters)
              fail('GRAPHML_LIMIT', 'Field name character limit exceeded.')
            fail(
              'GRAPHML_UNSUPPORTED',
              `Unknown exchange field ${JSON.stringify(name)}. Allowed: ${names.join(', ')}.`
            )
          }
    }
    fields(document, ['graph', 'keys', 'graphId', 'edgeDefault', 'graphData'])
    fields(graph, ['nodes', 'edges'])
    if (
      graph.nodes.length > opt.maxNodes ||
      edges.length > opt.maxEdges ||
      document.keys.length > opt.maxKeys
    )
      fail('GRAPHML_LIMIT', 'Graph/schema count limit exceeded.')
    if (
      2 + document.keys.length + graph.nodes.length + edges.length >
        opt.maxElements ||
      opt.maxDepth < 2 ||
      (graph.nodes.length + edges.length > 0 && opt.maxDepth < 3)
    )
      fail(
        'GRAPHML_LIMIT',
        'Graph structure exceeds element/depth budget before value conversion.'
      )
    if (
      document.edgeDefault !== 'directed' &&
      document.edgeDefault !== 'undirected'
    )
      fail('GRAPHML_STRUCTURE', 'Invalid default direction.')
    if (document.graphId !== undefined) exportId(document.graphId)
    let textCharacters = 0,
      validationCharacters = 0,
      elements = 0,
      outputBytes = 0,
      dataEntries = 0,
      normalizedNumericIds = 0
    const chunks: string[] = [],
      definitions = new Map<string, GraphMlKey>()
    // Reserve aggregate character work before any full scalar scan, including
    // repeated defaults. Otherwise many shared large strings could consume
    // unbounded practical conversion work before the output writer is reached.
    const reserve = (value: unknown) => {
      validationCharacters +=
        typeof value === 'string'
          ? value.length
          : typeof value === 'number'
            ? String(value).length
            : typeof value === 'boolean'
              ? 5
              : 0
      if (validationCharacters > opt.maxTextCharacters)
        fail(
          'GRAPHML_LIMIT',
          'Scalar/identity validation text budget exceeded.'
        )
    }
    const text = (value: string) => {
      textCharacters += value.length
      if (textCharacters > opt.maxTextCharacters)
        fail('GRAPHML_LIMIT', 'Total decoded text limit exceeded.')
      bytes(value)
      return escaped(value)
    }
    const write = (piece: string) => {
      const size = bytes(piece)
      if (outputBytes + size > opt.maxBytes)
        fail('GRAPHML_LIMIT', 'Output byte limit exceeded.')
      outputBytes += size
      chunks.push(piece)
    }
    const writeScalar = (value: GraphMlScalar) => {
      const lexical = numberText(value)
      if (lexical.length > opt.maxValueCharacters)
        fail('GRAPHML_LIMIT', 'Value character limit exceeded.')
      write(text(lexical))
    }
    const open = (
      name: string,
      attributes: readonly [string, string][] = [],
      depth = 1
    ) => {
      if (
        ++elements > opt.maxElements ||
        depth > opt.maxDepth ||
        attributes.length > opt.maxAttributes
      )
        fail('GRAPHML_LIMIT', 'Element/depth/attribute budget exceeded.')
      for (const [, value] of attributes)
        if (value.length > opt.maxIdCharacters)
          fail('GRAPHML_LIMIT', 'Attribute character limit exceeded.')
      write(
        '<' +
          name +
          attributes
            .map(([key, value]) => ` ${key}="${text(value)}"`)
            .join('') +
          '>'
      )
    }
    for (const key of document.keys) {
      if (
        !key ||
        !['node', 'edge', 'graph', 'all'].includes(key.domain) ||
        !['string', 'boolean', 'int', 'long', 'float', 'double'].includes(
          key.type
        )
      )
        fail('GRAPHML_UNSUPPORTED', 'Unsupported key definition.')
      fields(key, ['id', 'domain', 'type', 'name', 'defaultValue'])
      reserve(key.id)
      if (key.name !== undefined) reserve(key.name)
      if (Object.hasOwn(key, 'defaultValue')) reserve(key.defaultValue)
      const id = exportId(key.id)
      if (definitions.has(id))
        fail('GRAPHML_ID', 'Duplicate key ID.', { keyId: id })
      if (
        key.name !== undefined &&
        (typeof key.name !== 'string' || key.name.length > opt.maxIdCharacters)
      )
        fail('GRAPHML_LIMIT', 'Key name must be a bounded string.')
      definitions.set(
        id,
        Object.freeze({
          ...key,
          ...(Object.hasOwn(key, 'defaultValue')
            ? {
                defaultValue: within({ keyId: id }, () =>
                  scalar(key.defaultValue, key.type, opt)
                )
              }
            : {})
        })
      )
    }
    const defaults: Record<'node' | 'edge' | 'graph', GraphMlKey[]> = {
      node: [],
      edge: [],
      graph: []
    }
    for (const key of definitions.values())
      if (key.defaultValue !== undefined)
        for (const domain of ['node', 'edge', 'graph'] as const)
          if (key.domain === domain || key.domain === 'all')
            defaults[domain].push(key)
    const values = (
      data: GraphMlValues | undefined,
      domain: Exclude<GraphMlDomain, 'all'>
    ): readonly [string, GraphMlScalar][] => {
      const result = new Map<string, GraphMlScalar>()
      if (data !== undefined) {
        if (
          !data ||
          typeof data !== 'object' ||
          Array.isArray(data) ||
          ![null, Object.prototype].includes(Object.getPrototypeOf(data))
        )
          fail('GRAPHML_VALUE', 'Data must be an own-property scalar record.')
        for (const id in data) {
          if (!Object.hasOwn(data, id)) continue
          identifier(id, opt)
          if (++dataEntries > opt.maxDataEntries)
            fail('GRAPHML_LIMIT', 'Data-entry budget exceeded.')
          const key = definitions.get(id)
          if (!key || (key.domain !== 'all' && key.domain !== domain))
            fail('GRAPHML_REFERENCE', 'Unknown or mismatched data key.', {
              keyId: id
            })
          const descriptor = Object.getOwnPropertyDescriptor(data, id)
          if (!descriptor || !Object.hasOwn(descriptor, 'value'))
            fail(
              'GRAPHML_VALUE',
              'Scalar records must contain own data properties, not accessors.'
            )
          reserve(id)
          reserve(descriptor.value)
          result.set(
            id,
            within({ keyId: id }, () => scalar(descriptor.value, key.type, opt))
          )
        }
      }
      const missing = defaults[domain].filter((key) => !result.has(key.id))
      if (dataEntries + missing.length > opt.maxDataEntries)
        fail('GRAPHML_LIMIT', 'Default expansion exceeds data-entry budget.')
      dataEntries += missing.length
      for (const key of missing) {
        reserve(key.id)
        reserve(key.defaultValue)
        result.set(key.id, key.defaultValue!)
      }
      return [...result]
    }
    const coreId = (id: unknown, count = true): string => {
      if (typeof id === 'number') {
        if (!Number.isFinite(id))
          fail('GRAPHML_ID', 'Invalid numeric graph ID.')
        if (count) normalizedNumericIds++
      } else if (typeof id !== 'string')
        fail('GRAPHML_ID', 'Explicit graph ID required.')
      const text = String(id)
      reserve(text)
      return exportId(text)
    }
    const exchangeOnly = (
      item: RawNode<GraphMlValues> | RawEdge<GraphMlValues>
    ) => {
      if (
        item.label !== undefined ||
        ('position' in item && item.position != null) ||
        (item.attributes && Object.keys(item.attributes).length)
      )
        fail(
          'GRAPHML_UNSUPPORTED',
          'Unmapped labels/positions/attributes cannot be preserved. Use declared scalar data.'
        )
    }
    const owner = (item: { readonly id?: unknown }) =>
      typeof item.id === 'string' || typeof item.id === 'number'
        ? { itemId: String(item.id).slice(0, opt.maxIdCharacters) }
        : {}
    const nodes = graph.nodes.map((node) => {
      if (!node) fail('GRAPHML_STRUCTURE', 'Invalid node.')
      fields(node, ['id', 'data', 'label', 'position', 'attributes'])
      return within(owner(node), () => {
        exchangeOnly(node)
        return { id: coreId(node.id), data: values(node.data, 'node') }
      })
    })
    const edgeRecords = edges.map((edge) => {
      if (!edge) fail('GRAPHML_STRUCTURE', 'Invalid edge.')
      fields(edge, [
        'id',
        'source',
        'target',
        'data',
        'label',
        'directed',
        'attributes'
      ])
      return within(owner(edge), () => {
        exchangeOnly(edge)
        return {
          id: coreId(edge.id),
          source: coreId(edge.source, false),
          target: coreId(edge.target, false),
          directed: edge.directed ?? true,
          data: values(edge.data, 'edge')
        }
      })
    })
    const graphValues = values(document.graphData, 'graph')
    validateRawGraph(graph)
    // Core guards IDs/endpoints. GraphML additionally requires explicit edge IDs.
    write('<?xml version="1.0" encoding="UTF-8"?>')
    open('graphml', [['xmlns', GRAPHML_NS]], 1)
    for (const key of definitions.values()) {
      open(
        'key',
        [
          ['id', key.id],
          ['for', key.domain],
          ['attr.type', key.type],
          ...(key.name === undefined
            ? []
            : [['attr.name', key.name] as [string, string]])
        ],
        2
      )
      if (key.defaultValue !== undefined) {
        open('default', [], 3)
        writeScalar(key.defaultValue)
        write('</default>')
      }
      write('</key>')
    }
    open(
      'graph',
      [
        ...(document.graphId === undefined
          ? []
          : [['id', document.graphId] as [string, string]]),
        ['edgedefault', document.edgeDefault]
      ],
      2
    )
    const emit = (
      entries: readonly [string, GraphMlScalar][],
      depth: number
    ) => {
      for (const [id, value] of entries) {
        open('data', [['key', id]], depth)
        writeScalar(value)
        write('</data>')
      }
    }
    emit(graphValues, 3)
    for (const node of nodes) {
      open('node', [['id', node.id]], 3)
      emit(node.data, 4)
      write('</node>')
    }
    for (const edge of edgeRecords) {
      open(
        'edge',
        [
          ['id', edge.id],
          ['source', edge.source],
          ['target', edge.target],
          ['directed', String(edge.directed)]
        ],
        3
      )
      emit(edge.data, 4)
      write('</edge>')
    }
    write('</graph></graphml>')
    const issues: GraphMlIssue[] = []
    const issuesTruncated = notices.report(issues)
    return Object.freeze({
      ok: true,
      xml: chunks.join(''),
      issues: Object.freeze(issues),
      issuesTruncated,
      report: Object.freeze({
        normalizedNumericIds,
        dataEntries,
        generatedEdgeIds: Object.freeze([])
      })
    })
  } catch (error) {
    return failure(error, [], maxIssues)
  }
}
