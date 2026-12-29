import type { GraphId } from '@graphspotlight/core'

/** Edges that use one line together where they start or where they end. */
export interface SharedLine {
  readonly end: 'source' | 'target'
  /** Those of the same node share a line. Other nodes get one of their own. */
  readonly edges: readonly GraphId[]
}

/**
 * Which edges share a line near a node: all that start there (`'source'`), all
 * that end there (`'target'`), both, or only the edges in these lists.
 */
export type SharedLines = 'source' | 'target' | 'both' | readonly SharedLine[]

/** The lines that an edge shares with others, by a key for each line. */
export interface LineGroups {
  readonly sourceGroup?: string | undefined
  readonly targetGroup?: string | undefined
}

interface Ends {
  readonly id: GraphId
  readonly key: string
  readonly sourceKey: string
  readonly targetKey: string
}

const NAMES: readonly unknown[] = ['source', 'target', 'both']

/** A frozen copy, or an error that names the option of `owner`. */
export function normalizeSharedLines(
  lines: SharedLines | undefined,
  owner: string
): SharedLines | undefined {
  if (lines === undefined || NAMES.includes(lines)) return lines
  if (!Array.isArray(lines))
    throw new TypeError(
      `${owner} sharedLines must be "source", "target", "both" or a list.`
    )
  return Object.freeze(
    (lines as readonly SharedLine[]).map((line) => {
      if (
        (line?.end !== 'source' && line?.end !== 'target') ||
        !Array.isArray(line.edges)
      )
        throw new TypeError(
          `${owner} sharedLines needs an end, "source" or "target", and a list of edges.`
        )
      return Object.freeze({
        end: line.end,
        edges: Object.freeze([...line.edges])
      })
    })
  )
}

/**
 * Finds the lines that at least two of these edges share. Of parallel edges, only
 * the first one takes part.
 */
export function groupEdges(
  edges: readonly Ends[],
  lines: SharedLines | undefined
): ReadonlyMap<string, LineGroups> {
  const groups = new Map<string, LineGroups>()
  if (lines === undefined) return groups
  const lists: readonly { end: 'source' | 'target'; ids?: Set<GraphId> }[] =
    typeof lines === 'string'
      ? (['source', 'target'] as const)
          .filter((end) => lines === end || lines === 'both')
          .map((end) => ({ end }))
      : lines.map(({ end, edges }) => ({ end, ids: new Set(edges) }))
  const taken = { source: new Set<string>(), target: new Set<string>() }
  lists.forEach(({ end, ids }, at) => {
    /** By the shared node and then by the other one. */
    const members = new Map<string, Map<string, Ends>>()
    for (const edge of edges) {
      if (
        edge.sourceKey === edge.targetKey ||
        taken[end].has(edge.key) ||
        (ids && !ids.has(edge.id))
      )
        continue
      taken[end].add(edge.key)
      const node = edge[`${end}Key`]
      const other = end === 'source' ? edge.targetKey : edge.sourceKey
      const list = members.get(node) ?? new Map<string, Ends>()
      members.set(node, list)
      // Two edges with the same way would be one line from end to end.
      if (!list.has(other)) list.set(other, edge)
    }
    for (const [node, list] of members) {
      if (list.size < 2) continue
      const group = JSON.stringify([end, at, node])
      for (const { key } of list.values())
        groups.set(key, { ...groups.get(key), [`${end}Group`]: group })
    }
  })
  return groups
}
