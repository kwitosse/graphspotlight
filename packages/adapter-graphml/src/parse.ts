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
  GRAPHML_NAMESPACES,
  XMLNS_NS,
  XML_NS,
  XSI_NS,
  options,
  bytes,
  identifier,
  valueText,
  fail,
  failure,
  Failure,
  Notices,
  isNameToken,
  nonfinite
} from './shared.js'
import { YED_NS, YedGraphics } from './yed.js'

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
  /** The key declares no type, so structured content is not a contradiction. */
  untyped?: boolean
  /** Extension content that is counted against the budgets and then dropped. */
  skipped?: boolean
  /** Set on the data element while it is read, and kept on its node or edge. */
  graphics?: YedGraphics
  visuals?: YedGraphics
}
const byDomain = { nodegraphics: 'node', edgegraphics: 'edge' } as const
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
      edgeFrames: Frame[] = [],
      generatedEdgeIds: { ordinal: number; id: string; originalId?: string }[] =
        [],
      notices = new Notices(maxIssues),
      keys: GraphMlKey[] = []
    const nodeIds = new Set<string>(),
      edgeIds = new Set<string>(),
      keyById = new Map<string, GraphMlKey>(),
      untypedKeys = new Set<string>(),
      extensionKeys = new Map<string, 'node' | 'edge' | undefined>(),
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
      foreign = 0,
      namespace: string | undefined,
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
    const owner = () => {
      let found: Frame | undefined
      for (const frame of stack)
        if (['node', 'edge', 'graph'].includes(frame.name)) found = frame
      return found
    }
    const skip = (message: string, keyId?: string) =>
      notices.add('GRAPHML_UNSUPPORTED', message, owner(), keyId)
    /** IDs that XML tools may refuse are kept. Say so once per document. */
    const id = (value: string, keyId?: string): string => {
      identifier(value, opt)
      if (!isNameToken(value))
        notices.add(
          'GRAPHML_ID',
          'IDs with spaces or symbols are kept, though the GraphML schema only allows name tokens.',
          keyId === undefined ? { id: value } : undefined,
          keyId
        )
      return value
    }
    /** Leaving a value out must not turn it into the key's default. */
    const dropValue = (key: GraphMlKey) => {
      if (key.defaultValue !== undefined)
        fail(
          'GRAPHML_UNSUPPORTED',
          'Structured data cannot replace a scalar default.',
          { ...where(), keyId: key.id }
        )
    }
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
      if (
        a.uri === XMLNS_NS &&
        ![...GRAPHML_NAMESPACES, XSI_NS, XML_NS, YED_NS].includes(a.value)
      )
        skip(
          `Content in the namespace ${JSON.stringify(a.value)} is not imported.`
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
      if (foreign) {
        frame?.graphics?.characters(value)
        return
      }
      if (frame?.skipped) return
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
      if (
        ++elements > opt.maxElements ||
        stack.length + foreign >= opt.maxDepth
      )
        fail('GRAPHML_LIMIT', 'Element/depth budget exceeded.', where())
      const name = element.local,
        parent = current(),
        scalarOwner =
          parent && (parent.name === 'data' || parent.name === 'default')
      if (!parent && GRAPHML_NAMESPACES.includes(element.uri ?? '')) {
        namespace = element.uri ?? ''
        if (!namespace)
          skip('The file declares no GraphML namespace and is read as GraphML.')
      }
      if (
        foreign ||
        parent?.skipped ||
        (parent && (element.uri ?? '') !== namespace) ||
        (parent && !scalarOwner && name === 'desc')
      ) {
        // Skipped content stays inside every budget, but opens no frame.
        if (parent.graphics)
          parent.graphics.open(
            name,
            new Map(element.attributes.map((a) => [a.local, a.value]))
          )
        else if (!foreign && !parent.skipped) {
          if (scalarOwner && !parent.untyped)
            fail(
              'GRAPHML_UNSUPPORTED',
              'A key with a scalar type cannot hold elements.',
              where()
            )
          if (scalarOwner && parent.name === 'data') dropValue(parent.key!)
          if (scalarOwner) parent.skipped = true
          skip(
            `Skipped <${qualified.name ?? name}> in <${parent.name}>.`,
            parent.key?.id
          )
        } else if (!foreign && parent.name === 'key')
          skip(`Skipped <${name}> of an extension key.`, parent.keyId)
        foreign++
        return
      }
      if ((element.uri ?? '') !== namespace)
        fail(
          'GRAPHML_UNSUPPORTED',
          'Element is outside the GraphML namespace.',
          where()
        )
      const attrs: Record<string, string> = Object.create(null)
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
      const unknown: string[] = []
      let extension: string | undefined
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
        if (a.uri === XML_NS && a.local === 'space') continue
        if (name === 'key' && a.name === 'yfiles.type') {
          extension = a.value
          continue
        }
        if (a.uri || !allowed[name]!.includes(a.local)) {
          unknown.push(a.name)
          continue
        }
        attrs[a.local] = a.value
      }
      const frame: Frame = {
        name,
        values: Object.create(null),
        text: [],
        textLength: 0
      }
      for (const attribute of unknown)
        notices.add(
          'GRAPHML_UNSUPPORTED',
          `Skipped attribute ${attribute} on <${name}>.`,
          name === 'node' || name === 'edge' ? frame : owner(),
          name === 'key' ? attrs.id : name === 'data' ? attrs.key : undefined
        )
      const required = (attribute: string) => {
        if (!Object.hasOwn(attrs, attribute))
          fail('GRAPHML_STRUCTURE', `Missing ${name} ${attribute}.`, where())
        return attrs[attribute]!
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
        if (keys.length + extensionKeys.size >= opt.maxKeys)
          fail('GRAPHML_LIMIT', 'Key budget exceeded.', where())
        const keyId = identifier(required('id'), opt),
          domain = (attrs.for ?? 'all') as GraphMlDomain
        if (keyById.has(keyId) || extensionKeys.has(keyId))
          fail('GRAPHML_ID', 'Duplicate key ID.', { ...where(), keyId })
        const graphics = byDomain[extension as keyof typeof byDomain]
        if (
          extension !== undefined ||
          ['port', 'endpoint', 'hyperedge', 'graphml'].includes(domain)
        ) {
          const read = graphics !== undefined && graphics === domain
          extensionKeys.set(keyId, read ? graphics : undefined)
          if (!read)
            skip(
              `Skipped the definition of a ${extension ?? domain} key.`,
              keyId
            )
          frame.skipped = true
          frame.keyId = keyId
          stack.push(frame)
          return
        }
        const untyped = attrs['attr.type'] === undefined,
          type = (attrs['attr.type'] ?? 'string') as GraphMlType
        if (untyped) {
          untypedKeys.add(keyId)
          skip('The key has no attr.type and is read as string.', keyId)
        }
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
          id: id(keyId, keyId),
          domain,
          type,
          ...(attrs['attr.name'] === undefined
            ? {}
            : { name: attrs['attr.name'] })
        }
        keyById.set(keyId, frame.key)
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
        graphId = attrs.id === undefined ? undefined : id(attrs.id)
        frame.id = graphId
      } else if (name === 'node' || name === 'edge') {
        if (parent?.name !== 'graph')
          fail(
            'GRAPHML_UNSUPPORTED',
            'Only flat graph nodes/edges are supported.',
            where()
          )
        const itemId =
          name === 'edge' && attrs.id === undefined
            ? undefined
            : id(required('id'))
        if (name === 'node' && nodeIds.has(itemId!))
          fail('GRAPHML_ID', 'Duplicate node ID.', { ...where(), itemId })
        // Repeated and missing edge IDs are replaced once all IDs are known.
        const repeated = name === 'edge' && edgeIds.has(itemId!)
        if (itemId !== undefined && !repeated) {
          ;(name === 'node' ? nodeIds : edgeIds).add(itemId)
          frame.id = itemId
        }
        if (name === 'node') {
          if (nodeIds.size > opt.maxNodes)
            fail('GRAPHML_LIMIT', 'Node budget exceeded.', where())
        } else {
          edgeFrames.push(frame)
          if (repeated)
            generatedEdgeIds.push({
              ordinal: edgeFrames.length - 1,
              id: '',
              originalId: itemId
            })
          else if (itemId === undefined)
            generatedEdgeIds.push({ ordinal: edgeFrames.length - 1, id: '' })
          if (edgeFrames.length > opt.maxEdges)
            fail('GRAPHML_LIMIT', 'Edge budget exceeded.', where())
          const direction = attrs.directed
          if (
            direction !== undefined &&
            !['true', 'false', '0', '1'].includes(direction)
          )
            fail('GRAPHML_VALUE', 'Invalid edge direction.', { itemId })
          frame.edge = {
            source: identifier(required('source'), opt),
            target: identifier(required('target'), opt),
            directed:
              direction === undefined
                ? edgeDefault === 'directed'
                : direction === 'true' || direction === '1'
          }
        }
      } else if (name === 'data') {
        const id = identifier(required('key'), opt)
        if (parent && extensionKeys.has(id)) {
          if (++dataEntries > opt.maxDataEntries)
            fail('GRAPHML_LIMIT', 'Data-entry budget exceeded.', where())
          const domain = extensionKeys.get(id)
          if (domain !== undefined && domain === parent.name) {
            if (parent.visuals)
              fail('GRAPHML_REFERENCE', 'Duplicate data key.', {
                ...where(),
                keyId: id
              })
            parent.visuals = new YedGraphics(domain, parent, notices)
            frame.graphics = parent.visuals
          } else skip(`Skipped extension data in <${parent.name}>.`, id)
          frame.skipped = true
          stack.push(frame)
          return
        }
        if (!parent || !['node', 'edge', 'graph'].includes(parent.name))
          fail(
            'GRAPHML_UNSUPPORTED',
            'Data must belong to a node, edge or graph.',
            where()
          )
        if (++dataEntries > opt.maxDataEntries)
          fail('GRAPHML_LIMIT', 'Data-entry budget exceeded.', where())
        const definition = keyById.get(id)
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
        frame.untyped = untypedKeys.has(id)
      } else if (name === 'default') {
        if (parent?.name !== 'key' || parent.hadDefault)
          fail(
            'GRAPHML_STRUCTURE',
            'Default requires a unique key parent.',
            where()
          )
        parent.hadDefault = true
        frame.key = parent.key
        frame.untyped = untypedKeys.has(parent.key!.id)
      }
      stack.push(frame)
    }
    handler.endTag = () => {
      if (foreign) {
        foreign--
        current()?.graphics?.close()
        return
      }
      const frame = stack.pop()!,
        parent = current()
      if (frame.skipped) return
      if (
        frame.name === 'data' &&
        ['float', 'double'].includes(frame.key!.type) &&
        frame.key!.defaultValue === undefined &&
        nonfinite(frame.text.join(''))
      ) {
        notices.add(
          'GRAPHML_VALUE',
          `Left out the value ${frame.text.join('').trim()}, which is not a finite number.`,
          parent,
          frame.keyId
        )
        return
      }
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
          Object.freeze({
            id: frame.id!,
            ...frame.visuals?.result(),
            data: materialize(frame, 'node')
          })
        )
      else if (frame.name === 'edge')
        edges.push({
          ...frame.edge!,
          ...frame.visuals?.result(),
          data: materialize(frame, 'edge')
        })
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
    let counter = 0
    for (const entry of generatedEdgeIds) {
      do {
        entry.id = identifier(`graphml:edge:${counter++}`, opt)
      } while (edgeIds.has(entry.id))
      edgeIds.add(entry.id)
      const frame = edgeFrames[entry.ordinal]!
      frame.id = entry.id
      notices.add(
        'GRAPHML_ID',
        entry.originalId === undefined
          ? 'Generated an ID for an edge without one. report.generatedEdgeIds lists all.'
          : 'Generated an ID for an edge that repeats one. report.generatedEdgeIds lists all.',
        frame
      )
      Object.freeze(entry)
    }
    for (let i = 0; i < edges.length; i++)
      edges[i] = Object.freeze({ id: edgeFrames[i]!.id!, ...edges[i]! })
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
    const issuesTruncated = notices.report(issues)
    return Object.freeze({
      ok: true,
      document,
      issues: Object.freeze(issues),
      issuesTruncated,
      report: Object.freeze({
        normalizedNumericIds: 0,
        dataEntries,
        generatedEdgeIds: Object.freeze(generatedEdgeIds)
      })
    })
  } catch (error) {
    return failure(error, issues, maxIssues)
  }
}
