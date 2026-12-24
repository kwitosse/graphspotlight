import {
  SaxNamespaceParser,
  type SaxNamespaceHandler
} from '@federicocarboni/saxe'
import {
  GEXF_NS,
  XMLNS_NS,
  XSI_NS,
  XML_NS,
  options,
  bytes,
  identifier,
  valueText,
  fail,
  failure,
  within
} from './shared.js'
import { normalizeDocument } from './document.js'
import type {
  GexfOptions,
  GexfParseResult,
  GexfIssue,
  GexfType,
  GexfScalar,
  GexfAttribute
} from './types.js'
type Frame = {
  name: string
  attrs: Record<string, string>
  children: Set<string>
  text: string[]
  length: number
  record?: Record<string, unknown>
  key?: GexfAttribute
}
/** Namespace-aware strict static subset; XML grammar belongs to the admitted SAX parser. */
export function parseGexf(
  text: string,
  input: GexfOptions = {}
): GexfParseResult {
  const issues: GexfIssue[] = []
  let maxIssues = 100
  try {
    const opt = options(input)
    maxIssues = opt.maxIssues
    if (typeof text !== 'string')
      fail('GEXF_STRUCTURE', 'Expected a decoded XML string.')
    if (text.length > opt.maxBytes || bytes(text) > opt.maxBytes)
      fail('GEXF_LIMIT', 'Input byte limit exceeded.')
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
    const stack: Frame[] = [],
      attributes: GexfAttribute[] = [],
      nodes: Record<string, unknown>[] = [],
      pending: {
        edge: Record<string, unknown>
        meta: Record<string, unknown>
      }[] = [],
      schemas = {
        node: new Map<string, GexfAttribute>(),
        edge: new Map<string, GexfAttribute>()
      },
      explicitIds = new Set<string>(),
      meta: Record<string, string> = Object.create(null)
    let roots = 0,
      graphs = 0,
      elements = 0,
      characters = 0,
      entries = 0,
      edgeDefault: 'directed' | 'undirected' = 'undirected',
      hadMeta = false
    const current = () => stack.at(-1),
      countText = (value: string) => {
        if ((characters += value.length) > opt.maxTextCharacters)
          fail('GEXF_LIMIT', 'Decoded text budget exceeded.')
      }
    const handler = {} as SaxNamespaceHandler
    handler.xmlDecl = (declaration) => {
      if (
        declaration.version !== '1.0' ||
        (declaration.encoding !== undefined && declaration.encoding !== 'utf-8')
      )
        fail(
          'GEXF_UNSUPPORTED',
          'Only XML1.0 UTF-8 declarations are supported.'
        )
    }
    handler.processingInstruction = () =>
      fail('GEXF_UNSUPPORTED', 'Processing instructions are unsupported.')
    handler.doctype = () => fail('GEXF_UNSUPPORTED', 'DOCTYPE is unsupported.')
    handler.comment = countText
    handler.text = (value) => {
      countText(value)
      const frame = current()
      if (
        frame &&
        ['default', 'creator', 'keywords', 'description'].includes(frame.name)
      ) {
        if ((frame.length += value.length) > opt.maxValueCharacters)
          fail('GEXF_LIMIT', 'Text value budget exceeded.')
        frame.text.push(value)
      } else if (value.trim())
        fail('GEXF_STRUCTURE', 'Unexpected structural text.')
    }
    handler.startTag = (qualified, xmlAttributes) => {
      if (
        ++elements > opt.maxElements ||
        stack.length >= opt.maxDepth ||
        xmlAttributes.size > opt.maxAttributes
      )
        fail('GEXF_LIMIT', 'Element/depth/attribute budget exceeded.')
      if (qualified.namespace !== GEXF_NS)
        fail('GEXF_UNSUPPORTED', 'Unsupported element namespace.')
      const name = qualified.localName,
        parent = current(),
        attrs: Record<string, string> = Object.create(null),
        vocabulary: Record<string, readonly string[]> = {
          gexf: ['version'],
          meta: ['lastmodifieddate'],
          creator: [],
          keywords: [],
          description: [],
          graph: ['mode', 'defaultedgetype', 'idtype'],
          attributes: ['class', 'mode'],
          attribute: ['id', 'title', 'type'],
          default: [],
          nodes: ['count'],
          node: ['id', 'label'],
          edges: ['count'],
          edge: ['id', 'label', 'source', 'target', 'type', 'kind', 'weight'],
          attvalues: [],
          attvalue: ['for', 'value']
        }
      if (!Object.hasOwn(vocabulary, name))
        fail('GEXF_UNSUPPORTED', 'Unsupported GEXF element.')
      for (const [qualified, value] of xmlAttributes) {
        const uri = qualified.namespace ?? '',
          local = qualified.localName
        const limit =
          name === 'attvalue' && !uri && local === 'value'
            ? opt.maxValueCharacters
            : opt.maxIdCharacters
        if (value.length > limit)
          fail('GEXF_LIMIT', 'Attribute value budget exceeded.')
        bytes(value)
        countText(value)
        if (uri === XMLNS_NS) {
          if (![GEXF_NS, XSI_NS, XML_NS].includes(value))
            fail(
              'GEXF_UNSUPPORTED',
              'Foreign/viz namespace declarations are outside this subset.'
            )
          continue
        }
        if (name === 'gexf' && uri === XSI_NS && local === 'schemaLocation') {
          if (issues.length < opt.maxIssues)
            issues.push(
              Object.freeze({
                code: 'SCHEMA_HINT_IGNORED',
                message:
                  'Inert schema hint omitted on export; no schema is fetched.',
                severity: 'info'
              })
            )
          continue
        }
        if (uri || !vocabulary[name].includes(local))
          fail(
            'GEXF_UNSUPPORTED',
            'Unsupported namespaced or temporal/extension attribute.'
          )
        attrs[local] = value
      }
      const required = (key: string) => {
          if (!Object.hasOwn(attrs, key))
            fail('GEXF_STRUCTURE', `Missing ${name} ${key}.`)
          return attrs[key]
        },
        once = (parentName: string) => {
          if (parent?.name !== parentName || parent.children.has(name))
            fail('GEXF_STRUCTURE', `Invalid/repeated ${name} context.`)
        },
        frame: Frame = { name, attrs, children: new Set(), text: [], length: 0 }
      if (name === 'gexf') {
        if (parent || ++roots !== 1)
          fail('GEXF_STRUCTURE', 'Expected one GEXF root.')
        if (required('version') !== '1.3')
          fail('GEXF_UNSUPPORTED', 'Only GEXF1.3 is supported.')
      } else if (name === 'meta') {
        once('gexf')
        if (graphs) fail('GEXF_STRUCTURE', 'Meta must precede graph.')
        hadMeta = true
        if (attrs.lastmodifieddate !== undefined)
          meta.lastmodifieddate = attrs.lastmodifieddate
      } else if (['creator', 'keywords', 'description'].includes(name))
        once('meta')
      else if (name === 'graph') {
        once('gexf')
        if (++graphs !== 1) fail('GEXF_STRUCTURE', 'Expected one graph.')
        if (
          (attrs.mode ?? 'static') !== 'static' ||
          (attrs.idtype ?? 'string') !== 'string'
        )
          fail(
            'GEXF_UNSUPPORTED',
            'Only static string-ID graphs are supported.'
          )
        const direction = attrs.defaultedgetype ?? 'undirected'
        if (direction !== 'directed' && direction !== 'undirected')
          fail('GEXF_UNSUPPORTED', 'Mutual/unknown direction is unsupported.')
        edgeDefault = direction
      } else if (name === 'attributes') {
        if (parent?.name !== 'graph' || parent.children.has('nodes'))
          fail('GEXF_STRUCTURE', 'Schema must precede nodes.')
        if (
          !['node', 'edge'].includes(required('class')) ||
          (attrs.mode ?? 'static') !== 'static'
        )
          fail(
            'GEXF_UNSUPPORTED',
            'Only static node/edge schemas are supported.'
          )
      } else if (name === 'attribute') {
        if (parent?.name !== 'attributes')
          fail('GEXF_STRUCTURE', 'Invalid schema context.')
        if (attributes.length >= opt.maxKeys)
          fail('GEXF_LIMIT', 'Schema budget exceeded.')
        const domain = parent.attrs.class as 'node' | 'edge',
          id = identifier(required('id'), opt),
          type = required('type') as GexfType
        if (
          !['string', 'boolean', 'integer', 'long', 'float', 'double'].includes(
            type
          )
        )
          fail('GEXF_UNSUPPORTED', 'Unsupported attribute type.', { keyId: id })
        if (schemas[domain].has(id))
          fail('GEXF_ID', 'Duplicate schema ID.', { keyId: id })
        frame.key = { id, domain, title: required('title'), type }
        schemas[domain].set(id, frame.key)
        attributes.push(frame.key)
      } else if (name === 'default') once('attribute')
      else if (name === 'nodes' || name === 'edges') {
        if (parent?.name === 'node')
          fail(
            'GEXF_UNSUPPORTED',
            'Hierarchical node containers are outside this subset.'
          )
        once('graph')
        if (name === 'edges' && !parent!.children.has('nodes'))
          fail('GEXF_STRUCTURE', 'Nodes must precede edges.')
        if (name === 'nodes' && parent!.children.has('edges'))
          fail('GEXF_STRUCTURE', 'Nodes must precede edges.')
        if (attrs.count !== undefined && !/^\+?\d+$/.test(attrs.count))
          fail('GEXF_VALUE', 'Invalid count hint.')
      } else if (name === 'node') {
        if (parent?.name !== 'nodes')
          fail('GEXF_UNSUPPORTED', 'Only flat nodes are supported.')
        if (nodes.length >= opt.maxNodes)
          fail('GEXF_LIMIT', 'Node budget exceeded.')
        frame.record = {
          id: identifier(required('id'), opt),
          ...(attrs.label === undefined ? {} : { label: attrs.label }),
          data: Object.create(null)
        }
        nodes.push(frame.record)
      } else if (name === 'edge') {
        if (parent?.name !== 'edges')
          fail('GEXF_UNSUPPORTED', 'Only flat edges are supported.')
        if (pending.length >= opt.maxEdges)
          fail('GEXF_LIMIT', 'Edge budget exceeded.')
        const direction = attrs.type ?? edgeDefault
        if (direction !== 'directed' && direction !== 'undirected')
          fail('GEXF_UNSUPPORTED', 'Mutual/unknown edge type is unsupported.')
        if (attrs.id !== undefined) {
          identifier(attrs.id, opt)
          if (explicitIds.has(attrs.id))
            fail('GEXF_ID', 'Duplicate edge ID.', { itemId: attrs.id })
          explicitIds.add(attrs.id)
        }
        frame.record = {
          ...(attrs.id === undefined ? {} : { id: attrs.id }),
          source: identifier(required('source'), opt),
          target: identifier(required('target'), opt),
          directed: direction === 'directed',
          ...(attrs.label === undefined ? {} : { label: attrs.label }),
          data: Object.create(null)
        }
        pending.push({
          edge: frame.record,
          meta: {
            ...(attrs.kind === undefined ? {} : { kind: attrs.kind }),
            ...(attrs.weight === undefined
              ? {}
              : {
                  weight: within(
                    attrs.id === undefined ? {} : { itemId: attrs.id },
                    () => valueText(attrs.weight, 'double', opt)
                  )
                })
          }
        })
      } else if (name === 'attvalues') {
        if (
          !parent ||
          !['node', 'edge'].includes(parent.name) ||
          parent.children.has(name)
        )
          fail('GEXF_STRUCTURE', 'Invalid/repeated attvalues.')
      } else if (name === 'attvalue') {
        const owner = stack.at(-2)
        if (
          parent?.name !== 'attvalues' ||
          !owner?.record ||
          (owner.name !== 'node' && owner.name !== 'edge')
        )
          fail('GEXF_STRUCTURE', 'Invalid attvalue context.')
        const id = identifier(required('for'), opt),
          definition = schemas[owner.name].get(id),
          values = owner.record.data as Record<string, GexfScalar>
        if (!definition)
          fail('GEXF_REFERENCE', 'Unknown/wrong-domain schema reference.', {
            keyId: id
          })
        if (Object.hasOwn(values, id))
          fail('GEXF_ID', 'Duplicate attribute value.', { keyId: id })
        if (++entries > opt.maxDataEntries)
          fail('GEXF_LIMIT', 'Data-entry budget exceeded.')
        values[id] = within({ keyId: id }, () =>
          valueText(required('value'), definition.type, opt)
        )
      }
      parent?.children.add(name)
      stack.push(frame)
    }
    handler.endTag = () => {
      const frame = stack.pop()!,
        parent = current()
      if (frame.name === 'default')
        (parent!.key as { defaultValue?: GexfScalar }).defaultValue = valueText(
          frame.text.join(''),
          parent!.key!.type,
          opt
        )
      else if (['creator', 'keywords', 'description'].includes(frame.name))
        meta[frame.name] = frame.text.join('')
      else if (
        frame.name === 'graph' &&
        (!frame.children.has('nodes') || !frame.children.has('edges'))
      )
        fail('GEXF_STRUCTURE', 'Graph requires nodes and edges containers.')
      else if (frame.name === 'nodes' || frame.name === 'edges') {
        const count = frame.name === 'nodes' ? nodes.length : pending.length
        if (
          frame.attrs.count !== undefined &&
          Number(frame.attrs.count) !== count
        )
          fail('GEXF_VALUE', 'Count hint does not match actual items.')
      }
    }
    // The parser reports no source positions, so name the enclosing item and key.
    const located =
      <Args extends unknown[]>(work: (...args: Args) => void) =>
      (...args: Args) => {
        let itemId: string | undefined, keyId: string | undefined
        for (const { record, key } of stack) {
          if (typeof record?.id === 'string') itemId = record.id
          if (key) keyId = key.id
        }
        within(
          {
            ...(itemId === undefined ? {} : { itemId }),
            ...(keyId === undefined ? {} : { keyId })
          },
          () => work(...args)
        )
      }
    handler.startTag = located(handler.startTag)
    handler.endTag = located(handler.endTag)
    handler.text = located(handler.text)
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
      fail('GEXF_STRUCTURE', 'Expected a complete GEXF document.')
    let counter = 0
    const generatedEdgeIds: { ordinal: number; id: string }[] = [],
      edgeMetadata: Record<string, unknown> = Object.create(null)
    for (let ordinal = 0; ordinal < pending.length; ordinal++) {
      const { edge, meta } = pending[ordinal]
      if (!Object.hasOwn(edge, 'id')) {
        let id: string
        do {
          id = identifier(`gexf:edge:${counter++}`, opt)
        } while (explicitIds.has(id))
        explicitIds.add(id)
        edge.id = id
        generatedEdgeIds.push(Object.freeze({ ordinal, id }))
      }
      edgeMetadata[edge.id as string] = meta
    }
    const { document, report } = normalizeDocument(
      {
        graph: { nodes, edges: pending.map((p) => p.edge) },
        attributes,
        edgeDefault,
        edgeMetadata,
        ...(hadMeta ? { meta } : {})
      },
      opt,
      { normalizedTokens: 0, generatedEdgeIds: Object.freeze(generatedEdgeIds) }
    )
    return Object.freeze({
      ok: true,
      document,
      report,
      issues: Object.freeze(issues),
      issuesTruncated: false
    })
  } catch (error) {
    return failure(error, issues, maxIssues)
  }
}
