import type {
  GexfDocument,
  GexfOptions,
  GexfExportResult,
  GexfValues
} from './types.js'
import {
  options,
  GEXF_NS,
  bytes,
  escaped,
  numberText,
  fail,
  failure
} from './shared.js'
import { normalizeDocument } from './document.js'
import { VIZ_NS, vizElements, type Visuals } from './viz.js'
/** Bounded fixed-vocabulary XML writer. Never accepts raw markup from app data. */
export function serializeGexf(
  input: GexfDocument,
  configuration: GexfOptions = {}
): GexfExportResult {
  let maxIssues = 100
  try {
    const opt = options(configuration)
    maxIssues = opt.maxIssues
    const { document, report } = normalizeDocument(input, opt),
      chunks: string[] = [],
      stack: string[] = []
    let outputBytes = 0,
      elements = 0,
      textCharacters = 0
    const write = (piece: string) => {
      if ((outputBytes += bytes(piece)) > opt.maxBytes)
        fail('GEXF_LIMIT', 'Output byte budget exceeded.')
      chunks.push(piece)
    }
    const value = (text: string, max: number) => {
      if (
        text.length > max ||
        (textCharacters += text.length) > opt.maxTextCharacters
      )
        fail('GEXF_LIMIT', 'Output value/text budget exceeded.')
      return escaped(text)
    }
    const open = (name: string, attrs: Record<string, string> = {}) => {
      if (
        ++elements > opt.maxElements ||
        stack.length >= opt.maxDepth ||
        Object.keys(attrs).length > opt.maxAttributes
      )
        fail('GEXF_LIMIT', 'Output element/depth/attribute budget exceeded.')
      let markup = '<' + name
      for (const [key, text] of Object.entries(attrs)) {
        const limit =
          name === 'attvalue' && key === 'value'
            ? opt.maxValueCharacters
            : opt.maxIdCharacters
        markup += ' ' + key + '="' + value(text, limit) + '"'
      }
      write(markup + '>')
      stack.push(name)
    }
    const close = () => write('</' + stack.pop()! + '>')
    const content = (text: string) => write(value(text, opt.maxValueCharacters))
    write('<?xml version="1.0" encoding="UTF-8"?>')
    const visual = [
      ...document.graph.nodes,
      ...(document.graph.edges ?? [])
    ].some((item) => 'position' in item || item.attributes !== undefined)
    open('gexf', {
      xmlns: GEXF_NS,
      ...(visual ? { 'xmlns:viz': VIZ_NS } : {}),
      version: '1.3'
    })
    if (document.meta !== undefined) {
      open(
        'meta',
        document.meta.lastmodifieddate === undefined
          ? {}
          : { lastmodifieddate: document.meta.lastmodifieddate }
      )
      for (const name of ['creator', 'keywords', 'description'] as const)
        if (document.meta[name] !== undefined) {
          open(name)
          content(document.meta[name]!)
          close()
        }
      close()
    }
    open('graph', {
      mode: 'static',
      defaultedgetype: document.edgeDefault,
      idtype: 'string'
    })
    for (const domain of ['node', 'edge'] as const) {
      const attributes = document.attributes.filter((d) => d.domain === domain)
      if (attributes.length) {
        open('attributes', { class: domain, mode: 'static' })
        for (const definition of attributes) {
          open('attribute', {
            id: definition.id,
            title: definition.title,
            type: definition.type
          })
          if (definition.defaultValue !== undefined) {
            open('default')
            content(numberText(definition.defaultValue))
            close()
          }
          close()
        }
        close()
      }
    }
    const definitions = {
      node: new Map(
        document.attributes
          .filter((d) => d.domain === 'node')
          .map((d) => [d.id, d])
      ),
      edge: new Map(
        document.attributes
          .filter((d) => d.domain === 'edge')
          .map((d) => [d.id, d])
      )
    }
    const values = (data: GexfValues | undefined, domain: 'node' | 'edge') => {
      const entries = Object.entries(data ?? {}).filter(
        ([key, val]) =>
          !Object.is(definitions[domain].get(key)!.defaultValue, val)
      )
      if (entries.length) {
        open('attvalues')
        for (const [key, val] of entries) {
          open('attvalue', { for: key, value: numberText(val) })
          close()
        }
        close()
      }
    }
    const viz = (item: Visuals, domain: 'node' | 'edge') => {
      for (const [name, attrs] of vizElements(item, domain)) {
        open(name, attrs)
        close()
      }
    }
    open('nodes', { count: String(document.graph.nodes.length) })
    for (const node of document.graph.nodes) {
      open('node', {
        id: String(node.id),
        ...(node.label == null ? {} : { label: String(node.label) })
      })
      values(node.data, 'node')
      viz(node, 'node')
      close()
    }
    close()
    open('edges', { count: String(document.graph.edges!.length) })
    for (const edge of document.graph.edges!) {
      const metadata = document.edgeMetadata[String(edge.id)]!
      open('edge', {
        id: String(edge.id),
        source: String(edge.source),
        target: String(edge.target),
        type: edge.directed ? 'directed' : 'undirected',
        ...(edge.label == null ? {} : { label: String(edge.label) }),
        ...(metadata.kind === undefined ? {} : { kind: metadata.kind }),
        ...(metadata.weight === undefined
          ? {}
          : { weight: numberText(metadata.weight) })
      })
      values(edge.data, 'edge')
      viz(edge, 'edge')
      close()
    }
    close()
    close()
    close()
    return Object.freeze({
      ok: true,
      xml: chunks.join(''),
      report,
      issues: Object.freeze([]),
      issuesTruncated: false
    })
  } catch (error) {
    return failure(error, [], maxIssues)
  }
}
