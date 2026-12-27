import { describe, expect, it } from 'vitest'

import { createGraphEngine } from '@graphspotlight/engine'

/** Four groups with many edges inside and a few between them. */
function createEngine(nodeCount: number) {
  const nodes = Array.from({ length: nodeCount }, (_, id) => ({
    id,
    position: { x: id % 100, y: Math.floor(id / 100) }
  }))
  const engine = createGraphEngine({
    graph: {
      nodes,
      edges: Array.from({ length: nodeCount * 2 }, (_, index) => ({
        id: `e${String(index)}`,
        source: index % nodeCount,
        target:
          (index + (index % 20 === 0 ? 1 : 4 * (1 + (index % 97)))) % nodeCount
      }))
    }
  })
  const groups = [0, 1, 2, 3].map((group) => ({
    id: `g${String(group)}`,
    nodeIds: nodes.filter(({ id }) => id % 4 === group).map(({ id }) => id)
  }))
  return { engine, groups }
}

/** The fastest of several rounds, which leaves out pauses of the machine. */
function fastestToggle(nodeCount: number): number {
  const { engine, groups } = createEngine(nodeCount)
  const all = groups.map(({ id }) => id)
  let fastest = Infinity
  for (let round = 0; round < 6; round += 1) {
    const start = performance.now()
    engine.setViewGroups({
      groups,
      collapsedGroupIds: round % 2 === 0 ? all : all.slice(1)
    })
    fastest = Math.min(fastest, performance.now() - start)
  }
  expect(engine.viewSnapshot().nodes.length).toBe(3 + nodeCount / 4)
  engine.destroy()
  return fastest
}

describe('cost of opening and closing groups', () => {
  // 20 times the graph once cost about 400 times as much, because every edge
  // inside a closed group was compared with all others. The limit leaves room
  // for slower memory access in the large graph and for a busy machine.
  it('grows with the graph, not with its square', () => {
    const small = Math.max(fastestToggle(2_000), 0.5)
    expect(fastestToggle(40_000)).toBeLessThan(small * 100)
  })
})
