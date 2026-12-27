import { describe, expect, it, vi } from 'vitest'
import type { GraphId, Point, RawGraphInput } from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createObstacleRouter,
  isRightAngledPicture,
  rerouteEdges,
  resolveObstacleRouterOptions
} from '@graphspotlight/layouts'
import type { RenderSnapshot } from '@graphspotlight/renderer'

/** `a` to `b` leads around the wall. `c` to `d` has a free line below. */
const wall = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 300, y: 0 } },
    { id: 'wall', position: { x: 150, y: 0 } },
    { id: 'c', position: { x: 0, y: 200 } },
    { id: 'd', position: { x: 300, y: 200 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { id: 'cd', source: 'c', target: 'd' }
  ]
} satisfies RawGraphInput

function routesOf(engine: GraphEngine): Record<string, readonly Point[]> {
  return Object.fromEntries(
    (engine.getLayoutArtifacts().edgeRoutes ?? []).map(({ id, points }) => [
      String(id),
      points
    ])
  )
}

/** Moves a node the way the pointer does, and waits for the new routes. */
async function drop(engine: GraphEngine, id: GraphId, position: Point) {
  const places = engine.snapshot().nodes.map((node) => node.position)
  engine.updateNodePosition(id, position)
  const during = routesOf(engine)
  engine.nodesMoved([id])
  await settled(engine)
  // Nothing but the dragged node has moved.
  engine.snapshot().nodes.forEach((node, index) => {
    expect(node.position).toEqual(node.id === id ? position : places[index])
  })
  return during
}

let loading: Promise<void> | undefined

/** The first move loads the router. In a browser that takes a request. */
async function loadRouter() {
  const engine = await routed()
  engine.updateNodePosition('a', { x: 0, y: -90 })
  engine.nodesMoved(['a'])
  while (!routesOf(engine).ab)
    await new Promise((resolve) => setTimeout(resolve, 10))
  engine.destroy()
}

async function settled(engine: GraphEngine) {
  await (loading ??= loadRouter())
  let last = engine.getLayoutArtifacts()
  for (let calm = 0; calm < 5; calm++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
    const next = engine.getLayoutArtifacts()
    if (next !== last) calm = 0
    last = next
  }
}

/** Every node body that a line passes through, except those at its own ends. */
function covered(engine: GraphEngine): string[] {
  const { nodes, edges } = engine.viewSnapshot()
  const routes = routesOf(engine)
  const sizes = new Map(
    engine.createLayoutGeometry().nodes.map(({ id, size }) => [id, size])
  )
  const place = new Map(nodes.map(({ id, position }) => [id, position!]))
  return edges.flatMap(({ id, source, target }) => {
    const points = routes[String(id)] ?? [
      place.get(source)!,
      place.get(target)!
    ]
    return nodes.flatMap((node) => {
      if (node.id === source || node.id === target) return []
      const { x, y } = node.position!
      const { width, height } = sizes.get(node.id)!
      const hits = points.slice(1).some((end, index) =>
        Array.from({ length: 200 }, (_, step) => step / 199).some((part) => {
          const start = points[index]
          return (
            Math.abs(start.x + (end.x - start.x) * part - x) < width / 2 - 1 &&
            Math.abs(start.y + (end.y - start.y) * part - y) < height / 2 - 1
          )
        })
      )
      return hits ? [`${id} through ${node.id}`] : []
    })
  })
}

async function routed(options: GraphEngineOptions = {}) {
  const engine = createGraphEngine({
    graph: wall,
    layout: createObstacleRouter(),
    rerouteOnDrag: true,
    ...options
  })
  await engine.runLayout()
  return engine
}

describe('rerouteOnDrag', () => {
  it('routes the edges of a moved node again and keeps the others', async () => {
    const engine = await routed()
    const before = routesOf(engine)
    const during = await drop(engine, 'a', { x: 0, y: -90 })
    expect(during).toEqual({ cd: before.cd })
    const after = routesOf(engine)
    expect(after.cd).toBe(before.cd)
    expect(after.ab[0]).toEqual({ x: 0, y: -90 })
    expect(covered(engine)).toEqual([])
    engine.destroy()
  })

  it('keeps fixed bends and gives the other edges their own lines', async () => {
    const options = {
      ends: 'separate',
      fixedBends: (id: GraphId) =>
        id === 'cd'
          ? [
              { x: 40, y: 260 },
              { x: 260, y: 230 }
            ]
          : undefined
    } as const
    const graph = {
      nodes: wall.nodes,
      edges: [...wall.edges, { id: 'ab2', source: 'a', target: 'b' }]
    }
    const engine = await routed({
      graph,
      layout: createObstacleRouter(options),
      rerouteOnDrag: options
    })
    const bends = options.fixedBends('cd')!
    expect(routesOf(engine).cd.slice(1, -1)).toEqual(bends)
    await drop(engine, 'c', { x: -60, y: 170 })
    const { cd } = routesOf(engine)
    expect(cd).toEqual([{ x: -60, y: 170 }, ...bends, { x: 300, y: 200 }])

    await drop(engine, 'a', { x: 0, y: -90 })
    const { ab, ab2 } = routesOf(engine)
    expect(routesOf(engine).cd).toEqual(cd)
    // Still right angles, although the fixed edge has slanted lines.
    for (const points of [ab, ab2])
      for (let at = 1; at < points.length; at++)
        expect(
          points[at].x === points[at - 1].x || points[at].y === points[at - 1].y
        ).toBe(true)
    expect(ab).not.toEqual(ab2)
    engine.destroy()
  })

  it('leads an edge around a node that now covers it, and back', async () => {
    const engine = await routed()
    const before = routesOf(engine)
    const during = await drop(engine, 'wall', { x: 150, y: 200 })
    // The old line stays until the new one is there.
    expect(during.cd).toEqual(before.cd)
    expect(routesOf(engine).cd).not.toEqual(before.cd)
    expect(covered(engine)).toEqual([])

    await drop(engine, 'wall', { x: 150, y: 400 })
    expect(routesOf(engine).cd).toEqual(before.cd)
    engine.destroy()
  })

  it('brings the old routes back with undo, at once', async () => {
    const engine = await routed()
    const history = createEditHistory(engine.store)
    const states = [routesOf(engine)]
    for (const y of [-90, 90, 200]) {
      const step = history.begin('Move')
      await drop(engine, 'wall', { x: 150, y })
      step.end()
      states.push(routesOf(engine))
    }
    for (const at of [2, 1, 0]) {
      history.undo()
      expect(routesOf(engine)).toEqual(states[at])
    }
    history.redo()
    expect(routesOf(engine)).toEqual(states[1])
    history.dispose()
    engine.destroy()
  })

  it('starts from the routes in view after undo', async () => {
    const engine = await routed()
    const before = routesOf(engine)
    await drop(engine, 'wall', { x: 150, y: 200 })
    engine.updateNodePosition('wall', { x: 150, y: 0 })
    expect(routesOf(engine)).toEqual(before)
    await drop(engine, 'a', { x: 0, y: -90 })
    expect(routesOf(engine).cd).toEqual(before.cd)
    engine.destroy()
  })

  it('keeps the bends of a line that a key press moves', async () => {
    const drawn: RenderSnapshot[] = []
    const engine = await routed({
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render: (snapshot) => void drawn.push(snapshot)
      }
    })
    engine.render()
    const { ab } = routesOf(engine)
    engine.updateNodePosition('a', { x: 0, y: -10 })
    engine.nodesMoved(['a'])
    const held = routesOf(engine).ab
    expect(held).toHaveLength(ab.length)
    expect(held[0]).toEqual({ x: 0, y: -10 })
    expect(held.slice(2)).toEqual(ab.slice(2))
    await settled(engine)
    expect(covered(engine)).toEqual([])

    // A drag has already drawn the straight line, so that one stays.
    engine.updateNodePosition('a', { x: 0, y: -80 })
    engine.render()
    engine.nodesMoved(['a'])
    expect(routesOf(engine).ab).toBeUndefined()
    await settled(engine)
    expect(routesOf(engine).ab).toBeDefined()
    engine.destroy()
  })

  it('does nothing when it is off, and can be switched on later', async () => {
    const engine = await routed({ rerouteOnDrag: false })
    await drop(engine, 'a', { x: 0, y: -90 })
    expect(routesOf(engine)).toEqual({})
    await engine.runLayout()
    engine.setRerouteOnDrag({ clearance: 20 })
    await drop(engine, 'a', { x: 0, y: -60 })
    expect(Object.keys(routesOf(engine)).sort()).toEqual(['ab', 'cd'])
    expect(() => engine.setRerouteOnDrag({ clearance: -1 })).toThrow(
      'clearance'
    )
    engine.destroy()
  })

  it('leaves a graph alone whose layout has no routes', async () => {
    const engine = createGraphEngine({ graph: wall, rerouteOnDrag: true })
    await drop(engine, 'wall', { x: 150, y: 200 })
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    engine.destroy()
  })

  it('uses the given sides of the nodes', async () => {
    const portSides = () => ({ source: 'top', target: 'top' }) as const
    const engine = await routed({
      layout: createObstacleRouter({ portSides }),
      rerouteOnDrag: { portSides }
    })
    await drop(engine, 'a', { x: 0, y: -90 })
    const { ab } = routesOf(engine)
    expect(ab[1].x).toBe(0)
    expect(ab[1].y).toBeLessThan(-90)
    expect(ab.at(-2)!.x).toBe(300)
    engine.destroy()
  })

  it('takes a self-loop along and forgets old arrangements with a new layout', async () => {
    const engine = await routed({
      graph: {
        nodes: wall.nodes,
        edges: [...wall.edges, { id: 'aa', source: 'a', target: 'a' }]
      }
    })
    const { aa } = routesOf(engine)
    await drop(engine, 'a', { x: 0, y: -90 })
    expect(routesOf(engine).aa).toEqual(
      aa.map(({ x, y }) => ({ x, y: y - 90 }))
    )
    await engine.runLayout()
    const latest = routesOf(engine)
    engine.updateNodePosition('wall', { x: 150, y: 1 })
    engine.updateNodePosition('wall', { x: 150, y: 0 })
    expect(routesOf(engine)).toEqual(latest)
    engine.destroy()
  })

  it('finishes when data changes meanwhile, and not after a new layout', async () => {
    const engine = await routed()
    engine.updateNodePosition('a', { x: 0, y: -90 })
    engine.nodesMoved(['a'])
    engine.store.applyBatch([
      { type: 'update-node-label', id: 'd', label: 'Dora' }
    ])
    await settled(engine)
    expect(routesOf(engine).ab[0]).toEqual({ x: 0, y: -90 })

    engine.updateNodePosition('a', { x: 0, y: 0 })
    engine.nodesMoved(['a'])
    await engine.runLayout()
    const latest = routesOf(engine)
    await settled(engine)
    expect(routesOf(engine)).toEqual(latest)
    engine.destroy()
  })

  it.each(['direct', 'orthogonal'] as const)(
    'keeps the look of a hierarchy with %s routes',
    async (look) => {
      let bent = 0
      for (let seed = 1; seed <= 8; seed++) {
        const graph = randomGraph(seed)
        const engine = createGraphEngine({
          graph,
          layout: createHierarchicalLayout({ edgeRouting: look }),
          rerouteOnDrag: true
        })
        await engine.runLayout()
        const before = covered(engine).length
        const hub = engine
          .snapshot()
          .nodes.reduce((a, b) =>
            engine.store.getIncidentEdges(b.id).length >
            engine.store.getIncidentEdges(a.id).length
              ? b
              : a
          )
        await drop(engine, hub.id, {
          x: hub.position!.x + 12,
          y: hub.position!.y + 7
        })
        const routes = routesOf(engine)
        expect(covered(engine).length).toBeLessThanOrEqual(before)
        const own = engine.store
          .getIncidentEdges(hub.id)
          .flatMap(({ id }) => (routes[String(id)] ? [routes[String(id)]] : []))
        bent += own.filter((points) => points.length > 2).length
        if (look === 'orthogonal')
          for (const points of own)
            for (let at = 1; at < points.length; at++)
              expect(
                points[at].x === points[at - 1].x ||
                  points[at].y === points[at - 1].y
              ).toBe(true)
        engine.destroy()
      }
      expect(bent).toBeGreaterThan(5)
    }
  )
})

function randomGraph(seed: number): RawGraphInput {
  let state = seed
  const random = (limit: number) => {
    state = (state * 48271) % 2147483647
    return state % limit
  }
  return {
    nodes: Array.from({ length: 40 }, (_, id) => ({ id })),
    edges: Array.from({ length: 60 }, (_, id) => {
      const target = 1 + random(39)
      return { id, source: random(target), target, directed: true }
    })
  }
}

describe('the routes after a move', () => {
  it('lead around the moved node, with right angles where the picture has them', async () => {
    const places = { a: { x: 0, y: 0 }, b: { x: 300, y: 0 } }
    const nodes = Object.entries({ ...places, moved: { x: 150, y: 0 } }).map(
      ([key, position]) => ({
        key,
        position,
        size: { width: 40, height: 40 },
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      })
    )
    const edge = { id: 'ab', key: 'ab', sourceKey: 'a', targetKey: 'b' }
    const straight = {
      id: 'ab',
      key: 'ab',
      kind: 'polyline',
      points: [places.a, places.b]
    } as const
    const slanted = {
      ...straight,
      points: [places.a, { x: 150, y: 80 }, places.b]
    }
    expect(isRightAngledPicture(nodes, [edge], [straight])).toBe(true)
    expect(isRightAngledPicture(nodes, [edge], [slanted])).toBe(false)

    const { routes, earlier } = await rerouteEdges({
      nodes,
      edges: [edge],
      routes: [straight],
      movedKeys: new Set(['moved']),
      earlier: new Map(),
      rightAngled: true,
      options: resolveObstacleRouterOptions(),
      check: () => {}
    })
    expect(earlier.get('ab')).toBe(straight)
    expect(routes[0]!.points.length).toBeGreaterThan(2)
    expect(routes[0]!.points.some(({ y }) => Math.abs(y) >= 28)).toBe(true)
  })
})

it('stops when the graph is gone before the router has loaded', async () => {
  vi.resetModules()
  const { createGraphEngine: createFresh } =
    await import('@graphspotlight/engine')
  const failed = vi.fn()
  process.on('unhandledRejection', failed)
  try {
    const engine = createFresh({
      graph: wall,
      layout: createHierarchicalLayout(),
      rerouteOnDrag: true
    })
    await engine.runLayout()
    engine.updateNodePosition('a', { x: 0, y: -90 })
    engine.nodesMoved(['a'])
    engine.destroy()
    await vi.dynamicImportSettled()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(failed).not.toHaveBeenCalled()
  } finally {
    process.off('unhandledRejection', failed)
  }
})
