import type { GraphEdge } from '@graphspotlight/core'
import type { ExplorationItem } from './exploration.js'

interface EdgeName {
  readonly label: string
  readonly title: string
}

interface Candidate extends EdgeName {
  readonly id: string
  readonly context: string
}

const spokenText = (text: string) => text.trim().replace(/\s+/g, ' ')
const edgeLabel = ({ label, source, target, id, directed }: GraphEdge) =>
  label ?? `${source} ${directed ? '→' : '—'} ${target} (${id})`

// Reserve the encoding prefix and the delimiters of the final ID suffix.
function edgeId(id: string, counts: ReadonlyMap<string, number>) {
  const normalized = spokenText(id)
  const prefix = 'Unicode code points '
  if (
    normalized &&
    !normalized.startsWith(prefix) &&
    !normalized.includes('[') &&
    !normalized.includes(']') &&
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

function countNames(values: Iterable<string>) {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return counts
}

function disambiguate(
  candidates: readonly Candidate[],
  ids: ReadonlyMap<string, number>
): Map<string, EdgeName> {
  const counts = countNames(candidates.map(({ title }) => spokenText(title)))
  const names = new Map<string, EdgeName>()
  for (const { id, label, context, title } of candidates) {
    // A compact origin label can keep its name when a constructed name matches it.
    if (title === label) continue
    let unique = title
    if (counts.get(spokenText(title))! > 1) {
      // Final suffixes have distinct IDs and cannot contain their delimiters.
      // Only the original candidates can occupy these names.
      const suffix = ` [edge ID ${edgeId(id, ids)}]`
      unique = context + suffix
      for (let attempt = 2; counts.has(spokenText(unique)); attempt++)
        unique = `${context} (${attempt})${suffix}`
    }
    names.set(id, { label, title: unique })
  }
  return names
}

export function edgeNames(edges: readonly GraphEdge[]): Map<string, EdgeName> {
  const groups = new Map<string, GraphEdge[]>()
  const candidates: Candidate[] = []
  const ids = countNames(edges.map(({ key }) => spokenText(key)))
  for (const edge of edges) {
    const label = spokenText(edgeLabel(edge))
    const group = groups.get(label)
    if (group) group.push(edge)
    else groups.set(label, [edge])
  }
  for (const group of groups.values()) {
    if (group.length === 1) {
      const edge = group[0]!
      const label = edgeLabel(edge)
      candidates.push({ id: edge.key, label, title: label, context: label })
      continue
    }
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
    for (const [index, edge] of group.entries()) {
      const route = routes[index]!
      const label = edgeLabel(edge)
      const context = `${label}, ${route}`
      const title =
        counts.get(route) === 1
          ? context
          : `${context}, edge ID ${edgeId(edge.key, ids)}`
      candidates.push({ id: edge.key, label, context, title })
    }
  }
  return disambiguate(candidates, ids)
}

// Structural controllers without a source can qualify repeated matches by ID.
export function resultEdgeNames(
  items: readonly ExplorationItem[]
): Map<string, EdgeName> {
  const edges = items.flatMap(({ label, target }) =>
    target.type === 'edge' ? [{ label, id: String(target.edgeId) }] : []
  )
  const counts = countNames(edges.map(({ label }) => spokenText(label)))
  const ids = countNames(edges.map(({ id }) => spokenText(id)))
  return disambiguate(
    edges.map(({ label, id }) => ({
      id,
      label,
      context: label,
      title:
        counts.get(spokenText(label))! > 1
          ? `${label}, edge ID ${edgeId(id, ids)}`
          : label
    })),
    ids
  )
}
