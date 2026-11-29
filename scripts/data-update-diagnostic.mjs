import { strict as assert } from 'node:assert'
import { registerHooks } from 'node:module'
import { cpus, platform, release } from 'node:os'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { URL } from 'node:url'

import {
  createGraphStore,
  reconcileGraph
} from '../packages/core/dist/index.js'
import { createGraphEngine } from '../packages/engine/dist/index.js'

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === '@graphspotlight/renderer' &&
      context.parentURL?.endsWith('/medium-graph/src/fixture.ts')
    ) {
      return nextResolve(
        new URL('../packages/renderer/dist/index.js', import.meta.url).href,
        context
      )
    }
    return nextResolve(specifier, context)
  }
})
const { createPerformanceGraph } =
  await import('../examples/performance/medium-graph/src/fixture.ts')
hooks.deregister()

const [revision = 'local', only] = process.argv.slice(2)
for (const nodeCount of [180, 1000]) {
  const edgeCount = nodeCount * 1.8
  const seed = 20260910
  const graph = createPerformanceGraph({ nodeCount, edgeCount, seed })
  graph.nodes.forEach((node, index) => {
    node.position = { x: index % 40, y: Math.floor(index / 40) }
  })
  const [first, second] = graph.nodes
  const edge = graph.edges.at(-1)
  const extra = { id: 'extra', position: { x: 2, y: 3 } }
  const link = { id: 'extra-edge', source: first.id, target: extra.id }
  const upstream = {
    nodes: [{ ...first, label: 'changed', attributes: { priority: 1 } }]
  }
  const label = (on) => [
    {
      type: 'update-node-label',
      id: first.id,
      label: on ? 'changed' : first.label
    },
    {
      type: 'update-node-attributes',
      id: first.id,
      mode: 'replace',
      attributes: on ? upstream.nodes[0].attributes : first.attributes
    }
  ]
  const cases = {
    label: (store, on) => store.applyBatch(label(on)),
    position: (store, on) =>
      store.applyBatch([
        {
          type: 'update-node-position',
          id: first.id,
          position: on ? extra.position : first.position
        }
      ]),
    topology: (store, on) =>
      store.applyBatch(
        on
          ? [
              { type: 'add-node', node: extra },
              { type: 'add-edge', edge: link }
            ]
          : [{ type: 'remove-node', id: extra.id }]
      ),
    endpoints: (store, on) =>
      store.applyBatch([
        {
          type: 'update-edge-endpoints',
          id: edge.id,
          source: on ? second.id : edge.source,
          target: edge.target,
          directed: !on
        }
      ]),
    batch: (store, on) =>
      store.applyBatch(
        graph.nodes.slice(0, 100).map((node) => ({
          type: 'update-node-label',
          id: node.id,
          label: on ? 'changed' : node.label
        }))
      ),
    upsert: (store, on) =>
      reconcileGraph(store, on ? upstream : { nodes: [first] }, {
        mode: 'upsert'
      }),
    unchanged: (store) => reconcileGraph(store, graph),
    reload: (store) => store.loadGraph(graph)
  }
  for (const view of ['core', 'filtered', 'grouped']) {
    for (const [workload, updates] of Object.entries(cases)) {
      if (only && only !== `${view}/${workload}`) continue
      const store = createGraphStore(graph)
      const engine = view === 'core' ? null : createGraphEngine({ store })
      const filters = [
        {
          id: 'clusters',
          kind: 'node-filter',
          predicate: (node) => node.data?.cluster !== 5
        }
      ]
      const groups =
        view === 'grouped'
          ? {
              groups: [
                {
                  id: 'cluster-2',
                  nodeIds: graph.nodes
                    .filter((node) => node.data.cluster === 2)
                    .map((node) => node.id)
                }
              ],
              collapsedGroupIds: ['cluster-2']
            }
          : undefined
      if (engine)
        assert.equal(engine.setViewConfiguration(filters, groups).ok, true)
      const before = store.snapshot()
      const previousVisible = engine?.viewSnapshot()
      let changed = 0
      store.on('graph:changed', () => {
        changed++
      })
      const samples = []
      for (let pair = -10; pair < 25; pair += 1) {
        const cpu = process.cpuUsage()
        const started = performance.now()
        updates(store, true)
        updates(store, false)
        const elapsedMs = performance.now() - started
        const usage = process.cpuUsage(cpu)
        if (pair >= 0)
          samples.push({ elapsedMs, cpuUs: usage.user + usage.system })
      }
      const after = store.snapshot()
      const visible = engine?.viewSnapshot()
      assert.deepEqual(after.nodes, before.nodes)
      assert.deepEqual(after.edges, before.edges)
      assert.equal(changed, workload === 'unchanged' ? 0 : 70)
      assert.equal(visible?.nodes.length, previousVisible?.nodes.length)
      assert.equal(visible?.edges.length, previousVisible?.edges.length)
      engine?.destroy()
      process.stdout.write(
        JSON.stringify({
          revision,
          node: process.version,
          os: platform(),
          release: release(),
          cpu: cpus()[0]?.model,
          seed,
          nodeCount,
          edgeCount,
          view,
          workload,
          visibleNodes: visible?.nodes.length,
          visibleEdges: visible?.edges.length,
          changed,
          peakRssKiB: process.resourceUsage().maxRSS,
          samples
        }) + '\n'
      )
    }
  }
}
