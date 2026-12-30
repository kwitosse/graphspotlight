import { describe, expect, it } from 'vitest'

import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import * as layouts from '@graphspotlight/layouts'

/** Links from `parent` to each other node, by the number of the node. */
const graph = (count: number, parents: (id: number) => number[]): RawGraph => ({
  nodes: Array.from({ length: count }, (_, id) => ({ id })),
  edges: Array.from({ length: count }, (_, id) => id).flatMap((target) =>
    parents(target).map((source) => ({ source, target }))
  )
})
const shapes: Record<string, (count: number) => RawGraph> = {
  star: (count) => graph(count, (id) => (id > 0 ? [0] : [])),
  'two hubs with the same neighbors': (count) =>
    graph(count, (id) => (id > 1 ? [0, 1] : [])),
  chain: (count) => graph(count, (id) => (id > 0 ? [id - 1] : []))
}

/** How many nodes lie less than a hundredth of a unit from another one. */
async function shared(layout: layouts.GraphLayout, raw: RawGraph) {
  const snapshot = createGraphStore(raw).snapshot()
  const { positions } = await layout.run(snapshot, {
    signal: new AbortController().signal,
    onProgress() {},
    now: () => performance.now()
  } as never)
  const places = positions.map(
    ({ position: { x, y } }) => `${x.toFixed(2)} ${y.toFixed(2)}`
  )
  expect(places).toHaveLength(raw.nodes.length)
  return places.length - new Set(places).size
}

const ready = {
  circular: layouts.createCircularLayout,
  concentric: layouts.createConcentricLayout,
  force: layouts.createForceLayout,
  'force atlas': layouts.createForceAtlasLayout,
  grid: layouts.createGridLayout,
  hierarchical: layouts.createHierarchicalLayout,
  organic: layouts.createOrganicLayout,
  radial: layouts.createRadialLayout,
  stress: layouts.createStressLayout,
  auto: layouts.createAutoLayout
}

describe.each(Object.keys(shapes))('a %s', (shape) => {
  it.each(Object.entries(ready))(
    'gets a place of its own for each node from the %s layout',
    async (_name, create) => {
      expect(await shared(create(), shapes[shape](300))).toBe(0)
    }
  )

  // The force layout takes another way from 5,000 nodes on.
  it('gets them from the force layout with 6,000 nodes too', async () => {
    expect(await shared(layouts.createForceLayout(), shapes[shape](6000))).toBe(
      0
    )
  })
})
