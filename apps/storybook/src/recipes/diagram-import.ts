import {
  parseDot,
  parseMermaid,
  type DiagramDirection,
  type DiagramDocument,
  type DiagramFailure,
  type DiagramGroup,
  type DiagramIssue,
  type DiagramIssueCode,
  type DiagramOptions,
  type DiagramResult,
  type DiagramValues,
  type MermaidOptions
} from '@graphspotlight/adapter-diagram'

export const samples = {
  mermaid: `flowchart LR
  subgraph shop [Shop]
    web[Web shop] -->|places| orders[(Orders)]
    app([Mobile app]) --> orders
  end
  subgraph warehouse [Warehouse]
    orders -.->|every hour| pack{In stock?}
    pack -->|yes| ship[Ship]
  end
  click web "https://example.com" "Open the shop"
  classDef late fill:#ffe9b8,stroke:#b7791f
  class pack late`,
  dot: `digraph backup {
  rankdir=LR
  label="Nightly backup"
  subgraph cluster_site {
    label="Office"
    files [shape=box, owner="Mara"]
    mail  [shape=box, owner="Jonas"]
  }
  store [label="Backup store", shape=octagon,
         style=filled, fillcolor="#c9f0de", color="#0f766e"]
  { files mail } -> store [style=dashed, label="copy"]
}`
}
export type DiagramFormat = keyof typeof samples

const limits: DiagramOptions = {
  maxCharacters: 20_000,
  maxNodes: 200,
  maxEdges: 400,
  maxIssues: 20
}
/** Lines with a mistake are left out while someone types. */
const whileTyping: MermaidOptions = { ...limits, skipInvalidStatements: true }

export function openDiagram(format: DiagramFormat, text: string) {
  const result: DiagramResult =
    format === 'dot' ? parseDot(text, limits) : parseMermaid(text, whileTyping)
  if (!result.ok)
    return {
      opened: result.ok,
      document: null,
      notes: describe(result.issues, result.issuesTruncated)
    }
  const document: DiagramDocument = result.document
  const direction: DiagramDirection = document.direction ?? 'TB'
  return {
    opened: result.ok,
    document: {
      title: document.title ?? 'Diagram',
      graph: document.graph,
      groups: document.groups,
      groupNames: document.groups.map(describeGroup),
      direction,
      groupDirections: document.groupDirections,
      /** Where the text mentions something, to jump there from the graph. */
      lineOfNode: (id: string) => document.lines.nodes.get(id)?.[0],
      lineOfEdge: (id: string) => document.lines.edges.get(id)
    },
    notes: describe(result.issues, result.issuesTruncated)
  }
}

function describeGroup(group: DiagramGroup) {
  const place = group.parentId ? ` in ${group.parentId}` : ''
  const colored = group.attributes ? ', with its own colors' : ''
  return `${group.label || group.id}${place}: ${group.nodeIds.length} nodes${colored}`
}

/** Own values from the file, for example `owner` in a DOT file. */
export const describeValues = (values: DiagramValues = {}) =>
  Object.entries(values)
    .map(([name, value]) => `${name}: ${value}`)
    .join(', ')

const headings: Partial<Record<DiagramIssueCode, string>> = {
  DIAGRAM_SYNTAX: 'Mistake',
  DIAGRAM_CHANGED: 'Looks different',
  DIAGRAM_UNSUPPORTED: 'Not shown'
}

function describe(
  issues: DiagramFailure['issues'],
  truncated: DiagramFailure['issuesTruncated']
): string[] {
  const notes = issues.map((issue: DiagramIssue) => {
    const heading =
      issue.severity === 'error' ? 'Mistake' : (headings[issue.code] ?? 'Note')
    const place = issue.line
      ? `, line ${issue.line}${issue.column ? `, column ${issue.column}` : ''}`
      : ''
    const times = issue.count ? ` (${issue.count} times)` : ''
    return `${heading}${place}: ${issue.message}${times}`
  })
  return truncated ? [...notes, 'There are more notes.'] : notes
}
