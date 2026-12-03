import type { GraphEdge } from '@graphspotlight/core'
import type { ExplorationItem } from './exploration.js'

interface EdgeName {
  readonly label: string
  readonly qualifier: string
}

const spokenText = (text: string) => text.trim().replace(/\s+/g, ' ')
const edgeLabel = ({ label, source, target, id, directed }: GraphEdge) =>
  label ?? `${source} ${directed ? '→' : '—'} ${target} (${id})`

// Reserve a prefix for IDs that would collide after accessible name normalization.
function edgeId(id: string, counts: ReadonlyMap<string, number>) {
  const normalized = spokenText(id)
  const prefix = 'Unicode code points '
  if (
    normalized &&
    !normalized.startsWith(prefix) &&
    counts.get(normalized) === 1
  )
    return id
  const codePoints =
    Array.from(
      id,
      (char) =>
        `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`
    ).join(' ') || 'no characters'
  return prefix + codePoints
}

export function edgeNames(edges: readonly GraphEdge[]): Map<string, EdgeName> {
  const groups = new Map<string, GraphEdge[]>()
  for (const edge of edges) {
    const label = spokenText(edgeLabel(edge))
    const group = groups.get(label)
    if (group) group.push(edge)
    else groups.set(label, [edge])
  }
  const names = new Map<string, EdgeName>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const routes = group.map((edge) => {
      const [source, target] = [String(edge.source), String(edge.target)]
      const [first, second] = edge.directed
        ? [source, target]
        : [source, target].sort()
      return spokenText(
        edge.directed
          ? `from ${first} to ${second}`
          : `between ${first} and ${second}`
      )
    })
    const counts = countNames(routes)
    const ids = countNames(group.map((edge) => spokenText(String(edge.id))))
    for (const [index, edge] of group.entries()) {
      const route = routes[index]!
      names.set(edge.key, {
        label: edgeLabel(edge),
        qualifier:
          counts.get(route) === 1
            ? route
            : `${route}, edge ID ${edgeId(String(edge.id), ids)}`
      })
    }
  }
  return names
}

function countNames(values: Iterable<string>) {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return counts
}

// Structural controllers without a source can qualify repeated matches by ID.
export function resultEdgeNames(
  items: readonly ExplorationItem[]
): Map<string, EdgeName> {
  const edges = items.flatMap(({ label, target }) =>
    target.type === 'edge' ? [{ label, id: String(target.edgeId) }] : []
  )
  const counts = countNames(edges.map((item) => spokenText(item.label)))
  const ids = countNames(edges.map(({ id }) => spokenText(id)))
  const names = new Map<string, EdgeName>()
  for (const { label, id } of edges)
    if (counts.get(spokenText(label))! > 1) {
      names.set(id, { label, qualifier: `edge ID ${edgeId(id, ids)}` })
    }
  return names
}
