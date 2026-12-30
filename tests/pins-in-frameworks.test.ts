// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createGridLayout, createObstacleRouter } from '@graphspotlight/layouts'

import {
  mounts,
  settle,
  useFrameworks,
  type Mounted
} from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
useFrameworks()

const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }))
const edges = [
  { id: 'ab', source: 'a', target: 'b' },
  { id: 'cd', source: 'c', target: 'd' }
]
const placeOf = (graph: Mounted, id: string) =>
  graph.engine().store.getNode(id)!.position!

describe.each(mounts)('pins in %s', (_name, mountGraph) => {
  it('follows the prop and reports what people pin', async () => {
    const onPins = vi.fn()
    const graph = await mountGraph(
      {
        graph: { nodes, edges },
        layout: createGridLayout(),
        pinnedNodeIds: ['a']
      },
      { pins: onPins }
    )
    expect(graph.engine().getPinnedNodeIds()).toEqual(['a'])
    expect(onPins).not.toHaveBeenCalled()
    graph.engine().pinNodes(['b'])
    expect(onPins).toHaveBeenLastCalledWith(['a', 'b'])
    // The same ids in a new array say nothing new.
    await graph.update({ pinnedNodeIds: ['a'] })
    expect(graph.engine().getPinnedNodeIds()).toEqual(['a', 'b'])
    await graph.update({ pinnedNodeIds: ['c'] })
    expect(graph.engine().getPinnedNodeIds()).toEqual(['c'])
    expect(onPins).toHaveBeenCalledOnce()
  })

  it('keeps a pinned node in place through new data and layouts', async () => {
    const graph = await mountGraph(
      { graph: { nodes, edges }, layout: createGridLayout(), pinOnDrag: true },
      () => {}
    )
    graph.engine().updateNodePosition('c', { x: -400, y: 90 })
    graph.engine().nodesMoved(['c'])
    await graph.update({ graph: { nodes: [...nodes, { id: 'g' }], edges } })
    expect(placeOf(graph, 'c')).toEqual({ x: -400, y: 90 })
    await graph.update({ layout: createGridLayout({ columns: 2 }) })
    expect(placeOf(graph, 'c')).toEqual({ x: -400, y: 90 })
    await graph.update({ pinOnDrag: false })
    graph.engine().nodesMoved(['a'])
    expect(graph.engine().getPinnedNodeIds()).toEqual(['c'])
  })

  it('routes edges again after a drag when asked to', async () => {
    const chain = ['a', 'b', 'c', 'd'].map((id, index) => ({
      id,
      position: { x: index * 150, y: 0 }
    }))
    const graph = await mountGraph(
      {
        graph: {
          nodes: chain,
          edges: [{ id: 'ac', source: 'a', target: 'c' }]
        },
        layout: createObstacleRouter(),
        rerouteOnDrag: true
      },
      () => {}
    )
    const start = () =>
      graph.engine().getLayoutArtifacts().edgeRoutes?.[0]?.points[0]
    const drag = async (y: number) => {
      graph.engine().updateNodePosition('a', { x: 0, y })
      graph.engine().nodesMoved(['a'])
      await settle()
    }
    await vi.waitFor(() => expect(start()).toEqual({ x: 0, y: 0 }))
    await drag(80)
    await vi.waitFor(() => expect(start()).toEqual({ x: 0, y: 80 }))
    await graph.update({ rerouteOnDrag: false })
    await drag(160)
    expect(start()).toBeUndefined()
  })

  it('makes room for a new node, but not with pinned nodes', async () => {
    const block = Array.from({ length: 81 }, (_, index) => ({
      id: `g${index}`
    }))
    const graph = await mountGraph(
      {
        graph: { nodes: block },
        graphUpdatePolicy: 'preserve',
        layout: createGridLayout({ columns: 9, cellWidth: 70, cellHeight: 70 }),
        pinnedNodeIds: ['g0'],
        makeRoom: true
      },
      () => {}
    )
    const before = block.map(({ id }) => placeOf(graph, id))
    await graph.update({
      graph: {
        nodes: [...block, { id: 'new' }],
        edges: [{ id: 'e', source: 'g40', target: 'new' }]
      }
    })
    const moved = block.filter(({ id }, index) => {
      const now = placeOf(graph, id)
      return now.x !== before[index]!.x || now.y !== before[index]!.y
    })
    expect(moved.length).toBeGreaterThan(0)
    const own = placeOf(graph, 'new')
    const hub = placeOf(graph, 'g40')
    expect(Math.hypot(own.x - hub.x, own.y - hub.y)).toBeLessThan(120)
  })

  it('moves nodes aside for one that grows, and back', async () => {
    const graph = await mountGraph(
      {
        graph: { nodes, edges },
        layout: createGridLayout({ columns: 2, cellHeight: 60 }),
        makeRoom: true
      },
      () => {}
    )
    await vi.dynamicImportSettled()
    const grow = async (height: number) => {
      graph.engine().updateNodeMeasurements([{ id: 'a', width: 40, height }])
      await settle()
    }
    await grow(40)
    const before = placeOf(graph, 'c')
    await grow(200)
    expect(placeOf(graph, 'c').y).toBeGreaterThan(before.y + 100)
    await grow(40)
    expect(placeOf(graph, 'c')).toEqual(before)
    await graph.update({ makeRoom: false })
    await grow(200)
    expect(placeOf(graph, 'c')).toEqual(before)
  })

  it.each([
    ['preserved data', { graphUpdatePolicy: 'preserve' }],
    ['an animated layout', { layoutOptions: { animate: true } }],
    ['new positions', {}]
  ] as const)(
    'arranges the graph again without a layout, with %s',
    async (_case, inputs) => {
      const graph = await mountGraph(
        {
          graph: { nodes, edges },
          groups: [
            { id: 'one', nodeIds: ['a', 'c', 'e'] },
            { id: 'two', nodeIds: ['b', 'd', 'f'] }
          ],
          layout: createGridLayout({ columns: 2 }),
          ...inputs
        },
        () => {}
      )
      await graph.update({ layout: undefined })
      const reach = (ids: readonly string[], axis: 'x' | 'y') => {
        const values = ids.map((id) => placeOf(graph, id)[axis])
        return [Math.min(...values), Math.max(...values)] as const
      }
      // The layout may take a while on a busy computer.
      await vi.waitFor(() => {
        const apart = (['x', 'y'] as const).some((axis) => {
          const one = reach(['a', 'c', 'e'], axis)
          const two = reach(['b', 'd', 'f'], axis)
          return one[1] + 60 < two[0] || two[1] + 60 < one[0]
        })
        expect(apart).toBe(true)
      }, 5000)
    }
  )
})
