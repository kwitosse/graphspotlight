import { traverseNeighborhood } from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/renderer'

type Resources = Record<
  string,
  { name: string; resource_type: string; attached_node?: string | null }
>
export interface Manifest {
  nodes: Resources
  sources: Resources
  exposures: Resources
  parent_map: Record<string, string[]>
}
export interface RunResults {
  results: { unique_id: string; status: string; execution_time: number }[]
}
export interface Item {
  title: string
  kind: string
  state: '' | 'ok' | 'slow' | 'skipped' | 'failed'
  failedTests: string[]
}
export type Lineage = Required<RawGraph<Item>>

const KINDS = ['source', 'seed', 'model', 'snapshot', 'exposure']
const BAD = ['error', 'fail', 'runtime error', 'partial success']
const SLOW_SECONDS = 2

export function buildLineage(manifest: Manifest, run: RunResults): Lineage {
  const { nodes, sources, exposures, parent_map: parents } = manifest
  const all = Object.entries({ ...nodes, ...sources, ...exposures })
  const results = new Map(run.results.map((r) => [r.unique_id, r]))
  const isBad = (id: string) => BAD.includes(results.get(id)?.status ?? '')
  const badTests = all.filter(
    ([id, { resource_type }]) => resource_type === 'test' && isBad(id)
  )

  const items = new Map<string, Item>()
  for (const [id, { resource_type: kind }] of all) {
    if (!KINDS.includes(kind)) continue
    const failedTests = badTests
      .filter(([testId, { attached_node }]) =>
        attached_node ? attached_node === id : parents[testId]?.includes(id)
      )
      .map(([, test]) => test.name)
    const { status = '', execution_time = 0 } = results.get(id) ?? {}
    let state: Item['state'] = ''
    if (isBad(id) || failedTests.length > 0) state = 'failed'
    else if (status === 'skipped') state = 'skipped'
    else if (status === 'success')
      state = execution_time > SLOW_SECONDS ? 'slow' : 'ok'
    // "model.shop.orders.v2" becomes "orders.v2".
    const title = id.split('.').slice(2).join('.')
    items.set(id, { title, kind, state, failedTests })
  }

  return {
    nodes: [...items].map(([id, data]) => {
      const width = Math.max(150, data.title.length * 8 + 32)
      const size = { width, height: 48 }
      return { id, data, attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size } }
    }),
    edges: [...items.keys()].flatMap((target) =>
      (parents[target] ?? [])
        .filter((source) => items.has(source))
        .map((source) => {
          return { id: `${source}->${target}`, source, target, directed: true }
        })
    )
  }
}

/** Everything before ('in') or after ('out') an item, nearest first. */
export function trace(lineage: Lineage, id: string, direction: 'in' | 'out') {
  const snapshot = createGraphStore(lineage).snapshot()
  const { visits } = traverseNeighborhood(snapshot, id, {
    direction,
    maxDepth: snapshot.nodes.length,
    maxNodes: snapshot.nodes.length + 1,
    maxEdgeVisits: snapshot.edges.length
  })
  return visits.slice(1).map((visit) => String(visit.nodeId))
}
