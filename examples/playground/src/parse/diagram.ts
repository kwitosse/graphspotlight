import {
  parseDot,
  parseMermaid,
  type DiagramIssue
} from '@graphspotlight/adapter-diagram'
import { GRAPHORA_EDGE_GROUPS_ATTRIBUTE } from '@graphspotlight/core'
import { MAX_ISSUES, toFields, withinLimits } from './collector'
import type { Issue, Look, Parsed } from './types'

const STYLE = 'graphora:style'

/** Reads a Mermaid flowchart or a Graphviz file. */
export function readDiagram(text: string, format: 'mermaid' | 'dot'): Parsed {
  const result =
    format === 'dot'
      ? parseDot(text)
      : // While someone types, the readable part of the diagram stays visible.
        parseMermaid(text, { skipInvalidStatements: true })
  const issues = result.issues.slice(0, MAX_ISSUES).map(toIssue)
  if (!result.ok)
    return {
      format,
      nodes: [],
      edges: [],
      issues,
      nodeLines: new Map(),
      edgeLines: new Map()
    }
  const { graph, groups, direction, lines } = result.document
  // The playground colors groups but draws no boxes at which an edge can end.
  if (
    graph.edges?.some(
      ({ attributes }) => attributes?.[GRAPHORA_EDGE_GROUPS_ATTRIBUTE]
    )
  )
    issues.push({
      level: 'note',
      isDetail: true,
      message:
        'An edge that ends at a group is drawn to one of the nodes in it.'
    })
  const groupOf = new Map(
    groups.flatMap(({ label, nodeIds }) =>
      nodeIds.map((id) => [id, label] as const)
    )
  )
  return withinLimits({
    format,
    nodes: graph.nodes.map(({ id, label, data, attributes }) => {
      // The shape is visible, so it needs no field.
      const fields = { ...data }
      delete fields.shape
      const group = groupOf.get(String(id))
      return {
        id: String(id),
        label: label ?? '',
        data: { ...(group ? { group } : {}), ...toFields(fields) },
        ...toLook(attributes?.[STYLE])
      }
    }),
    edges: (graph.edges ?? []).map(
      ({ id, source, target, directed, label, data, attributes }) => ({
        id: String(id),
        source: String(source),
        target: String(target),
        directed: directed ?? true,
        ...(label ? { label } : {}),
        data: toFields(data ?? {}),
        ...toLook(attributes?.[STYLE])
      })
    ),
    issues,
    ...(direction ? { direction } : {}),
    nodeLines: new Map([...lines.nodes].map(([id, at]) => [id, [...at]])),
    edgeLines: new Map(lines.edges)
  })
}

const toLook = (style: unknown): { look?: Look } =>
  style ? { look: style as Look } : {}

function toIssue({
  code,
  severity,
  message,
  line,
  count
}: DiagramIssue): Issue {
  return {
    level: severity === 'error' ? 'error' : 'note',
    message: count ? `${message} (${count} times)` : message,
    ...(line ? { line } : {}),
    // The rest of the line is drawn, so it is not a mistake.
    ...(code === 'DIAGRAM_CHANGED' || code === 'DIAGRAM_UNSUPPORTED'
      ? { isDetail: true }
      : {})
  }
}
