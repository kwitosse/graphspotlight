import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createLayoutInputFromWorkerDto,
  createLayoutPipeline,
  createLayoutWorkerInput,
  createObstacleRouter,
  type GraphLayout,
  type HierarchicalLayoutDirection,
  type HierarchicalLayoutOptions,
  type LayoutEdgeRoute,
  type LayoutGeometrySnapshot,
  type LayoutResult
} from '@graphspotlight/layouts'
import {
  resolveEdgeGeometries,
  resolveRenderLabelLayouts,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { freezeWorkerLayoutResult } from '../packages/layouts/src/browser-worker.js'

const CARD = { width: 160, height: 40 }
const DIRECTIONS: readonly HierarchicalLayoutDirection[] = [
  'TB',
  'BT',
  'LR',
  'RL'
]

function graphOf(
  pairs: readonly (readonly [string, string])[],
  sized = false
): RawGraph {
  const ids = [...new Set(pairs.flat())]
  return {
    nodes: ids.map((id) => ({
      id,
      ...(sized ? { attributes: { 'graphora:nodeSize': CARD } } : {})
    })),
    edges: pairs.map(([source, target], index) => ({
      id: `${source}-${target}-${index}`,
      source,
      target,
      directed: true
    }))
  }
}

/** A reproducible dependency graph with many edges that skip ranks. */
function dependencies(count: number, extra: number, seed: number) {
  let state = seed
  const random = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
  const pairs = new Map<string, readonly [string, string]>()
  const add = (from: number, to: number) => {
    if (from !== to) pairs.set(`${from}>${to}`, [`n${from}`, `n${to}`])
  }
  for (let index = 1; index < count; index += 1)
    add(Math.max(0, index - 1 - Math.floor(random() * 9)), index)
  for (let index = 0; index < extra; index += 1) {
    const from = Math.floor(random() * (count - 1))
    add(from, from + 1 + Math.floor(random() * (count - from - 1)))
  }
  return [...pairs.values()]
}

function run(
  graph: RawGraph,
  options: HierarchicalLayoutOptions = {},
  measured = true
) {
  const snapshot = createGraphStore(graph).snapshot()
  const geometry: LayoutGeometrySnapshot | undefined = measured
    ? {
        units: 'world',
        provenance: {
          graphVersion: snapshot.version,
          styleRevision: 0,
          metricsRevision: 0
        },
        nodes: snapshot.nodes.map(({ id, key }) => ({
          id,
          key,
          size: CARD,
          padding: { top: 2, right: 30, bottom: 8, left: 4 }
        })),
        labels: []
      }
    : undefined
  const layout = createHierarchicalLayout(options)
  const result = layout.run(snapshot, {
    geometry,
    output: { edgeRoutes: 'if-supported' }
  })
  return { snapshot, geometry, layout, result, routes: routesOf(result) }
}

function routesOf(result: LayoutResult): readonly LayoutEdgeRoute[] {
  if (result.edgeRoutes?.mode !== 'replace') throw new Error('Expected routes.')
  return result.edgeRoutes.items
}

function touches(
  a: Point,
  b: Point,
  center: Point,
  size: { width: number; height: number }
): boolean {
  let start = 0
  let end = 1
  for (const axis of ['x', 'y'] as const) {
    const half = (axis === 'x' ? size.width : size.height) / 2
    const delta = b[axis] - a[axis]
    const low = center[axis] - half - a[axis]
    const high = center[axis] + half - a[axis]
    if (delta === 0) {
      if (low >= 0 || high <= 0) return false
    } else {
      start = Math.max(start, Math.min(low / delta, high / delta))
      end = Math.min(end, Math.max(low / delta, high / delta))
    }
  }
  return start < end
}

/** Edges that pass behind a node other than their own two. */
function blockedEdges(
  { snapshot, result, routes }: ReturnType<typeof run>,
  routed: boolean,
  size = CARD
): string[] {
  const centers = new Map(
    result.positions.map((item) => [item.key, item.position])
  )
  const points = new Map(routes.map((route) => [route.key, route.points]))
  return snapshot.edges
    .filter((edge) => {
      const path = (routed ? points.get(edge.key) : undefined) ?? [
        centers.get(edge.sourceKey)!,
        centers.get(edge.targetKey)!
      ]
      return snapshot.nodes.some(
        (node) =>
          node.key !== edge.sourceKey &&
          node.key !== edge.targetKey &&
          path.some(
            (point, index) =>
              index > 0 &&
              touches(path[index - 1], point, centers.get(node.key)!, size)
          )
      )
    })
    .map((edge) => edge.key)
}

// `a` reaches `d` past two full ranks.
const LONG_EDGE: readonly (readonly [string, string])[] = [
  ['a', 'b1'],
  ['a', 'b2'],
  ['a', 'b3'],
  ['b1', 'c1'],
  ['b2', 'c2'],
  ['b3', 'c3'],
  ['c1', 'd'],
  ['c2', 'd'],
  ['c3', 'd']
]

describe('hierarchical layout edge routes', () => {
  it.each(DIRECTIONS)(
    'leads long edges between measured cards in %s',
    (direction) => {
      const laidOut = run(graphOf(dependencies(60, 40, 7)), { direction })
      expect(blockedEdges(laidOut, false).length).toBeGreaterThan(10)
      expect(blockedEdges(laidOut, true)).toEqual([])
    }
  )

  it('lets the edges of a node leave in different directions', () => {
    let sum = 0
    let count = 0
    for (let seed = 1; seed <= 8; seed += 1) {
      const { snapshot, result, routes } = run(
        graphOf(dependencies(100, 200, seed))
      )
      const centers = new Map(
        result.positions.map((item) => [item.key, item.position])
      )
      const bends = new Map(
        routes.map(({ key, points }) => [key, points.slice(1, -1)])
      )
      const angles = new Map<string, number[]>()
      const add = (key: string, to: Point) => {
        const from = centers.get(key)!
        const angle = Math.atan2(to.y - from.y, to.x - from.x)
        angles.set(key, [...(angles.get(key) ?? []), angle])
      }
      for (const { key, sourceKey, targetKey } of snapshot.edges) {
        const between = bends.get(key) ?? []
        add(sourceKey, between[0] ?? centers.get(targetKey)!)
        add(targetKey, between.at(-1) ?? centers.get(sourceKey)!)
      }
      for (const list of angles.values()) {
        if (list.length < 2) continue
        list.sort((a, b) => a - b)
        const least = Math.min(
          list[0] + 2 * Math.PI - list.at(-1)!,
          ...list.slice(1).map((angle, at) => angle - list[at])
        )
        // One is best: all edges of the node have the same room.
        sum += (least * list.length) / (2 * Math.PI)
        count += 1
      }
    }
    expect(sum / count).toBeGreaterThan(0.28)
  })

  it('also routes a graph without measurements around default nodes', () => {
    const laidOut = run(graphOf(dependencies(60, 40, 7)), {}, false)
    const circle = { width: 32, height: 32 }
    expect(blockedEdges(laidOut, false, circle).length).toBeGreaterThan(5)
    expect(blockedEdges(laidOut, true, circle)).toEqual([])
    expect(laidOut.result.provenance).toBeUndefined()
  })

  it('returns the same positions with and without routes', () => {
    for (const direction of DIRECTIONS)
      for (const measured of [true, false]) {
        const { layout, snapshot, geometry, result } = run(
          graphOf(dependencies(80, 60, 11)),
          { direction, center: { x: 33.3, y: -7.1 } },
          measured
        )
        const plain = layout.run(snapshot, { geometry })
        expect(plain).not.toHaveProperty('edgeRoutes')
        expect(result.positions).toEqual(plain.positions)
        expect(result.bounds).toEqual(plain.bounds)
      }
  })

  it('returns frozen routes only for blocked edges, without needless points', () => {
    const { snapshot, result, routes } = run(graphOf(dependencies(60, 40, 7)))
    const blocked = new Set(
      blockedEdges(
        { snapshot, result, routes } as ReturnType<typeof run>,
        false,
        // The layout keeps a small margin around each card.
        { width: 168.1, height: 48.1 }
      )
    )
    const centers = new Map(
      result.positions.map((item) => [item.key, item.position])
    )
    expect(Object.isFrozen(routes)).toBe(true)
    for (const route of routes) {
      const edge = snapshot.edges.find((item) => item.key === route.key)!
      expect(blocked.has(route.key)).toBe(true)
      expect(route.points[0]).toEqual(centers.get(edge.sourceKey))
      expect(route.points.at(-1)).toEqual(centers.get(edge.targetKey))
      expect(Object.isFrozen(route.points)).toBe(true)
      expect(route.points.every(Object.isFrozen)).toBe(true)
      for (let index = 2; index < route.points.length; index += 1) {
        const [a, b, c] = route.points.slice(index - 2)
        const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
        expect(Math.abs(area)).toBeGreaterThan(1e-6)
      }
    }
  })

  it.each([
    ['LR', 7, 1.14],
    // It was 1.18. The edges are as long as then, with 52 crossings instead of
    // 75. But the picture is narrower, so the direct distances are shorter.
    ['TB', 7, 1.24],
    ['LR', 9, 1.13],
    ['TB', 9, 1.18]
  ] as const)(
    'keeps detours short in %s, graph %i',
    (direction, seed, limit) => {
      const laidOut = run(graphOf(dependencies(60, 60, seed)), { direction })
      let routed = 0
      let straight = 0
      for (const { points } of laidOut.routes) {
        for (let index = 1; index < points.length; index += 1)
          routed += Math.hypot(
            points[index].x - points[index - 1].x,
            points[index].y - points[index - 1].y
          )
        const end = points[points.length - 1]
        straight += Math.hypot(end.x - points[0].x, end.y - points[0].y)
      }
      expect(routed / straight).toBeLessThan(limit)
      expect(blockedEdges(laidOut, true)).toEqual([])
    }
  )

  it.each(DIRECTIONS)(
    'draws self-loops where no edge arrives in %s',
    (direction) => {
      const { routes, snapshot, result } = run(
        graphOf([
          ['a', 'b'],
          ['b', 'c'],
          ['b', 'b'],
          ['b', 'b'],
          ['b', 'b']
        ]),
        { direction }
      )
      // A renderer draws loops on top, which is free from left to right.
      if (direction === 'LR' || direction === 'RL')
        return expect(routes).toEqual([])
      const loops = snapshot.edges.filter((edge) => edge.source === edge.target)
      expect(routes.map(({ key }) => key)).toEqual(loops.map(({ key }) => key))
      const { x, y } = result.positions.find(({ id }) => id === 'b')!.position
      const reach = routes.map(({ points }) => {
        expect(points[0]).toEqual({ x, y })
        expect(points.at(-1)).toEqual({ x, y })
        for (const point of points)
          expect(Math.abs(point.y - y)).toBeLessThan(20)
        return points[2].x - x
      })
      // Right, left, and around the first one.
      expect(reach[0]).toBeGreaterThan(CARD.width / 2 + 10)
      expect(reach[1]).toBeLessThan(-CARD.width / 2 - 10)
      expect(reach[2]).toBeGreaterThan(reach[0])
      expect(reach[2]).toBeLessThan(CARD.width / 2 + 50)
    }
  )

  it('leaves simple graphs and short parallel edges alone', () => {
    const { routes } = run(
      graphOf([
        ['a', 'b'],
        ['a', 'c'],
        ['b', 'd'],
        ['c', 'd'],
        ['a', 'b'],
        ['b', 'a']
      ])
    )
    expect(routes).toEqual([])
    expect(run({ nodes: [], edges: [] }).routes).toEqual([])
  })

  it.each(DIRECTIONS)(
    'keeps parallel and opposite long edges apart in %s',
    (direction) => {
      const laidOut = run(
        graphOf([
          ...LONG_EDGE,
          ['a', 'd'],
          ['a', 'd'],
          ['a', 'd'],
          ['d', 'a'],
          ['d', 'a']
        ]),
        // Dagre keeps the long edges beside the middle column.
        { direction, nodeSpacing: 20 }
      )
      const long = laidOut.snapshot.edges.filter(
        (edge) =>
          (edge.source === 'a' && edge.target === 'd') || edge.source === 'd'
      )
      const routes = laidOut.routes.filter((route) =>
        long.some((edge) => edge.key === route.key)
      )
      expect(blockedEdges(laidOut, true)).toEqual([])
      // All or none: the straight line is the same for the whole group.
      expect([0, 5]).toContain(routes.length)
      const shapes = routes.map((route) => {
        const points = route.points.slice(1, -1).map((p) => `${p.x},${p.y}`)
        return points.sort().join(' ')
      })
      expect(new Set(shapes).size).toBe(routes.length)
    }
  )

  it('spreads parallel and opposite edges whose straight line is blocked', () => {
    const pairs = dependencies(60, 40, 7)
    const first = run(graphOf(pairs))
    let spread = 0
    for (const key of blockedEdges(first, false)) {
      const { source, target } = first.snapshot.edges.find(
        (edge) => edge.key === key
      )!
      const twin = [String(source), String(target)] as const
      const back = [twin[1], twin[0]] as const
      const laidOut = run(graphOf([...pairs, twin, back]))
      const group = laidOut.snapshot.edges.filter(
        ({ source: a, target: b }) =>
          (a === source && b === target) || (a === target && b === source)
      )
      const bends = group.flatMap((edge) => {
        const route = laidOut.routes.find((item) => item.key === edge.key)
        return route === undefined ? [] : [route.points.slice(1, -1)]
      })
      // More edges pull their nodes together, which can clear the line.
      if (bends.length === 0) continue
      spread += 1
      expect(bends).toHaveLength(3)
      const points = bends
        .flat()
        .map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`)
      expect(new Set(points).size).toBe(points.length)
      expect(blockedEdges(laidOut, true)).toEqual([])
    }
    expect(spread).toBeGreaterThan(1)
  })

  it('stays finite with cycles, partial measurements and tight spacing', () => {
    const pairs = dependencies(60, 60, 9).map(([a, b], index) =>
      index % 5 === 0 ? ([b, a] as const) : ([a, b] as const)
    )
    const { snapshot, geometry, layout } = run(graphOf(pairs), {
      nodeSpacing: 0.5,
      edgeSpacing: 0.5,
      rankSpacing: 1
    })
    const result = layout.run(snapshot, {
      geometry: { ...geometry!, nodes: geometry!.nodes.slice(20) },
      output: { edgeRoutes: 'if-supported' }
    })
    for (const { points } of routesOf(result))
      for (const point of points)
        expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true)
  })

  it('returns the same routes through the worker protocol', () => {
    const { snapshot, geometry, layout, result } = run(
      graphOf(dependencies(30, 20, 3))
    )
    const input = structuredClone(
      createLayoutWorkerInput(snapshot, {
        geometry,
        output: { edgeRoutes: 'if-supported' }
      })
    )
    const reply = layout.run(createLayoutInputFromWorkerDto(input.snapshot), {
      geometry: input.geometry,
      output: input.output
    })
    expect(freezeWorkerLayoutResult(structuredClone(reply))).toEqual(result)
  })

  it('rejects a required label stage', () => {
    const { layout, snapshot } = run(graphOf([['a', 'b']]))
    expect(() =>
      layout.run(snapshot, { output: { labelPlacements: 'required' } })
    ).toThrow(/label placements/)
  })
})

describe('hierarchical routes in the engine', () => {
  const graph = () => graphOf(dependencies(30, 20, 3), true)
  const painted = new WeakMap<object, RenderSnapshot>()
  const make = (layout: GraphLayout = createHierarchicalLayout()) => {
    const engine = createGraphEngine({
      graph: graph(),
      layout,
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render(snapshot) {
          painted.set(engine, snapshot)
        },
        pick: () => null
      }
    })
    engine.mount({} as HTMLElement)
    return engine
  }
  const drawn = (engine: ReturnType<typeof make>) => {
    engine.render()
    return painted
      .get(engine)!
      .edges.filter((edge) => edge.route !== undefined)
      .map((edge) => edge.key)
  }

  it.each([undefined, { padding: 12 }])(
    'draws routes without an output request, measureNodes %o',
    async (measureNodes) => {
      const engine = make()
      await engine.runLayout({ measureNodes })
      const routes = engine.getLayoutArtifacts().edgeRoutes!
      expect(routes.length).toBeGreaterThan(3)
      expect(drawn(engine)).toHaveLength(routes.length)
      await engine.runLayout({ output: { edgeRoutes: 'ignore' } })
      expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
      expect(drawn(engine)).toEqual([])
      engine.destroy()
    }
  )

  it.each([undefined, { padding: 12 }])(
    'drops only the routes of a moved node, measureNodes %o',
    async (measureNodes) => {
      const engine = make()
      await engine.runLayout({ measureNodes })
      const before = drawn(engine)
      const edges = new Map(
        engine.snapshot().edges.map((edge) => [edge.key, edge])
      )
      const moved = edges.get(before[0])!.source
      const ends = (key: string) => [
        edges.get(key)!.source,
        edges.get(key)!.target
      ]
      const expected = before.filter((key) => !ends(key).includes(moved))
      expect(expected.length).toBeGreaterThan(0)
      expect(expected.length).toBeLessThan(before.length)
      for (const x of [500, 510, 520])
        engine.store.updateNodePosition(moved, { x, y: 700 })
      expect(drawn(engine)).toEqual(expected)
      expect(
        engine.getLayoutArtifacts().edgeRoutes!.map((route) => route.key)
      ).toEqual(expected)
      // Measurements belong to the old graph version.
      expect(engine.getLayoutGeometry()).toBeNull()
      expect(engine.getLayoutArtifacts().provenance).toBeNull()
      engine.destroy()
    }
  )

  it('moves a self-loop with its node and keeps its label beside it', async () => {
    const engine = make()
    engine.store.addEdge({
      id: 'loop',
      source: 'n1',
      target: 'n1',
      label: 'heartbeat every 30 s'
    })
    await engine.runLayout({ measureNodes: { padding: 12 } })
    const loop = () =>
      engine
        .getLayoutArtifacts()
        .edgeRoutes!.find((route) => route.id === 'loop')!.points
    const { x, y } = engine.store.getNode('n1')!.position!
    const before = loop()
    engine.store.updateNodePosition('n1', { x: x + 0.1, y: 700 })
    expect(loop()[0]).toEqual({ x: x + 0.1, y: 700 })
    expect(loop().at(-1)).toEqual({ x: x + 0.1, y: 700 })
    expect(loop()[2].x).toBeCloseTo(before[2].x + 0.1)
    expect(loop()[2].y).toBeCloseTo(before[2].y + 700 - y)

    engine.render()
    const snapshot = painted.get(engine)!
    const label = resolveRenderLabelLayouts(
      { ...snapshot, viewport: { ...snapshot.viewport, zoom: 1 } },
      ({ length }) => ({ width: length * 6 }),
      { mode: 'all' }
    ).labels.find((item) => item.ownerId === 'loop')!
    const geometry = resolveEdgeGeometries({
      ...snapshot,
      viewport: { ...snapshot.viewport, zoom: 1 }
    }).get(label.ownerKey)!
    if (geometry.kind !== 'polyline') throw new Error('Expected a route')
    expect(label.screenPoint.x - label.textLayout.width / 2).toBeGreaterThan(
      Math.max(...geometry.points.map((point) => point.x))
    )
    engine.destroy()
  })

  it('keeps routes through live data, added nodes and hidden nodes', async () => {
    const engine = make()
    await engine.runLayout({ measureNodes: { padding: 12 } })
    const before = drawn(engine)
    engine.store.applyBatch([
      { type: 'update-node-label', id: 'n1', label: 'Slow' }
    ])
    engine.store.addNode({ id: 'extra', position: { x: 900, y: 900 } })
    expect(drawn(engine)).toEqual(before)
    // Placing only the new node is no new layout of the others.
    engine.applyLayoutResult({
      positions: [{ id: 'extra', key: 'extra', position: { x: 950, y: 900 } }],
      bounds: null
    })
    expect(drawn(engine)).toEqual(before)

    const edge = engine.snapshot().edges.find((item) => item.key === before[0])!
    engine.setViewFilters([
      {
        id: 'hide',
        kind: 'node-filter',
        predicate: (node) => node.id !== edge.target
      }
    ])
    expect(drawn(engine)).not.toContain(edge.key)
    expect(drawn(engine).length).toBeGreaterThan(0)
    engine.store.removeEdge(engine.getLayoutArtifacts().edgeRoutes![0].id)
    expect(drawn(engine)).toEqual(
      engine.getLayoutArtifacts().edgeRoutes!.map((route) => route.key)
    )
    engine.destroy()
  })

  it('replaces every route when another layout runs', async () => {
    const engine = make()
    await engine.runLayout()
    expect(drawn(engine).length).toBeGreaterThan(0)
    const positions = engine.snapshot().nodes.map((node) => ({
      id: node.id,
      key: node.key,
      position: node.position!
    }))
    engine.applyLayoutResult({ positions, bounds: engine.snapshot().bounds })
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    engine.destroy()
  })

  it('hides routes while an animation moves the nodes', async () => {
    let time = 0
    let frame: (time: number) => void = () => {}
    const engine = make()
    const result = createHierarchicalLayout().run(engine.snapshot(), {
      output: { edgeRoutes: 'if-supported' }
    })
    const animation = engine.animateLayoutResult(result, {
      durationMs: 100,
      reducedMotion: false,
      scheduler: {
        now: () => time,
        requestFrame(callback) {
          frame = callback
        },
        cancelFrame() {}
      }
    })
    for (time of [10, 50, 90]) {
      frame(time)
      expect(drawn(engine)).toEqual([])
    }
    time = 200
    frame(time)
    expect((await animation.finished).status).toBe('completed')
    expect(drawn(engine)).toHaveLength(routesOf(result).length)
    engine.destroy()
  })

  it('lets a later router stage own the routes', async () => {
    const engine = make(
      createLayoutPipeline({
        positions: { layout: createHierarchicalLayout() },
        routing: createObstacleRouter()
      })
    )
    await engine.runLayout({
      measureNodes: { padding: 8 },
      output: { edgeRoutes: 'required' }
    })
    expect(drawn(engine).length).toBe(engine.snapshot().edges.length)
    // Requested routes promise to avoid nodes, so they still go together.
    engine.store.updateNodePosition('n0', { x: 900, y: 900 })
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    engine.destroy()
  })
})
