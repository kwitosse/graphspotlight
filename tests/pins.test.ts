import type { RawGraphInput } from '@graphspotlight/core'
import {
  captureSavedView,
  createGraphEngine,
  parseSavedView,
  restoreSavedView,
  startInitialLayout,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  createCirclePackLayout,
  createCircularLayout,
  createConcentricLayout,
  createForceLayout,
  createForceSimulation,
  createGridLayout,
  createHierarchicalLayout,
  createIncrementalLayout,
  createMindMapLayout,
  createRadialLayout,
  createStableIncrementalLayout,
  createStressLayout,
  createTreeLayout
} from '@graphspotlight/layouts'
import type { GraphRenderer, RenderNode } from '@graphspotlight/renderer'
import { describe, expect, it } from 'vitest'

const tree = (count = 13): RawGraphInput => ({
  nodes: Array.from({ length: count }, (_, id) => ({ id: `n${id}` })),
  edges: Array.from({ length: count - 1 }, (_, id) => ({
    id: `e${id}`,
    source: `n${Math.floor(id / 3)}`,
    target: `n${id + 1}`
  }))
})

const placed = (count = 13): RawGraphInput => {
  const graph = tree(count)
  return {
    ...graph,
    nodes: graph.nodes.map((node, index) => ({
      ...node,
      position: { x: (index % 5) * 90, y: Math.floor(index / 5) * 90 }
    }))
  }
}

const placeOf = (engine: GraphEngine, id: string) =>
  engine.store.getNode(id)!.position

/** The closest two nodes, by the larger of both distances. */
function smallestGap(engine: GraphEngine): number {
  const points = engine.snapshot().nodes.map(({ position }) => position!)
  let smallest = Infinity
  for (const [index, a] of points.entries())
    for (const b of points.slice(index + 1))
      smallest = Math.min(
        smallest,
        Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
      )
  return smallest
}

describe('pinned nodes', () => {
  it('reports pins and changes to them', () => {
    const engine = createGraphEngine({ graph: tree(), pinnedNodeIds: ['n1'] })
    const seen: (readonly unknown[])[] = []
    engine.onLifecycle('pins:changed', (event) =>
      seen.push(event.pinnedNodeIds)
    )
    expect(engine.pinNodes(['n2', 'n1'])).toBe(true)
    expect(engine.pinNodes(['n2'])).toBe(false)
    expect(engine.getPinnedNodeIds()).toBe(engine.getPinnedNodeIds())
    expect(engine.isNodePinned('n2')).toBe(true)
    expect(engine.unpinNodes(['n1'])).toBe(true)
    expect(engine.unpinNodes()).toBe(true)
    expect(seen).toEqual([['n1', 'n2'], ['n2'], []])
    expect(() => engine.setPinnedNodeIds([Number.NaN])).toThrow(TypeError)
    engine.destroy()
  })

  it.each([
    ['force', () => createForceLayout()],
    ['stress', () => createStressLayout()],
    ['hierarchical', () => createHierarchicalLayout()],
    ['tree', () => createTreeLayout()],
    ['radial', () => createRadialLayout()],
    ['concentric', () => createConcentricLayout()],
    ['circular', () => createCircularLayout()],
    ['grid', () => createGridLayout()],
    ['circle pack', () => createCirclePackLayout()],
    ['mind map', () => createMindMapLayout()],
    ['incremental', () => createIncrementalLayout()],
    ['stable incremental', () => createStableIncrementalLayout()]
  ])(
    'keeps two pinned nodes in place in a %s layout',
    async (_name, create) => {
      const engine = createGraphEngine({ graph: placed() })
      engine.updateNodePosition('n4', { x: 700, y: -300 })
      engine.pinNodes(['n0', 'n4'])
      await engine.startLayout(create(), { measureNodes: {} }).finished
      expect(placeOf(engine, 'n0')).toEqual({ x: 0, y: 0 })
      expect(placeOf(engine, 'n4')).toEqual({ x: 700, y: -300 })
      // Circle packing brings nodes this close on its own.
      expect(smallestGap(engine)).toBeGreaterThan(17)
      engine.destroy()
    }
  )

  it('moves the whole picture to a single pinned node', async () => {
    const free = createGraphEngine({ graph: tree() })
    await free.startLayout(createTreeLayout()).finished
    const held = createGraphEngine({ graph: tree() })
    held.updateNodePosition('n2', { x: 1000, y: 500 })
    held.pinNodes(['n2'])
    await held.startLayout(createTreeLayout()).finished
    const from = placeOf(free, 'n2')!
    for (const { id, position } of free.snapshot().nodes) {
      const now = placeOf(held, String(id))!
      expect(now.x).toBeCloseTo(position!.x - from.x + 1000)
      expect(now.y).toBeCloseTo(position!.y - from.y + 500)
    }
    expect(placeOf(held, 'n2')).toEqual({ x: 1000, y: 500 })
    free.destroy()
    held.destroy()
  })

  it('keeps edge routes only where both ends moved together', async () => {
    const engine = createGraphEngine({ graph: placed() })
    engine.updateNodePosition('n12', { x: 900, y: 900 })
    engine.pinNodes(['n0', 'n12'])
    await engine.startLayout(
      createHierarchicalLayout({ edgeRouting: 'orthogonal' })
    ).finished
    const places = new Map(
      engine.snapshot().nodes.map(({ key, position }) => [key, position])
    )
    const edges = new Map(
      engine.snapshot().edges.map((edge) => [edge.key, edge])
    )
    for (const { key, points } of engine.getLayoutArtifacts().edgeRoutes ??
      []) {
      expect(points[0]).toEqual(places.get(edges.get(key)!.sourceKey))
      expect(points.at(-1)).toEqual(places.get(edges.get(key)!.targetKey))
    }
    engine.destroy()
  })

  it('keeps groups whole and apart around a pinned member', async () => {
    const engine = createGraphEngine({
      graph: placed(12),
      viewGroups: {
        groups: [
          { id: 'a', nodeIds: ['n0', 'n1', 'n2', 'n3'] },
          { id: 'b', nodeIds: ['n4', 'n5', 'n6', 'n7'] }
        ]
      }
    })
    engine.updateNodePosition('n5', { x: 40, y: 40 })
    engine.pinNodes(['n0', 'n5'])
    await engine.startLayout(createHierarchicalLayout()).finished
    expect(placeOf(engine, 'n0')).toEqual({ x: 0, y: 0 })
    expect(placeOf(engine, 'n5')).toEqual({ x: 40, y: 40 })
    expect(smallestGap(engine)).toBeGreaterThan(20)
    engine.destroy()
  })

  it('keeps its place when new data brings no positions', async () => {
    const engine = createGraphEngine({ graph: tree() })
    await startInitialLayout(engine)!.finished
    engine.updateNodePosition('n3', { x: 400, y: -250 })
    engine.pinNodes(['n3'])
    engine.loadGraph(tree(16))
    expect(placeOf(engine, 'n3')).toEqual({ x: 400, y: -250 })
    const job = startInitialLayout(engine)
    expect(job).toBeDefined()
    await job!.finished
    expect(placeOf(engine, 'n3')).toEqual({ x: 400, y: -250 })
    expect(engine.snapshot().nodes.every(({ position }) => position)).toBe(true)
    expect(smallestGap(engine)).toBeGreaterThan(20)
    engine.destroy()
  })

  it('holds a pinned node in a running simulation until it is unpinned', async () => {
    const engine = createGraphEngine({ graph: placed() })
    engine.pinNodes(['n0'])
    const clock = { now: () => 0, requestFrame: () => 0, cancelFrame() {} }
    const run = engine.startSimulation(createForceSimulation(), {
      preview: false,
      scheduler: clock
    })
    run.pause()
    for (let step = 0; step < 5; step++) await run.step()
    expect(engine.canDragNode('n0')).toBe(true)
    engine.updateNodePosition('n0', { x: 300, y: 300 })
    await run.step()
    engine.pinNodes(['n1'])
    await run.step()
    run.stop()
    await run.finished
    expect(placeOf(engine, 'n0')).toEqual({ x: 300, y: 300 })
    expect(placeOf(engine, 'n2')).not.toEqual({ x: 180, y: 0 })

    engine.unpinNodes()
    const free = engine.startSimulation(createForceSimulation(), {
      preview: false,
      scheduler: clock
    })
    free.pause()
    await free.step()
    await free.step()
    free.stop()
    await free.finished
    expect(placeOf(engine, 'n0')).not.toEqual({ x: 300, y: 300 })
    engine.destroy()
  })

  it('draws a marker that a theme can change or turn off', () => {
    const drawn: RenderNode[][] = []
    const renderer: GraphRenderer = {
      mount() {},
      unmount() {},
      resize() {},
      render: ({ nodes }) => void drawn.push([...nodes]),
      pick: () => null
    }
    const engine = createGraphEngine({ graph: placed(3), renderer })
    const badgesOf = (id: string) => {
      engine.render()
      return drawn.at(-1)!.find((node) => node.id === id)!.style.badges
    }
    engine.mount({} as HTMLElement)
    expect(badgesOf('n1')).toBeUndefined()
    engine.pinNodes(['n1'])
    expect(badgesOf('n1')).toMatchObject([{ position: 'top-left' }])
    expect(badgesOf('n0')).toBeUndefined()
    engine.setTheme({ pin: { color: '#123456', position: 'bottom-right' } })
    expect(badgesOf('n1')).toMatchObject([
      { color: '#123456', position: 'bottom-right' }
    ])
    engine.setTheme({ pin: false })
    expect(badgesOf('n1')).toBeUndefined()
    engine.setTheme()
    engine.unpinNodes()
    expect(badgesOf('n1')).toBeUndefined()
    engine.destroy()
  })
})

describe('pins in a saved view', () => {
  it('restores the pins and reports those without a node', () => {
    const engine = createGraphEngine({ graph: placed() })
    engine.pinNodes(['n1', 'n2'])
    const saved = JSON.stringify(captureSavedView(engine))
    engine.setPinnedNodeIds(['n5'])
    engine.store.removeNode('n2')
    const { missingNodeIds } = restoreSavedView(engine, saved)
    expect(engine.getPinnedNodeIds()).toEqual(['n1'])
    expect(missingNodeIds).toEqual(['n2'])
    engine.destroy()
  })

  it('leaves the format of a view without pins as it was', () => {
    const engine = createGraphEngine({ graph: placed() })
    const saved = captureSavedView(engine)
    expect(saved.version).toBe(1)
    expect('pinnedNodeIds' in saved).toBe(false)
    engine.pinNodes(['n1'])
    restoreSavedView(engine, saved)
    expect(engine.getPinnedNodeIds()).toEqual([])
    expect(() => parseSavedView({ ...saved, pinnedNodeIds: 'n1' })).toThrow(
      TypeError
    )
    engine.destroy()
  })
})
