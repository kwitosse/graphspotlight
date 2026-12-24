import {
  estimateBetweenness,
  optimizeModularity
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import type { Fields, Parsed } from './parse'
import { countConnections } from './presentation'
import { FOUND, GROUPS, ROUTES, type Settings } from './settings'

/**
 * Writes what the graph itself tells into the data of the nodes, so that the
 * legend, the details and the copied code treat it like any other field.
 */
export function withAnalysis(parsed: Parsed, settings: Settings): Parsed {
  const wantsGroups = settings.colorBy === GROUPS
  const wantsRoutes = settings.sizeBy === ROUTES
  if (parsed.edges.length === 0 || (!wantsGroups && !wantsRoutes)) return parsed
  const snapshot = createGraphStore({
    nodes: parsed.nodes.map(({ id }) => ({ id })),
    edges: parsed.edges.map(({ id, source, target, directed }) => ({
      id,
      source,
      target,
      directed
    }))
  }).snapshot()
  const found = new Map<string, Fields>(parsed.nodes.map(({ id }) => [id, {}]))

  if (wantsGroups) {
    const connections = countConnections(parsed.edges)
    const labels = new Map(parsed.nodes.map(({ id, label }) => [id, label]))
    const names = new Set<string>()
    for (const { nodeIds } of optimizeModularity(snapshot, {
      projection: 'undirected'
    }).communities) {
      if (nodeIds.length < 2) continue
      const ids = nodeIds.map(String)
      const center = ids.reduce((best, id) =>
        (connections.get(id) ?? 0) > (connections.get(best) ?? 0) ? id : best
      )
      const name = `Around ${labels.get(center) ?? center}`
      let unique = name
      for (let copy = 2; names.has(unique); copy++) unique = `${name} (${copy})`
      names.add(unique)
      for (const id of ids) found.get(id)![FOUND[GROUPS]] = unique
    }
  }
  if (wantsRoutes)
    for (const { nodeId, betweenness } of estimateBetweenness(snapshot, {
      // Arrows often only say who wrote the connection down.
      direction: 'both',
      samples: 1000
    }).scores)
      found.get(String(nodeId))![FOUND[ROUTES]] =
        Math.round(betweenness * 1000) / 10

  return {
    ...parsed,
    nodes: parsed.nodes.map((node) => ({
      ...node,
      data: { ...node.data, ...found.get(node.id) }
    }))
  }
}
