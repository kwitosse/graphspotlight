/**
 * Long work must not stop the page. Machines differ too much for a limit in
 * milliseconds, so these tests compare the longest block with the time that the
 * same work takes in one go.
 */
import {
  createOverviewGroups,
  createOverviewGroupsInSlices
} from '@graphspotlight/analytics'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

function createGraph(nodeCount: number, reach: number): GraphSnapshot {
  let state = 7
  const random = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
  const nodes = Array.from({ length: nodeCount }, (_, id) => ({ id }))
  const edges = nodes.slice(1).flatMap(({ id }) =>
    Array.from({ length: random() < 0.4 ? 2 : 1 }, () => ({
      source: Math.max(0, id - 1 - Math.floor(random() * reach)),
      target: id,
      directed: true
    }))
  )
  return createGraphStore({ nodes, edges }).snapshot()
}

/** The longest time in which nothing else could run. */
async function longestBlock(work: () => Promise<unknown>): Promise<number> {
  const { port1, port2 } = new MessageChannel()
  let longest = 0
  let last = performance.now()
  const look = () => {
    longest = Math.max(longest, performance.now() - last)
    last = performance.now()
  }
  port1.onmessage = () => {
    look()
    port2.postMessage(null)
  }
  port2.postMessage(null)
  await work()
  look()
  port1.close()
  return longest
}

/** Other tests can stop this one for a while, so the best of a few tries counts. */
async function expectShortBlocks(
  inOneGo: () => unknown,
  inSlices: () => Promise<unknown>
): Promise<void> {
  // The first run also compiles the code.
  inOneGo()
  let smallest = Infinity
  for (let tries = 0; tries < 5 && smallest > 0.2; tries += 1) {
    const start = performance.now()
    inOneGo()
    const whole = performance.now() - start
    smallest = Math.min(smallest, (await longestBlock(inSlices)) / whole)
  }
  expect(smallest).toBeLessThan(0.2)
}

describe('long work in short slices', () => {
  it('arranges 1,000 nodes in layers without stopping the page', async () => {
    const graph = createGraph(1_000, 60)
    const layout = createHierarchicalLayout()
    await expectShortBlocks(
      () => layout.run(graph),
      () => layout.runInSlices(graph)
    )
  })

  it('does so when the engine runs the layout', async () => {
    const graph = createGraph(1_000, 60)
    const layout = createHierarchicalLayout()
    const engine = createGraphEngine({
      graph: {
        nodes: graph.nodes.map(({ id }) => ({ id })),
        edges: graph.edges.map(({ source, target }) => ({
          source,
          target,
          directed: true
        }))
      }
    })
    await expectShortBlocks(
      () => layout.run(graph),
      () => engine.startLayout(layout).finished
    )
    engine.destroy()
  })

  it('finds overview groups without stopping the page', async () => {
    // A frozen snapshot keeps its topology, so every run gets a new one.
    const graphs = Array.from({ length: 11 }, () => createGraph(20_000, 300))
    let next = 0
    await expectShortBlocks(
      () => createOverviewGroups(graphs[next++]),
      () => createOverviewGroupsInSlices(graphs[next++ % 11])
    )
  })
})
