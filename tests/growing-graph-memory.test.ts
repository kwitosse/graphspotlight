import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'
import type { RenderEdge, RenderNode } from '@graphspotlight/renderer'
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
