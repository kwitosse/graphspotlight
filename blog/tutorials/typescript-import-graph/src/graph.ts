import { investigateGraph } from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'

export interface Import {
  from: string
  to: string
  typeOnly: boolean
}
export interface ImportGraph {
  files: string[]
  imports: Import[]
}
export interface NodeData {
  files: number
  inCycle: boolean
}
export interface EdgeData {
  typeOnly: boolean
  inCycle: boolean
}

/** All files as a graph, and the closed loops in it. */
export function findCycles(files: string[], imports: Import[]) {
  const all = createGraphStore({
    nodes: files.map((id) => ({ id })),
    edges: imports.map(({ from, to }) => ({
      id: `${from} ${to}`,
      source: from,
      target: to,
      directed: true
    }))
  }).snapshot()
  const result = investigateGraph(all, all, {
    kind: 'cycles',
    scope: 'source',
    cycleEvidence: { maxRoutesPerComponent: 20 }
  })
  const found = result.cycleEvidence
  return {
    // Each route repeats its first file at the end.
    cycles: (found?.routes ?? []).map((route) => route.nodeIds.map(String)),
    complete: !found?.componentLimitReached && !found?.workLimitReached,
    cycleImports: new Set(result.edgeIds.map(String))
  }
}

/** The outermost closed folder around a file, or the file itself. */
export function nodeOf(file: string, open: ReadonlySet<string>): string {
  return foldersOf(file).find((folder) => !open.has(folder)) ?? file
}

/** 'src/jsx/base.ts' is in 'src/' and 'src/jsx/'. */
export function foldersOf(file: string): string[] {
  return [...file.matchAll(/\//g)].map(({ index }) => file.slice(0, index + 1))
}

/** Each name once, the most frequent first. */
export function byFrequency(names: string[]): string[] {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)
}

/** One node per closed folder and per visible file, with their imports merged. */
export function fold(
  files: string[],
  imports: Import[],
  open: ReadonlySet<string>,
  cycleImports: ReadonlySet<string>
): RawGraph<NodeData, EdgeData> {
  const nodes = new Map<string, NodeData>()
  const edges = new Map<string, EdgeData & { from: string; to: string }>()
  for (const file of files) {
    const id = nodeOf(file, open)
    const data = nodes.get(id) ?? { files: 0, inCycle: false }
    nodes.set(id, { ...data, files: data.files + 1 })
  }
  for (const entry of imports) {
    const from = nodeOf(entry.from, open)
    const to = nodeOf(entry.to, open)
    const inCycle = cycleImports.has(`${entry.from} ${entry.to}`)
    if (inCycle) for (const id of [from, to]) nodes.get(id)!.inCycle = true
    if (from === to) continue // Both files are in the same closed folder.
    const id = `${from} ${to}`
    const known = edges.get(id) ?? { typeOnly: true, inCycle: false }
    edges.set(id, {
      from,
      to,
      typeOnly: known.typeOnly && entry.typeOnly,
      inCycle: known.inCycle || inCycle
    })
  }
  return {
    nodes: [...nodes].map(([id, data]) => ({
      id,
      label: shortLabel(id),
      data
    })),
    edges: [...edges].map(([id, { from, to, ...data }]) => ({
      id,
      source: from,
      target: to,
      directed: true,
      data
    }))
  }
}

/** The last two parts: 'src/jsx/' or 'jsx/base.ts'. */
export const shortLabel = (id: string) =>
  /[^/]+\/?[^/]+\/?$/.exec(id)?.[0] ?? id
