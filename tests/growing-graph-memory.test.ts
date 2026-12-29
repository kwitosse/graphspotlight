import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import type {
  RenderEdge,
  RenderNode,
  RenderSnapshot
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'
import { growIndexes } from '../packages/renderer/src/grown-records.js'
import { prepareRecords } from '../packages/renderer/src/immutable-snapshot.js'
import {
  createLabelWeights,
  edgeCounts
} from '../packages/renderer/src/label-order.js'
import { placeMaps } from '../packages/renderer/src/record-changes.js'

setFlagsFromString('--expose-gc')
const collectGarbage = runInNewContext('gc') as () => void

it('counts edges of new nodes without keeping the graphs before', async () => {
  const graphOf = (count: number) => {
    const nodes = Array.from({ length: count }, (_, i) => ({ key: `n${i}` }))
    const edges = nodes.slice(1).map((node, i) => ({
      sourceKey: `n${i % 3}`,
      targetKey: node.key
    }))
    prepareRecords(edges)
    return {
      nodes: nodes as unknown as RenderNode[],
      edges: edges as unknown as RenderEdge[]
    }
  }
  let graph = graphOf(300)
  placeMaps.set(
    graph.nodes,
    new Map(graph.nodes.map(({ key }, place) => [key, place]))
  )
  createLabelWeights(graph.nodes, graph.edges)
  const old: WeakRef<object>[] = []
  for (let count = 301; count <= 330; count++) {
    const next = graphOf(count)
    growIndexes(graph, next)
    graph = next
    old.push(new WeakRef(graph.edges), new WeakRef(edgeCounts.get(next.edges)!))
    // A reference stays valid until the current task ends.
    await new Promise((resolve) => setTimeout(resolve))
  }
  expect(edgeCounts.get(graph.edges)!.get('n0')).toBe(110)
  expect(edgeCounts.get(graph.edges)!.get('n329')).toBe(1)
  collectGarbage()
  expect(old.filter((part) => part.deref()).length).toBeLessThan(8)
})

it('forgets old frames while the oldest nodes leave the graph', async () => {
  await loadLargeGraphTools()
  let latest: RenderSnapshot | undefined
  const nodeOf = (index: number) => ({
    id: `n${index}`,
    label: `Node ${index}`,
    position: { x: (index % 40) * 20, y: Math.floor(index / 40) * 20 }
  })
  const engine = createGraphEngine({
    graph: {
      nodes: Array.from({ length: 400 }, (_, index) => nodeOf(index)),
      edges: Array.from({ length: 390 }, (_, index) => ({
        id: `e${index}`,
        source: `n${index}`,
        target: `n${index + 10}`
      }))
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => void (latest = snapshot),
      pick: () => null
    }
  })
  engine.mount({} as HTMLElement)
  engine.render()
  const old: WeakRef<object>[] = []
  for (let index = 400; index < 440; index++) {
    engine.store.applyBatch([
      { type: 'remove-node', id: `n${index - 400}` },
      { type: 'add-node', node: nodeOf(index) },
      {
        type: 'add-edge',
        edge: { id: `e${index}`, source: `n${index}`, target: `n${index - 9}` }
      }
    ])
    engine.render()
    old.push(new WeakRef(latest!.nodes), new WeakRef(latest!.edges))
    await new Promise((resolve) => setTimeout(resolve))
  }
  expect(latest!.nodes).toHaveLength(400)
  collectGarbage()
  expect(old.filter((part) => part.deref()).length).toBeLessThan(16)
  engine.destroy()
})
