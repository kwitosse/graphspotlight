import { parseGexf } from '@graphspotlight/adapter-gexf'
import { parseGraphMl } from '@graphspotlight/adapter-graphml'
import type { RawGraph } from '@graphspotlight/core'
import { MAX_ISSUES, toFields, withinLimits } from './collector'
import type { Look, Parsed, Value } from './types'

const STYLE = 'graphora:style'
type Values = Readonly<Record<string, Value>>

/** A comment that never ends hides the rest, so it is searched only once. */
function withoutComments(text: string): string {
  let result = ''
  let at = 0
  for (;;) {
    const start = text.indexOf('<!--', at)
    if (start < 0) return result + text.slice(at)
    result += text.slice(at, start)
    const end = text.indexOf('-->', start + 4)
    if (end < 0) return result
    at = end + 3
  }
}

/** Reads GraphML, for example from yEd or NetworkX, and GEXF from Gephi. */
export function readXml(text: string): Parsed {
  // The first element decides. Comments and a declaration can come first.
  const root = /<([\w:]+)/.exec(withoutComments(text))?.[1] ?? ''
  const read = /gexf$/i.test(root) ? readGexf : readGraphMl
  const { graph, names, weights, issues } = read(text)
  const parsed: Parsed = {
    format: 'xml',
    nodes: [],
    edges: [],
    issues: issues.slice(0, MAX_ISSUES).map(({ severity, message, line }) => ({
      level: severity === 'error' ? 'error' : 'note',
      message,
      ...(line ? { line } : {}),
      ...(severity === 'error' ? {} : { isDetail: true })
    })),
    nodeLines: new Map(),
    edgeLines: new Map()
  }
  if (!graph) return parsed
  const fields = (data: Values = {}) =>
    toFields(
      Object.fromEntries(
        Object.entries(data).map(([key, value]) => [
          names.get(key) ?? key,
          value
        ])
      )
    )
  return withinLimits({
    ...parsed,
    nodes: graph.nodes.map(({ id, label, data: values, attributes }) => {
      const data = fields(values)
      const named = Object.keys(data).find((key) =>
        /^(?:label|name|title)$/i.test(key)
      )
      const own = named === undefined ? undefined : String(data[named])
      if (named !== undefined && !label) delete data[named]
      return {
        id: String(id),
        label: label || own || String(id),
        data,
        ...toLook(attributes?.[STYLE])
      }
    }),
    edges: (graph.edges ?? []).map(
      ({ id, source, target, directed, label, data, attributes }) => {
        const weight = weights[String(id)]?.weight
        return {
          id: String(id),
          source: String(source),
          target: String(target),
          directed: directed ?? true,
          ...(label ? { label } : {}),
          data: {
            ...(weight === undefined ? {} : { weight }),
            ...fields(data)
          },
          ...toLook(attributes?.[STYLE])
        }
      }
    )
  })
}

interface Source {
  graph?: RawGraph<Values, Values>
  /** Readable names of the columns, by their key in the file. */
  names: ReadonlyMap<string, string>
  weights: Readonly<Record<string, { readonly weight?: number }>>
  issues: readonly {
    severity: 'error' | 'info'
    message: string
    line?: number
  }[]
}

function readGraphMl(text: string): Source {
  const result = parseGraphMl(text)
  const { issues } = result
  if (!result.ok) return { names: new Map(), weights: {}, issues }
  const { graph, keys } = result.document
  return {
    graph,
    names: new Map(keys.map(({ id, name }) => [id, name ?? id])),
    weights: {},
    issues
  }
}

function readGexf(text: string): Source {
  const result = parseGexf(text)
  const { issues } = result
  if (!result.ok) return { names: new Map(), weights: {}, issues }
  const { graph, attributes, edgeMetadata } = result.document
  return {
    graph,
    names: new Map(attributes.map(({ id, title }) => [id, title])),
    weights: edgeMetadata,
    issues
  }
}

function toLook(style: unknown): { look?: Look } {
  if (!style) return {}
  // Sizes follow the scale of the other tool. "Size by" offers one that fits.
  const look = { ...(style as Look) }
  delete look.radius
  return { look }
}
