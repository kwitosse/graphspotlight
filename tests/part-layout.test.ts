// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { Point, RawGraph } from '@graphspotlight/core'
import { createEditCommands, createEditHistory } from '@graphspotlight/editing'
import {
  createGraphEngine,
  startInitialLayout,
  type GraphEngine,
  type GraphEngineScopedLayoutOptions
} from '@graphspotlight/engine'
import {
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  type CustomGraphLayout
} from '@graphspotlight/layouts'

const PART = ['p0', 'p1', 'p2', 'p3', 'p4']
const CENTER = { x: 500, y: 0 }

/** Five nodes in a heap, a tree to their left and one node far to the right. */
function picture(): RawGraph {
  return {
    nodes: [
      { id: 'root', position: { x: 0, y: -100 } },
      { id: 'left', position: { x: -60, y: 100 } },
      { id: 'right', position: { x: 60, y: 100 } },
      ...PART.map((id, index) => ({
        id,
        position: { x: CENTER.x + (index - 2) * 10, y: (index % 2) * 10 - 5 }
      })),
      { id: 'far', position: { x: 1200, y: 0 } }
    ],
    edges: [
      { id: 'tree-1', source: 'root', target: 'left' },
      { id: 'tree-2', source: 'root', target: 'right' },
      ...PART.slice(1).map((id, index) => ({
        id: `inner-${index}`,
        source: PART[index],
        target: id
      })),
      { id: 'into', source: 'right', target: 'p0' },
      { id: 'out', source: 'p4', target: 'far' },
      { id: 'past', source: 'root', target: 'far' }
    ]
  }
}

type Places = Record<string, Point | null>
const placesOf = (engine: GraphEngine): Places =>
  Object.fromEntries(
    engine.store.getNodes().map(({ id, position }) => [id, position])
  )
function without(places: Places, ids: readonly string[]): Places {
  return Object.fromEntries(
    Object.entries(places).filter(([id]) => !ids.includes(id))
  )
}
function centerOf(places: Places, ids: readonly string[]): Point {
  const points = ids.map((id) => places[id]!)
  const middle = (values: number[]) =>
    (Math.min(...values) + Math.max(...values)) / 2
  return {
    x: middle(points.map(({ x }) => x)),
    y: middle(points.map(({ y }) => y))
  }
}
/** Pairs whose bodies touch, with at least one of `ids`. */
function overlaps(engine: GraphEngine, ids: readonly string[]): string[] {
  const { nodes } = engine.createLayoutGeometry()
  const places = placesOf(engine)
  return nodes.flatMap((a, index) =>
    nodes.slice(index + 1).flatMap((b) => {
      const [from, to] = [places[a.id]!, places[b.id]!]
      const isClear =
        Math.abs(from.x - to.x) >= (a.size.width + b.size.width) / 2 ||
        Math.abs(from.y - to.y) >= (a.size.height + b.size.height) / 2
      return isClear ||
        !(ids.includes(String(a.id)) || ids.includes(String(b.id)))
        ? []
        : `${a.id} ${b.id}`
    })
  )
}
const arrange = (
  engine: GraphEngine,
  layout: CustomGraphLayout,
  options: GraphEngineScopedLayoutOptions
) => engine.startLayout(layout, options).finished

const layouts: [string, () => CustomGraphLayout][] = [
  ['circle', createCircularLayout],
  ['grid', createGridLayout],
  ['layers', createHierarchicalLayout],
  ['force', createForceLayout]
]

describe.each(layouts)('nodeIds with the %s layout', (_name, create) => {
  it('arranges the part around its old center and leaves the rest', async () => {
    const engine = createGraphEngine({ graph: picture() })
    const before = placesOf(engine)
    await arrange(engine, create(), { nodeIds: PART })
    const after = placesOf(engine)
    expect(without(after, PART)).toEqual(without(before, PART))
    for (const id of PART) expect(after[id]).not.toEqual(before[id])
    const center = centerOf(after, PART)
    expect(center.x).toBeCloseTo(CENTER.x, 3)
    expect(center.y).toBeCloseTo(0, 3)
    expect(overlaps(engine, PART)).toEqual([])
    engine.destroy()
  })

  it('moves the part to free room when its place is taken', async () => {
    const graph = picture()
    const engine = createGraphEngine({
      graph: {
        ...graph,
        nodes: [
          ...graph.nodes,
          { id: 'x', position: { x: 500, y: 60 } },
          { id: 'y', position: { x: 560, y: 0 } },
          { id: 'z', position: { x: 440, y: 0 } }
        ]
      }
    })
    const before = placesOf(engine)
    await arrange(engine, create(), { nodeIds: PART })
    const after = placesOf(engine)
    expect(without(after, PART)).toEqual(without(before, PART))
    expect(overlaps(engine, PART)).toEqual([])
    const center = centerOf(after, PART)
    expect(Math.hypot(center.x - CENTER.x, center.y)).toBeLessThan(600)
    engine.destroy()
  })
})

describe('nodeIds', () => {
  it('gives the layout only the part and the edges inside it', async () => {
    const run = vi.fn<CustomGraphLayout['run']>(({ nodes }) => ({
      positions: nodes.map(({ id, key, index }) => ({
        id,
        key,
        position: { x: index * 50, y: 0 }
      }))
    }))
    const engine = createGraphEngine({ graph: picture() })
    await arrange(engine, { name: 'mine', run }, { nodeIds: PART })
    const [input] = run.mock.calls[0]
    expect(input.nodes.map(({ id }) => id)).toEqual(PART)
    expect(input.nodes.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4])
    expect(input.edges.map(({ id }) => id)).toEqual([
      'inner-0',
      'inner-1',
      'inner-2',
      'inner-3'
    ])
    engine.destroy()
  })

  it('uses the layout of the engine without another one', async () => {
    const engine = createGraphEngine({
      graph: picture(),
      layout: createGridLayout({ columns: 5, cellWidth: 80 })
    })
    await engine.runLayout({ nodeIds: PART })
    const { p0, p1, root } = placesOf(engine)
    expect(p1!.x - p0!.x).toBeCloseTo(80)
    expect(root).toEqual({ x: 0, y: -100 })
    engine.destroy()
  })

  it.each([[[]], [['nobody']]])('does nothing for %j', async (nodeIds) => {
    const engine = createGraphEngine({ graph: picture() })
    const before = placesOf(engine)
    await arrange(engine, createCircularLayout(), { nodeIds })
    expect(placesOf(engine)).toEqual(before)
    engine.destroy()
  })

  it('rejects something other than a list', async () => {
    const engine = createGraphEngine({ graph: picture() })
    await expect(
      arrange(engine, createCircularLayout(), { nodeIds: 'p0' as never })
    ).rejects.toThrow('nodeIds must be an array of node ids.')
    engine.destroy()
  })

  it('leaves pinned nodes of the part in place', async () => {
    const engine = createGraphEngine({ graph: picture() })
    engine.pinNodes(['p2'])
    const before = placesOf(engine)
    await arrange(engine, createCircularLayout(), { nodeIds: PART })
    expect(placesOf(engine).p2).toEqual(before.p2)
    expect(placesOf(engine).p1).not.toEqual(before.p1)
    expect(overlaps(engine, PART)).toEqual([])
    engine.destroy()
  })

  it('gives a place to new nodes only', async () => {
    const graph = picture()
    const engine = createGraphEngine({
      graph: {
        nodes: [...graph.nodes, { id: 'n1' }, { id: 'n2' }],
        edges: [...graph.edges!, { source: 'n1', target: 'n2' }]
      }
    })
    const before = placesOf(engine)
    await arrange(engine, createGridLayout(), { nodeIds: ['n1', 'n2'] })
    const after = placesOf(engine)
    expect(after.n1).not.toBeNull()
    expect(without(after, ['n1', 'n2'])).toEqual(without(before, ['n1', 'n2']))
    expect(overlaps(engine, ['n1', 'n2'])).toEqual([])
    engine.destroy()
  })

  it('keeps clear of a group that it does not touch', async () => {
    const engine = createGraphEngine({
      graph: picture(),
      viewGroups: {
        groups: [{ id: 'tree', nodeIds: ['root', 'left', 'right'] }],
        collapsedGroupIds: []
      }
    })
    for (const [index, id] of PART.entries())
      engine.updateNodePosition(id, { x: index * 5, y: 0 })
    await arrange(engine, createGridLayout(), { nodeIds: PART })
    const after = placesOf(engine)
    for (const id of PART) {
      const { x, y } = after[id]!
      expect(x > -80 && x < 80 && y > -120 && y < 120).toBe(false)
    }
    engine.destroy()
  })

  it('works with the automatic layout', async () => {
    const engine = createGraphEngine({ graph: picture() })
    const before = placesOf(engine)
    const zoom = engine.getViewport()
    await startInitialLayout(engine, { rearrange: true, nodeIds: PART })!
      .finished
    const after = placesOf(engine)
    expect(without(after, PART)).toEqual(without(before, PART))
    expect(after.p0).not.toEqual(before.p0)
    expect(overlaps(engine, PART)).toEqual([])
    // The camera stays where the person looks.
    expect(engine.getViewport()).toEqual(zoom)
    engine.destroy()
  })

  it('stops with the newest run and changes nothing', async () => {
    const engine = createGraphEngine({ graph: picture() })
    const first = arrange(engine, createCircularLayout(), { nodeIds: PART })
    const second = arrange(engine, createGridLayout(), {
      nodeIds: ['root', 'left', 'right']
    })
    const before = placesOf(engine)
    await expect(first).rejects.toThrow('superseded')
    await second
    expect(placesOf(engine).left).not.toEqual(before.left)
    expect(placesOf(engine).p0).toEqual(before.p0)
    engine.destroy()
  })
})

describe('routes around an arranged part', () => {
  const routesOf = (engine: GraphEngine) =>
    new Map(
      engine
        .getLayoutArtifacts()
        .edgeRoutes?.map(({ id, points }) => [String(id), points])
    )
  async function layered() {
    const engine = createGraphEngine({ graph: picture() })
    await engine.startLayout(
      createHierarchicalLayout({ edgeRouting: 'orthogonal' })
    ).finished
    return engine
  }

  it('keeps those of the rest and connects the part', async () => {
    const engine = await layered()
    const before = routesOf(engine)
    expect(before.has('tree-1')).toBe(true)
    await arrange(engine, createCircularLayout(), { nodeIds: PART })
    const after = routesOf(engine)
    expect(after.get('tree-1')).toEqual(before.get('tree-1'))
    const places = placesOf(engine)
    for (const { id, source, target } of picture().edges!) {
      const points = after.get(String(id))
      if (!points) continue
      expect(points[0]).toEqual(places[source as string])
      expect(points[points.length - 1]).toEqual(places[target as string])
    }
    expect(after.has('into')).toBe(true)
    expect(after.has('out')).toBe(true)
    engine.destroy()
  })

  it('undoes and redoes as one step, with the routes', async () => {
    const engine = await layered()
    const history = createEditHistory(engine.store)
    const commands = createEditCommands(engine, { history })
    const before = placesOf(engine)
    const routes = routesOf(engine)
    await arrange(engine, createCircularLayout(), { nodeIds: PART })
    const after = placesOf(engine)
    const newRoutes = routesOf(engine)
    expect(history.getState().undoCount).toBe(1)
    expect(commands.run('undo').ok).toBe(true)
    expect(placesOf(engine)).toEqual(before)
    expect(routesOf(engine)).toEqual(routes)
    expect(history.getState().canUndo).toBe(false)
    expect(commands.run('redo').ok).toBe(true)
    expect(placesOf(engine)).toEqual(after)
    expect(routesOf(engine)).toEqual(newRoutes)
    commands.dispose()
    engine.destroy()
  })

  it('goes back through several arrangements and a drag', async () => {
    const engine = await layered()
    engine.setRerouteOnDrag(true)
    const history = createEditHistory(engine.store)
    const commands = createEditCommands(engine, { history })
    const steps = [{ places: placesOf(engine), routes: routesOf(engine) }]
    const remember = () =>
      steps.push({ places: placesOf(engine), routes: routesOf(engine) })
    vi.useFakeTimers({ toFake: ['Date', 'performance'] })
    try {
      await arrange(engine, createCircularLayout(), { nodeIds: PART })
      remember()
      vi.advanceTimersByTime(2000)
      const from = [{ id: 'left', position: placesOf(engine).left! }]
      engine.updateNodePosition('left', { x: from[0].position.x, y: 400 })
      const old = routesOf(engine).get('tree-1')
      engine.nodesMoved(['left'])
      engine.reportMove(from)
      await vi.waitFor(() => {
        const route = routesOf(engine).get('tree-1')
        expect(route).toBeDefined()
        expect(route).not.toEqual(old)
      })
      remember()
      vi.advanceTimersByTime(2000)
      await arrange(engine, createGridLayout(), { nodeIds: PART })
      remember()
      while (steps.length > 1) {
        steps.pop()
        const { places, routes } = steps[steps.length - 1]
        expect(commands.run('undo').ok).toBe(true)
        expect(placesOf(engine)).toEqual(places)
        expect(routesOf(engine)).toEqual(routes)
      }
    } finally {
      vi.useRealTimers()
    }
    commands.dispose()
    engine.destroy()
  })
})
