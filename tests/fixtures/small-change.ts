import { expect } from 'vitest'
import type { GraphEngine } from '@graphspotlight/engine'

/** Large enough that a small change has to stay cheap. */
export function createLargeGraph() {
  const nodes = Array.from({ length: 300 }, (_, index) => ({
    id: `n${index}`,
    label: `Service ${index}`,
    position: { x: (index % 20) * 90, y: Math.floor(index / 20) * 90 },
    data: { load: index }
  }))
  return {
    nodes,
    edges: nodes.slice(1).map(({ id }, index) => ({
      id: `e${index}`,
      source: `n${index}`,
      target: id
    }))
  }
}

/**
 * Passes a new graph with one other node through a binding and checks that all
 * other records stay the same objects, so that nothing looks at them again.
 */
export async function expectSmallChange(
  engine: GraphEngine,
  graph: ReturnType<typeof createLargeGraph>,
  update: (next: ReturnType<typeof createLargeGraph>) => Promise<void>
): Promise<void> {
  const before = engine.snapshot()
  const nodes = [...graph.nodes]
  nodes[4] = { ...nodes[4]!, data: { load: -1 } }
  await update({ nodes, edges: graph.edges })
  const after = engine.snapshot()
  expect(after.nodes[4]!.data).toEqual({ load: -1 })
  expect(
    after.nodes.filter((node, place) => node !== before.nodes[place])
  ).toEqual([after.nodes[4]])
  expect(after.edges).toBe(before.edges)
}
