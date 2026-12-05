import { expect, test } from 'vitest'
import {
  createWorkbenchGraph,
  type WorkbenchFixtureShape
} from '../examples/performance/medium-graph/src/fixture'

const cases: [WorkbenchFixtureShape, number][] = [
  ['grid', 112],
  ['tree', 63],
  ['dense-hubs', 128]
]

test.each(cases)(
  '%s fixture has a connected, seeded topology',
  (shape, edgeCount) => {
    const graph = createWorkbenchGraph(shape, 64, 0)
    expect(createWorkbenchGraph(shape, 64, 0)).toEqual(graph)
    expect(createWorkbenchGraph(shape, 64, 8).edges).not.toEqual(graph.edges)
    expect(graph.nodes).toHaveLength(64)
    expect(graph.edges).toHaveLength(edgeCount)
    const reached = new Set([graph.nodes[0].id])
    const neighbors = new Map(
      graph.nodes.map(({ id }) => [id, new Set<typeof id>()])
    )
    for (const { source, target } of graph.edges) {
      expect(source).not.toBe(target)
      neighbors.get(source)!.add(target)
      neighbors.get(target)!.add(source)
    }
    for (const node of reached)
      for (const neighbor of neighbors.get(node)!) reached.add(neighbor)
    expect(reached.size).toBe(64)
  }
)
