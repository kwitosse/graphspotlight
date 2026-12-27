// Loading and changing the data model, without drawing. `library` is
// graphspotlight or graphology.

import process from 'node:process'

import { createLoadGraph } from '../graphs.mjs'
import { measure, summarize } from '../timing.mjs'

/** Removed nodes lie behind those the other operations use. */
const removalStart = (nodes) => Math.min(500, nodes / 2 - 1)

const adapters = {
  async graphspotlight() {
    const { createGraphStore } = await import('./library.mjs')
    return {
      input: ({ nodes, edges }) => ({
        nodes: nodes.map(({ id, x, y }) => ({
          id,
          position: { x, y },
          attributes: { weight: 1 }
        })),
        edges
      }),
      load: (input) => createGraphStore(input),
      operations: {
        read: (store, i) => store.getNode(`n${i}`).position.x,
        neighbors: (store, i) => store.getNeighbors(`n${i}`).length,
        move: (store, i) =>
          store.updateNodePosition(`n${i}`, { x: i, y: i + 0.5 }),
        attribute: (store, i) =>
          store.updateNodeAttributes(`n${i}`, { weight: i }),
        'add-node': (store, i) => store.addNode({ id: `new${i}` }),
        'add-edge': (store, i) =>
          store.addEdge({ id: `newe${i}`, source: `n${i}`, target: 'n1' }),
        'remove-edge': (store, i) => store.removeEdge(`e${i}`),
        'remove-node': (store, i, nodes) =>
          store.removeNode(`n${i + removalStart(nodes)}`)
      },
      batch: (store, ids) =>
        store.applyBatch(
          ids.map((i) => ({
            type: 'update-node-attributes',
            id: `n${i}`,
            attributes: { weight: i }
          }))
        )
    }
  },
  async graphology() {
    const { default: Graph } = await import('graphology')
    return {
      input: (graph) => graph,
      load({ nodes, edges }) {
        const graph = new Graph({ multi: true })
        for (const { id, x, y } of nodes) graph.addNode(id, { x, y, weight: 1 })
        for (const { id, source, target } of edges)
          graph.addEdgeWithKey(id, source, target)
        return graph
      },
      operations: {
        read: (graph, i) => graph.getNodeAttribute(`n${i}`, 'x'),
        neighbors: (graph, i) => graph.neighbors(`n${i}`).length,
        move: (graph, i) =>
          graph.mergeNodeAttributes(`n${i}`, { x: i, y: i + 0.5 }),
        attribute: (graph, i) => graph.setNodeAttribute(`n${i}`, 'weight', i),
        'add-node': (graph, i) => graph.addNode(`new${i}`),
        'add-edge': (graph, i) =>
          graph.addEdgeWithKey(`newe${i}`, `n${i}`, 'n1'),
        'remove-edge': (graph, i) => graph.dropEdge(`e${i}`),
        'remove-node': (graph, i, nodes) =>
          graph.dropNode(`n${i + removalStart(nodes)}`)
      },
      batch(graph, ids) {
        for (const i of ids) graph.setNodeAttribute(`n${i}`, 'weight', i)
      }
    }
  }
}

export async function run({ library, nodes, runs, budgetMs }) {
  const adapter = await adapters[library]()
  const input = adapter.input(createLoadGraph(nodes))
  const { timing: load } = await measure(() => adapter.load(input), {
    runs,
    warmup: 2,
    budgetMs
  })
  const { graph, heapMB } = measureHeap(
    () => adapter.load(input),
    // Five graphs with a million nodes need too much memory.
    nodes < 1_000_000 ? 5 : 1
  )

  const ids = Array.from({ length: Math.min(1000, nodes / 4) }, (_, i) => i)
  const { timing: batch } = await measure(() => adapter.batch(graph, ids), {
    runs,
    budgetMs: 5000
  })
  const operations = {}
  for (const [name, operation] of Object.entries(adapter.operations)) {
    // Builds lookups that exist only after a first use.
    operation(graph, 0, nodes)
    operations[name] = eachMicros(operation, graph, nodes, runs * 5)
  }
  return { load, heapMB, operations, batch }
}

/**
 * Memory of one graph. Garbage of earlier work can be freed late and hide a
 * small graph, so this takes the middle of several.
 */
function measureHeap(load, rounds) {
  const graphs = []
  const sizes = []
  for (let round = 0; round < rounds; round++) {
    const before = heapUsed()
    graphs.push(load())
    sizes.push((heapUsed() - before) / 1e6)
  }
  sizes.sort((a, b) => a - b)
  return { graph: graphs[0], heapMB: sizes[rounds >> 1] }
}

function heapUsed() {
  global.gc()
  global.gc()
  return process.memoryUsage().heapUsed
}

/** Microseconds of single calls, each on another item. */
function eachMicros(operation, graph, nodes, count) {
  const samples = []
  const startedAt = performance.now()
  for (let run = 1; run <= Math.min(count, nodes / 4); run++) {
    if (run > 5 && performance.now() - startedAt > 3000) break
    const before = performance.now()
    operation(graph, run * 2, nodes)
    samples.push((performance.now() - before) * 1000)
  }
  const { median, p95, runs } = summarize(samples)
  return { median, p95, runs }
}
