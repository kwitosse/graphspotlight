import { readFileSync } from 'node:fs'
import {
  parseDot,
  parseMermaid,
  type DiagramResult
} from '@graphspotlight/adapter-diagram'
import { describe, expect, it } from 'vitest'

// The Python package has a reader of its own for the same languages.
// `python/tests/test_diagrams.py` checks it against the same file.
interface Case {
  readonly format: 'mermaid' | 'dot'
  readonly source: string
  readonly expected: unknown
}
const cases: readonly Case[] = JSON.parse(
  readFileSync('python/tests/diagrams.json', 'utf8')
)

const STYLE = 'graphora:style'
const DIRECTIONS = {
  LR: 'right',
  RL: 'left',
  TB: 'down',
  BT: 'up'
} as const

function summary(result: DiagramResult) {
  if (!result.ok) {
    const { line, column, message } = result.issues[0]!
    return { error: `Line ${line}, column ${column}: ${message}` }
  }
  const { graph, groups, direction, title } = result.document
  const byId = new Map(groups.map((group) => [group.id, group]))
  const path = (id: string | undefined): string[] => {
    const group = id === undefined ? undefined : byId.get(id)
    return group ? [...path(group.parentId), group.label] : []
  }
  const owner = new Map(
    groups.flatMap(({ id, nodeIds }) =>
      nodeIds.map((node) => [String(node), id] as const)
    )
  )
  const style = (item: { attributes?: Readonly<Record<string, unknown>> }) =>
    (item.attributes?.[STYLE] ?? {}) as {
      shape?: string
      endMarker?: { shape?: string }
      startMarker?: object
    }
  return {
    direction: direction ? DIRECTIONS[direction] : null,
    title: title ?? null,
    nodes: graph.nodes.map((node) => [
      node.id,
      node.label ?? '',
      style(node).shape ?? null,
      path(owner.get(String(node.id)))
    ]),
    edges: graph.edges!.map((edge) => [
      edge.source,
      edge.target,
      Boolean(edge.directed) &&
        (style(edge).endMarker?.shape !== 'none' ||
          Boolean(style(edge).startMarker)),
      edge.label ?? ''
    ])
  }
}

describe('Diagrams for both the JavaScript and the Python reader', () => {
  it.each(cases)('$format $source', ({ format, source, expected }) => {
    expect(
      summary(format === 'dot' ? parseDot(source) : parseMermaid(source))
    ).toEqual(expected)
  })
})
