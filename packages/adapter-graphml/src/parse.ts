import {
  SaxNamespaceParser,
  type SaxNamespaceHandler
} from '@federicocarboni/saxe'
import {
  validateRawGraph,
  type RawNode,
  type RawEdge
} from '@graphspotlight/core'
import type {
  GraphMlDocument,
  GraphMlKey,
  GraphMlDomain,
  GraphMlType,
  GraphMlValues,
  GraphMlScalar,
  GraphMlOptions,
  GraphMlParseResult,
  GraphMlIssue
} from './types.js'
import {
  GRAPHML_NS,
  XMLNS_NS,
  XML_NS,
  XSI_NS,
  options,
  bytes,
  identifier,
  valueText,
  fail,
  failure,
  Failure
} from './shared.js'

type Frame = {
  name: string
  id?: string
  values: Record<string, GraphMlScalar>
  text: string[]
  textLength: number
  keyId?: string
  key?: GraphMlKey
  edge?: RawEdge<GraphMlValues>
  hadDefault?: boolean
}
/** Namespace-aware SAX subset. No DOM, external resource resolution or parser recovery. */
export function parseGraphMl(
  text: string,
  input: GraphMlOptions = {}
): GraphMlParseResult {
  const issues: GraphMlIssue[] = []
  let maxIssues = 100
  try {
    const opt = options(input)
    maxIssues = opt.maxIssues
    if (typeof text !== 'string')
      fail('GRAPHML_STRUCTURE', 'GraphML input must be a decoded string.')
    if (text.length > opt.maxBytes || bytes(text) > opt.maxBytes)
      fail('GRAPHML_LIMIT', 'Input byte limit exceeded.')
    // A decoded transport BOM is not document character data. Count its bytes
    // above, then remove exactly one leading marker before the text parser.
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
    const handler = {} as SaxNamespaceHandler
    const nodes: RawNode<GraphMlValues>[] = [],
      edges: RawEdge<GraphMlValues>[] = [],
      keys: GraphMlKey[] = []
    const nodeIds = new Set<string>(),
      edgeIds = new Set<string>(),
      keyById = new Map<string, GraphMlKey>(),
      stack: Frame[] = []
    const defaults: Record<'node' | 'edge' | 'graph', GraphMlKey[]> = {
      node: [],
      edge: [],
      graph: []
    }
    let elements = 0,
      textCharacters = 0,
      dataEntries = 0,
      roots = 0,
      graphs = 0,
      graphId: string | undefined,
      edgeDefault: 'directed' | 'undirected' = 'directed',
      graphData: GraphMlValues = Object.freeze({})
    // The selected parser exposes no public source locations. Never invent
    // line/column values; item/key contexts are attached where actually known.
    const where = (frame = stack.at(-1)): Partial<GraphMlIssue> => {
      const itemId = frame?.name === 'data' ? stack.at(-2)?.id : frame?.id
      const keyId = frame?.key?.id
      return {
        ...(itemId === undefined ? {} : { itemId }),
        ...(keyId === undefined ? {} : { keyId })
      }
    }
    const current = () => stack.at(-1)!
    const materialize = (
      frame: Frame,
      domain: Exclude<GraphMlDomain, 'all'>
    ): GraphMlValues => {
      const missing = defaults[domain].filter(
        (key) => !Object.hasOwn(frame.values, key.id)
      )
      if (dataEntries + missing.length > opt.maxDataEntries)
        fail(
          'GRAPHML_LIMIT',
          'Default expansion exceeds data-entry budget.',
          where(frame)
        )
      dataEntries += missing.length
      for (const key of missing) frame.values[key.id] = key.defaultValue!
      return Object.freeze(frame.values)
    }
    const checkAttribute = (a: {
      uri: string
      local: string
      name: string
      value: string
    }) => {
      if (a.value.length > opt.maxIdCharacters)
        fail('GRAPHML_LIMIT', 'Attribute character limit exceeded.')
      bytes(a.value)
      textCharacters += a.value.length
      if (textCharacters > opt.maxTextCharacters)
        fail('GRAPHML_LIMIT', 'Total decoded text limit exceeded.')
      if (a.uri === XMLNS_NS && ![GRAPHML_NS, XSI_NS, XML_NS].includes(a.value))
        fail(
          'GRAPHML_UNSUPPORTED',
          'Foreign namespace declarations are outside this subset.',
          where()
        )
    }
    handler.xmlDecl = (declaration) => {
      if (
        declaration.version !== '1.0' ||
        (declaration.encoding !== undefined && declaration.encoding !== 'utf-8')
      )
        fail(
          'GRAPHML_UNSUPPORTED',
          'Only XML1.0 UTF-8 declarations are supported.'
        )
    }
    handler.processingInstruction = () =>
      fail('GRAPHML_UNSUPPORTED', 'Processing instructions are unsupported.')
    handler.doctype = () =>
      fail('GRAPHML_UNSUPPORTED', 'DOCTYPE is unsupported.')
    const countText = (value: string) => {
      // Incremental callbacks can split a surrogate pair between writes. Raw
      // input is already checked, references are parser-validated, and the
      // joined scalar is checked again before publication.
      textCharacters += value.length
      if (textCharacters > opt.maxTextCharacters)
        fail('GRAPHML_LIMIT', 'Total decoded text limit exceeded.', where())
    }
    handler.comment = countText
    const textEvent = (value: string) => {
      countText(value)
      const frame = current()
      if (frame && (frame.name === 'data' || frame.name === 'default')) {
        frame.textLength += value.length
        if (frame.textLength > opt.maxValueCharacters)
          fail('GRAPHML_LIMIT', 'Scalar text limit exceeded.', where())
        frame.text.push(value)
      } else if (value.trim())
        fail('GRAPHML_STRUCTURE', 'Unexpected structural text.', where())
    }
    handler.text = textEvent
    handler.startTag = (qualified, attributes) => {
      if (attributes.size > opt.maxAttributes)
        fail('GRAPHML_LIMIT', 'Attribute budget exceeded.')
      const element = {
        uri: qualified.namespace,
        local: qualified.localName,
        attributes: [...attributes].map(([name, value]) => ({
          uri: name.namespace ?? '',
          local: name.localName,
          name: name.name,
          value
        }))
      }
      for (const attribute of element.attributes) checkAttribute(attribute)
      if (++elements > opt.maxElements || stack.length >= opt.maxDepth)
        fail('GRAPHML_LIMIT', 'Element/depth budget exceeded.', where())
      if (element.uri !== GRAPHML_NS)
        fail(
          'GRAPHML_UNSUPPORTED',
          'Element is outside the GraphML namespace.',
          where()
        )
      const name = element.local,
        parent = current(),
        attrs: Record<string, string> = Object.create(null)
      const allowed: Record<string, readonly string[]> = {
        graphml: [],
        graph: ['id', 'edgedefault'],
        node: ['id'],
        edge: ['id', 'source', 'target', 'directed'],
        key: ['id', 'for', 'attr.name', 'attr.type'],
        data: ['key'],
        default: []
      }
      if (name === 'port')
        fail(
          'GRAPHML_UNSUPPORTED',
          'Port declarations are outside the flat GraphML subset.',
          where()
        )
      if (!Object.hasOwn(allowed, name))
        fail(
          'GRAPHML_UNSUPPORTED',
          `Unsupported GraphML element ${name}.`,
          where()
        )
      for (const a of element.attributes) {
        if (a.uri === XMLNS_NS) continue
        if (
          name === 'graphml' &&
          a.uri === XSI_NS &&
          a.local === 'schemaLocation'
        ) {
          if (issues.length < opt.maxIssues)
            issues.push(
              Object.freeze({
                code: 'SCHEMA_HINT_IGNORED',
                message:
                  'Schema hint is inert and is omitted on export; no schema is fetched.',
                severity: 'info',
                ...where()
              })
            )
          continue
        }
        if (
          name === 'edge' &&
          !a.uri &&
          (a.local === 'sourceport' || a.local === 'targetport')
        ) {
          const itemId = element.attributes.find(
            (attribute) => !attribute.uri && attribute.local === 'id'
          )?.value
          fail(
            'GRAPHML_UNSUPPORTED',
            'Edge port references are outside the flat GraphML subset.',
            itemId === undefined ? where() : { itemId }
          )
        }
        if (a.uri || !allowed[name].includes(a.local))
          fail(
            'GRAPHML_UNSUPPORTED',
            `Unsupported ${name} attribute ${a.name}.`,
            where()
          )
        attrs[a.local] = a.value
      }
      const frame: Frame = {
        name,
        values: Object.create(null),
        text: [],
        textLength: 0
      }
      const required = (attribute: string) => {
        if (!Object.hasOwn(attrs, attribute))
          fail('GRAPHML_STRUCTURE', `Missing ${name} ${attribute}.`, where())
        return attrs[attribute]
      }
      if (name === 'graphml') {
        if (parent || ++roots !== 1)
          fail(
            'GRAPHML_STRUCTURE',
            'Expected exactly one GraphML root.',
            where()
          )
      } else if (name === 'key') {
        if (parent?.name !== 'graphml' || graphs)
          fail(
            'GRAPHML_UNSUPPORTED',
            'Keys must precede the single graph.',
            where()
          )
        if (keys.length >= opt.maxKeys)
          fail('GRAPHML_LIMIT', 'Key budget exceeded.', where())
        if (attrs['attr.type'] === undefined)
          fail(
            'GRAPHML_UNSUPPORTED',
            'This subset requires explicitly typed scalar keys.'
          )
        const id = identifier(required('id'), opt),
          domain = (attrs.for ?? 'all') as GraphMlDomain,
          type = required('attr.type') as GraphMlType
        if (keyById.has(id))
          fail('GRAPHML_ID', 'Duplicate key ID.', { ...where(), keyId: id })
        if (
          !['node', 'edge', 'graph', 'all'].includes(domain) ||
          !['string', 'boolean', 'int', 'long', 'float', 'double'].includes(
            type
          )
        )
          fail(
            'GRAPHML_UNSUPPORTED',
            'Unsupported key domain or scalar type.',
            where()
          )
        frame.key = {
          id,
          domain,
          type,
          ...(attrs['attr.name'] === undefined
            ? {}
            : { name: attrs['attr.name'] })
        }
        keyById.set(id, frame.key)
        keys.push(frame.key)
      } else if (name === 'graph') {
        if (parent?.name === 'node')
          fail(
            'GRAPHML_UNSUPPORTED',
            'Nested graphs are outside the flat GraphML subset.',
            where()
          )
        if (parent?.name !== 'graphml' || ++graphs !== 1)
          fail(
            'GRAPHML_UNSUPPORTED',
            'Exactly one flat graph is supported.',
            where()
          )
        const direction = required('edgedefault')
        if (direction !== 'directed' && direction !== 'undirected')
          fail('GRAPHML_STRUCTURE', 'Invalid default direction.', where())
        edgeDefault = direction
        graphId = attrs.id === undefined ? undefined : identifier(attrs.id, opt)
        frame.id = graphId
      } else if (name === 'node' || name === 'edge') {
        if (parent?.name !== 'graph')
          fail(
            'GRAPHML_UNSUPPORTED',
            'Only flat graph nodes/edges are supported.',
            where()
          )
        if (name === 'edge' && !Object.hasOwn(attrs, 'id'))
          fail(
            'GRAPHML_UNSUPPORTED',
            'Anonymous edges require an explicit ID in this subset.',
            where()
          )
        const id = identifier(required('id'), opt),
          seen = name === 'node' ? nodeIds : edgeIds
        if (seen.has(id))
          fail('GRAPHML_ID', `Duplicate ${name} ID.`, {
            ...where(),
            itemId: id
          })
        seen.add(id)
        frame.id = id
        if (name === 'node') {
          if (nodeIds.size > opt.maxNodes)
            fail('GRAPHML_LIMIT', 'Node budget exceeded.', where())
        } else {
          if (edgeIds.size > opt.maxEdges)
            fail('GRAPHML_LIMIT', 'Edge budget exceeded.', where())
          const direction = attrs.directed
          if (
            direction !== undefined &&
            !['true', 'false', '0', '1'].includes(direction)
          )
            fail('GRAPHML_VALUE', 'Invalid edge direction.', { itemId: id })
          frame.edge = {
            id,
            source: identifier(required('source'), opt),
            target: identifier(required('target'), opt),
            directed:
              direction === undefined
                ? edgeDefault === 'directed'
                : direction === 'true' || direction === '1'
          }
        }
      } else if (name === 'data') {
        if (!parent || !['node', 'edge', 'graph'].includes(parent.name))
          fail(
            'GRAPHML_UNSUPPORTED',
            'Data must belong to a node, edge or graph.',
            where()
          )
        if (++dataEntries > opt.maxDataEntries)
          fail('GRAPHML_LIMIT', 'Data-entry budget exceeded.', where())
        const id = identifier(required('key'), opt),
          definition = keyById.get(id)
        if (!definition)
          fail('GRAPHML_REFERENCE', 'Unknown data key.', {
            ...where(),
            keyId: id
          })
        if (definition.domain !== 'all' && definition.domain !== parent.name)
          fail('GRAPHML_REFERENCE', 'Data key domain mismatch.', {
            ...where(),
            keyId: id
          })
        if (Object.hasOwn(parent.values, id))
          fail('GRAPHML_REFERENCE', 'Duplicate data key.', {
            ...where(),
            keyId: id
          })
        frame.keyId = id
        frame.key = definition
      } else if (name === 'default') {
        if (parent?.name !== 'key' || parent.hadDefault)
          fail(
            'GRAPHML_STRUCTURE',
            'Default requires a unique key parent.',
            where()
          )
        parent.hadDefault = true
        frame.key = parent.key
      }
      stack.push(frame)
    }
    handler.endTag = () => {
      const frame = stack.pop()!,
        parent = current()
      if (frame.name === 'data' || frame.name === 'default') {
        let value: GraphMlScalar
        try {
          value = valueText(frame.text.join(''), frame.key!.type, opt)
        } catch (error) {
          if (error instanceof Failure)
            throw new Failure({
              ...error.issue,
              ...where(),
              keyId: frame.key!.id,
              ...(parent.id === undefined ? {} : { itemId: parent.id })
            })
          throw error
        }
        if (frame.name === 'data') parent.values[frame.keyId!] = value
        else {
          const updated = Object.freeze({ ...parent.key!, defaultValue: value })
          keys[keys.length - 1] = updated
          keyById.set(updated.id, updated)
          parent.key = updated
        }
      } else if (frame.name === 'key') {
        const frozen = Object.freeze(frame.key!)
        keys[keys.length - 1] = frozen
        keyById.set(frozen.id, frozen)
        if (frozen.defaultValue !== undefined)
          for (const domain of ['node', 'edge', 'graph'] as const)
            if (frozen.domain === domain || frozen.domain === 'all')
              defaults[domain].push(frozen)
      } else if (frame.name === 'node')
        nodes.push(
          Object.freeze({ id: frame.id!, data: materialize(frame, 'node') })
        )
      else if (frame.name === 'edge')
        edges.push(
          Object.freeze({ ...frame.edge!, data: materialize(frame, 'edge') })
        )
      else if (frame.name === 'graph') graphData = materialize(frame, 'graph')
    }
    const parser = new SaxNamespaceParser(handler, {
      dtd: 'prohibit',
      incrementalText: true,
      maxElementDepth: opt.maxDepth,
      maxNameLength: opt.maxIdCharacters,
      maxNamespacePrefixes: opt.maxAttributes * opt.maxDepth,
      maxAttributesLength: opt.maxAttributes * opt.maxIdCharacters * 2,
      maxTextLength: opt.maxTextCharacters,
      maxEntityDepth: 1,
      maxEntityLength: opt.maxValueCharacters
    })
    for (let offset = 0; offset < text.length; offset += 4096)
      parser.parse(text.slice(offset, offset + 4096), { stream: true })
    parser.parse()
    if (roots !== 1 || graphs !== 1 || stack.length)
      fail(
        'GRAPHML_STRUCTURE',
        'Expected a complete GraphML document and graph.'
      )
    for (const edge of edges)
      if (
        !nodeIds.has(String(edge.source)) ||
        !nodeIds.has(String(edge.target))
      )
        fail('GRAPHML_REFERENCE', 'Edge references a missing node.', {
          itemId: String(edge.id)
        })
    const graph = { nodes, edges }
    validateRawGraph(graph)
    Object.freeze(nodes)
    Object.freeze(edges)
    Object.freeze(graph)
    const document: GraphMlDocument = Object.freeze({
      graph,
      keys: Object.freeze(keys),
      edgeDefault,
      graphData,
      ...(graphId === undefined ? {} : { graphId })
    })
    return Object.freeze({
      ok: true,
      document,
      issues: Object.freeze(issues),
      issuesTruncated: false,
      report: Object.freeze({ normalizedNumericIds: 0, dataEntries })
    })
  } catch (error) {
    return failure(error, issues, maxIssues)
  }
}
