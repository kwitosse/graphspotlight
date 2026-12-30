import { describe, expect, it, vi } from 'vitest'
import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  createGroupBackgroundLayer,
  type GraphEngine,
  type GraphViewGroup
} from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createLayoutPipeline,
  createLayoutWorkerInput,
  createTreeLayout,
  type CustomGraphLayout,
  type GraphLayout,
  type HierarchicalLayoutDirection,
  type LayoutCapabilities,
  type LayoutClosedGroup,
  type LayoutGroup,
  type LayoutRunContext
} from '@graphspotlight/layouts'

interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}
const overlap = (a: Box, b: Box) =>
  a.left < b.right - 1e-6 &&
  b.left < a.right - 1e-6 &&
  a.top < b.bottom - 1e-6 &&
  b.top < a.bottom - 1e-6

function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

/** Nested groups, loose nodes, cycles, parallel edges and several parts. */
function randomGraph(seed: number): {
  graph: RawGraph
  groups: GraphViewGroup[]
  acyclic: boolean
} {
  const next = random(seed * 7919 + 1)
  const pick = (count: number) => Math.floor(next() * count)
  const count = 2 + pick(24)
  const acyclic = seed % 2 === 0
  const cards = next() < 0.5
  const nodes = Array.from({ length: count }, (_, index) => ({
    id: `n${index}`,
    ...(cards && {
      attributes: {
        'graphora:nodeSize': { width: 60 + pick(180), height: 30 + pick(90) }
      }
    })
  }))
  const edges = Array.from({ length: pick(count * 2) }, (_, index) => {
    const ends = [pick(count), pick(count)]
    if (acyclic) ends.sort((a, b) => a - b)
    return {
      id: `e${index}`,
      source: `n${ends[0]}`,
      target: `n${ends[1]}`,
      directed: true
    }
  })
  const groups = Array.from({ length: 1 + pick(5) }, (_, index) => ({
    id: `g${index}`,
    ...(index > 0 && next() < 0.5 && { parentId: `g${pick(index)}` }),
    nodeIds: [] as string[]
  }))
  for (const { id } of nodes)
    if (next() < 0.75) groups[pick(groups.length)]!.nodeIds.push(id)
  return { graph: { nodes, edges }, groups, acyclic }
}

/** What the picture shows: node bodies and the boxes of open groups. */
function picture(engine: GraphEngine) {
  const places = new Map(
    engine.viewSnapshot().nodes.map(({ key, position }) => [key, position!])
  )
  const snapshot = {
    nodes: engine.createLayoutGeometry().nodes.map(({ key, size }) => ({
      key,
      size,
      position: places.get(key)!,
      style: { visible: true, opacity: 1 }
    }))
  }
  const nodes = new Map(
    snapshot.nodes.map(({ key, position, size }) => [
      key,
      {
        left: position.x - size.width / 2,
        right: position.x + size.width / 2,
        top: position.y - size.height / 2,
        bottom: position.y + size.height / 2
      }
    ])
  )
  const view = () => engine.viewSnapshot()
  const layer = createGroupBackgroundLayer({
    snapshot: view,
    padding: 28,
    nestedPadding: 24
  })
  const open = (view().groups ?? []).filter(
    ({ collapsed, visibleNodeKeys }) => !collapsed && visibleNodeKeys.length > 0
  )
  const drawn = layer.svg!({
    snapshot,
    viewport: engine.getViewport()
  } as never) as readonly {
    x: number
    y: number
    width: number
    height: number
  }[]
  expect(drawn).toHaveLength(open.length)
  const boxes = open.map((group, index) => {
    const { x, y, width, height } = drawn[index]!
    return {
      id: group.id,
      parentId: group.parentId,
      nodeKeys: group.visibleNodeKeys,
      left: x,
      top: y,
      right: x + width,
      bottom: y + height
    }
  })
  return { nodes, boxes }
}

/** Everything that makes the boxes of open groups hard to read. */
function problems(engine: GraphEngine): string[] {
  const { nodes, boxes } = picture(engine)
  const found: string[] = []
  const parents = new Map(boxes.map(({ id, parentId }) => [id, parentId]))
  const isInside = (inner: string, outer: string) => {
    for (let id = parents.get(inner); id !== undefined; id = parents.get(id))
      if (id === outer) return true
    return false
  }
  for (const [index, a] of boxes.entries()) {
    for (const b of boxes.slice(index + 1))
      if (!isInside(a.id, b.id) && !isInside(b.id, a.id) && overlap(a, b))
        found.push(`${a.id} overlaps ${b.id}`)
    for (const [key, node] of nodes)
      if (!a.nodeKeys.includes(key) && overlap(a, node))
        found.push(`${key} is in ${a.id}`)
  }
  const all = [...nodes]
  for (const [index, [a, box]] of all.entries())
    for (const [b, other] of all.slice(index + 1))
      if (overlap(box, other)) found.push(`${a} overlaps ${b}`)
  return found
}

async function arrange(
  graph: RawGraph,
  groups: GraphViewGroup[],
  layout: CustomGraphLayout,
  collapsedGroupIds: string[] = []
) {
  const engine = createGraphEngine({ graph })
  engine.setViewGroups({ groups, collapsedGroupIds })
  await engine.startLayout(layout).finished
  return engine
}

const directions: readonly HierarchicalLayoutDirection[] = [
  'TB',
  'LR',
  'BT',
  'RL'
]
const chain: RawGraph = {
  nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
  edges: [
    ['a', 'b'],
    ['b', 'c'],
    ['c', 'd']
  ].map(([source, target]) => ({
    id: source! + target!,
    source: source!,
    target: target!,
    directed: true
  }))
}
/** Two teams that hand the work back and forth. */
const teams = [
  { id: 'one', nodeIds: ['a', 'c'] },
  { id: 'two', nodeIds: ['b', 'd'] }
]

describe('hierarchical layout with open groups', () => {
  it.each(directions)(
    'keeps the boxes of two teams apart in %s',
    async (direction) => {
      const engine = await arrange(
        chain,
        teams,
        createHierarchicalLayout({ direction })
      )
      expect(problems(engine)).toEqual([])
      const axis = direction === 'LR' || direction === 'RL' ? 'x' : 'y'
      const places = engine
        .viewSnapshot()
        .nodes.map(({ position }) => position![axis])
      const sorted = [...places].sort((a, b) => a - b)
      expect(places).toEqual(
        direction === 'LR' || direction === 'TB' ? sorted : sorted.reverse()
      )
      engine.destroy()
    }
  )

  it('keeps boxes, foreign nodes and routes apart in 300 random graphs', async () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { graph, groups, acyclic } = randomGraph(seed)
      const direction = directions[(seed >> 1) % 4]!
      const engine = await arrange(
        graph,
        groups,
        createHierarchicalLayout({ direction })
      )
      expect(problems(engine), `seed ${seed}`).toEqual([])

      const { nodes } = picture(engine)
      const centers = new Map(
        engine.viewSnapshot().nodes.map(({ key, position }) => [key, position!])
      )
      const routes = new Map(
        engine
          .getLayoutArtifacts()
          .edgeRoutes?.map(({ key, points }) => [key, points])
      )
      const { edges } = engine.viewSnapshot()
      let back = 0
      for (const edge of edges) {
        if (edge.sourceKey === edge.targetKey) continue
        const source = centers.get(edge.sourceKey)!
        const target = centers.get(edge.targetKey)!
        if (acyclic) {
          const forward = {
            TB: target.y - source.y,
            BT: source.y - target.y,
            LR: target.x - source.x,
            RL: source.x - target.x
          }[direction]
          // Only edges between groups in a circle may lead back.
          if (forward <= 0) back += 1
        }
        const points = routes.get(edge.key) ?? [source, target]
        for (const [key, box] of nodes)
          if (key !== edge.sourceKey && key !== edge.targetKey)
            for (let at = 1; at < points.length; at++)
              for (let step = 0; step <= 40; step++) {
                const x =
                  points[at - 1]!.x +
                  ((points[at]!.x - points[at - 1]!.x) * step) / 40
                const y =
                  points[at - 1]!.y +
                  ((points[at]!.y - points[at - 1]!.y) * step) / 40
                if (
                  x > box.left &&
                  x < box.right &&
                  y > box.top &&
                  y < box.bottom
                )
                  throw new Error(`seed ${seed}: ${edge.key} crosses ${key}`)
              }
      }
      expect(back, `seed ${seed}`).toBeLessThanOrEqual(edges.length / 10)
      engine.destroy()
    }
  }, 60_000)

  it.each(directions)(
    'keeps foreign nodes out of deeply nested boxes in %s',
    async (direction) => {
      // Their borders take more room than there is between two layers.
      const found: string[] = []
      for (const seed of [640, 814, 968, 1056, 1067, 1075, 1143, 1437, 1777]) {
        const { graph, groups } = randomGraph(seed)
        const engine = await arrange(
          graph,
          groups,
          createHierarchicalLayout({ direction })
        )
        found.push(...problems(engine).map((text) => `${seed}: ${text}`))
        engine.destroy()
      }
      expect(found).toEqual([])
    }
  )

  it('keeps foreign nodes out of the boxes when layers are close together', async () => {
    const found: string[] = []
    for (let seed = 1; seed <= 60; seed++) {
      const { graph, groups } = randomGraph(seed)
      const engine = await arrange(
        graph,
        groups,
        createHierarchicalLayout({ rankSpacing: 10 })
      )
      found.push(...problems(engine).map((text) => `${seed}: ${text}`))
      engine.destroy()
    }
    expect(found).toEqual([])
  })

  it.each(['direct', 'orthogonal', 'octilinear'] as const)(
    'leads %s edges around the groups that they do not belong to',
    async (edgeRouting) => {
      let passes = 0
      let foreign = 0
      for (let seed = 1; seed <= 20; seed++) {
        const { graph, groups } = steps(seed)
        const engine = await arrange(
          graph,
          groups,
          createHierarchicalLayout({ edgeRouting })
        )
        expect(problems(engine), `seed ${seed}`).toEqual([])
        expect(hiddenEdges(engine), `seed ${seed}`).toEqual([])
        const { boxes } = picture(engine)
        for (const edge of engine.viewSnapshot().edges)
          for (const box of boxes) {
            if (
              box.nodeKeys.includes(edge.sourceKey) ||
              box.nodeKeys.includes(edge.targetKey)
            )
              continue
            foreign += 1
            if (passesBox(lineOf(engine, edge), box)) passes += 1
          }
        engine.destroy()
      }
      expect(foreign).toBeGreaterThan(3_000)
      // Dagre led 46 direct and 33 orthogonal edges through.
      expect(passes).toBe(0)
    },
    60_000
  )

  it('moves a group out of the way of edges that have to pass it', async () => {
    let foreign = 0
    for (const edgeRouting of ['direct', 'orthogonal', 'octilinear'] as const)
      for (let seed = 1; seed <= 3; seed++) {
        const { graph, groups } = steps(seed, 30)
        const engine = await arrange(
          graph,
          groups,
          createHierarchicalLayout({ edgeRouting })
        )
        const name = `${edgeRouting}, seed ${seed}`
        expect(problems(engine), name).toEqual([])
        const { boxes } = picture(engine)
        const passes: string[] = []
        for (const edge of engine.viewSnapshot().edges) {
          const line = lineOf(engine, edge)
          for (const [index, box] of boxes.entries()) {
            if (
              box.nodeKeys.includes(edge.sourceKey) ||
              box.nodeKeys.includes(edge.targetKey)
            )
              continue
            foreign += 1
            if (passesBox(line, box)) passes.push(`${edge.key} box ${index}`)
          }
        }
        expect(passes, name).toEqual([])
        engine.destroy()
      }
    expect(foreign).toBeGreaterThan(40_000)
  }, 60_000)

  /** Turns some edges between groups round, so that groups form circles. */
  const inCircles = (seed: number, share: number) => {
    const { graph, groups } = steps(seed, 15)
    const next = random(seed * 6007 + 1)
    const groupOf = (id: unknown) => Math.floor(Number(String(id).slice(1)) / 8)
    const edges = graph.edges!.map((edge) =>
      groupOf(edge.source) !== groupOf(edge.target) && next() < share
        ? { ...edge, source: edge.target, target: edge.source }
        : edge
    )
    return { graph: { ...graph, edges }, groups }
  }
  const placesOf = (engine: GraphEngine) =>
    new Map(
      engine.viewSnapshot().nodes.map(({ key, position }) => [key, position!])
    )
  const leadingBack = (engine: GraphEngine): string[] => {
    const places = placesOf(engine)
    return engine
      .viewSnapshot()
      .edges.filter(
        ({ sourceKey, targetKey }) =>
          places.get(sourceKey)!.y >= places.get(targetKey)!.y
      )
      .map(({ key }) => key)
  }

  it('turns a few edges round, so that groups in a circle get an order', async () => {
    let turned = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { graph, groups } = inCircles(seed, 0.15)
      const engine = await arrange(graph, groups, createHierarchicalLayout())
      expect(problems(engine), `seed ${seed}`).toEqual([])
      const { boxes } = picture(engine)
      const { edges } = engine.viewSnapshot()
      const passes = edges.filter((edge) =>
        boxes.some(
          (box) =>
            !box.nodeKeys.includes(edge.sourceKey) &&
            !box.nodeKeys.includes(edge.targetKey) &&
            passesBox(lineOf(engine, edge), box)
        )
      )
      expect(passes, `seed ${seed}`).toEqual([])
      const back = leadingBack(engine).length
      expect(back, `seed ${seed}`).toBeLessThanOrEqual(edges.length / 10)
      turned += back
      engine.destroy()
    }
    expect(turned).toBeGreaterThan(20)
  }, 60_000)

  it('keeps the edges that lead back when the graph changes', async () => {
    const layout = createHierarchicalLayout({ keepOrder: true })
    for (let seed = 1; seed <= 6; seed++) {
      const { graph, groups } = inCircles(seed, 0.15)
      const engine = await arrange(graph, groups, layout)
      const before = leadingBack(engine)
      expect(before.length, `seed ${seed}`).toBeGreaterThan(0)
      engine.store.addNode({ id: 'new' })
      for (const [source, target] of [
        ['n100', 'new'],
        ['new', 'n20']
      ])
        engine.store.addEdge({
          id: `${source}-${target}`,
          source: source!,
          target: target!,
          directed: true
        })
      await engine.startLayout(layout).finished
      const after = new Set(leadingBack(engine))
      expect(
        before.filter((key) => !after.has(key)),
        `seed ${seed}`
      ).toEqual([])
      engine.destroy()
    }
  }, 60_000)

  it('ends a group before the next one begins, unless they form a circle', async () => {
    const edges = [
      ['a', 'b'],
      ['b', 'c'],
      ['a', 'd'],
      ['d', 'e']
    ]
    const extent = async (more: string[][]) => {
      const engine = await arrange(
        {
          nodes: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })),
          edges: [...edges, ...more].map(([source, target]) => ({
            id: source! + target!,
            source: source!,
            target: target!,
            directed: true
          }))
        },
        [
          { id: 'first', nodeIds: ['a', 'b', 'c'] },
          { id: 'second', nodeIds: ['d', 'e'] }
        ],
        createHierarchicalLayout()
      )
      expect(problems(engine)).toEqual([])
      const [first, second] = picture(engine).boxes
      engine.destroy()
      return { end: first!.bottom, start: second!.top }
    }
    const apart = await extent([])
    expect(apart.end).toBeLessThan(apart.start)
    const circle = await extent([['d', 'c']])
    expect(circle.end).toBeGreaterThan(circle.start)
  })

  it('gives a graph without open groups the same picture as before', () => {
    const { graph } = randomGraph(12)
    const snapshot = createGraphStore(graph).snapshot()
    const layout = createHierarchicalLayout()
    const output = { edgeRoutes: 'if-supported' } as const
    const plain = layout.run(snapshot, { output })
    expect(layout.run(snapshot, { output, groups: [] })).toEqual(plain)
    const padding = { top: 9, right: 9, bottom: 9, left: 9 }
    expect(
      layout.run(snapshot, {
        output,
        groups: [{ id: 'empty', nodeKeys: ['unknown'], padding }]
      })
    ).toEqual(plain)
  })

  it('works without measured nodes and rejects impossible groups', () => {
    const snapshot = createGraphStore(chain).snapshot()
    const padding = { top: 40, right: 28, bottom: 28, left: 28 }
    const run = (groups: LayoutGroup[]) =>
      createHierarchicalLayout().run(snapshot, { groups })
    const [a, b] = run([
      { id: 'one', nodeKeys: ['a', 'c'], padding },
      { id: 'two', nodeKeys: ['b', 'd'], padding }
    ]).positions
    expect(Math.abs(a!.position.x - b!.position.x)).toBeGreaterThan(32 + 56)

    const one = { id: 'one', nodeKeys: ['a'], padding }
    expect(() => run([one, one])).toThrow(/ids must be unique/)
    expect(() =>
      run([
        { ...one, parentId: 'two' },
        { ...one, id: 'two', parentId: 'one' }
      ])
    ).toThrow(/cycle/)
    expect(() => run([{ ...one, padding: { ...padding, top: NaN } }])).toThrow(
      RangeError
    )
    expect(() => run([{ ...one, padding: { ...padding, top: -1 } }])).toThrow(
      RangeError
    )
  })
})

/** Steps of a process in groups, which later groups build on. */
function steps(
  seed: number,
  groupCount = 6
): { graph: RawGraph; groups: GraphViewGroup[] } {
  const next = random(seed * 7919 + 1)
  const size = 8
  const count = groupCount * size
  const before = (index: number, from: number) =>
    from + Math.floor(next() * Math.max(1, index - from))
  const edges: NonNullable<RawGraph['edges']>[number][] = []
  const connect = (source: number, target: number) =>
    edges.push({
      id: `e${edges.length}`,
      source: `n${source}`,
      target: `n${target}`,
      directed: true
    })
  for (let index = 1; index < count; index++) {
    const start = index - (index % size)
    connect(before(index, index > start ? start : 0), index)
    if (next() < 0.2) connect(before(index, 0), index)
  }
  return {
    graph: {
      nodes: Array.from({ length: count }, (_, index) => ({ id: `n${index}` })),
      edges
    },
    groups: Array.from({ length: count / size }, (_, group) => ({
      id: `g${group}`,
      nodeIds: Array.from({ length: size }, (_, at) => `n${group * size + at}`)
    }))
  }
}

function lineOf(
  engine: GraphEngine,
  edge: { key: string; sourceKey: string; targetKey: string }
): readonly Point[] {
  const route = engine
    .getLayoutArtifacts()
    .edgeRoutes?.find(({ key }) => key === edge.key)
  if (route) return route.points
  const { nodes } = engine.viewSnapshot()
  return [edge.sourceKey, edge.targetKey].map(
    (key) => nodes.find((node) => node.key === key)!.position!
  )
}

function passesBox(points: readonly Point[], box: Box): boolean {
  return points.slice(1).some((to, at) => {
    const from = points[at]!
    return Array.from({ length: 101 }, (_, step) => step / 100).some(
      (share) => {
        const x = from.x + (to.x - from.x) * share
        const y = from.y + (to.y - from.y) * share
        return x > box.left && x < box.right && y > box.top && y < box.bottom
      }
    )
  })
}

/** Edges whose line passes behind a node that is not one of its ends. */
function hiddenEdges(engine: GraphEngine): string[] {
  const { nodes } = picture(engine)
  const { edges } = engine.viewSnapshot()
  const routes = new Map(
    engine
      .getLayoutArtifacts()
      .edgeRoutes?.map(({ key, points }) => [key, points])
  )
  const centers = new Map(
    engine.viewSnapshot().nodes.map(({ key, position }) => [key, position!])
  )
  return edges.flatMap(({ key: edge, sourceKey, targetKey }) => {
    if (sourceKey === targetKey) return []
    const points = routes.get(edge) ?? [
      centers.get(sourceKey)!,
      centers.get(targetKey)!
    ]
    return [...nodes].flatMap(([key, box]) => {
      if (key === sourceKey || key === targetKey) return []
      const isHit = points.slice(1).some((to, at) => {
        const from = points[at]!
        return Array.from({ length: 41 }, (_, step) => step / 40).some(
          (share) => {
            const x = from.x + (to.x - from.x) * share
            const y = from.y + (to.y - from.y) * share
            return (
              x > box.left && x < box.right && y > box.top && y < box.bottom
            )
          }
        )
      })
      return isHit ? [`${edge} is behind ${key}`] : []
    })
  })
}

describe('a direction of its own for a group', () => {
  it.each(['direct', 'orthogonal'] as const)(
    'keeps everything apart in 150 random graphs with %s edges',
    async (edgeRouting) => {
      for (let seed = 1; seed <= 150; seed++) {
        const { graph, groups } = randomGraph(seed)
        const direction = directions[(seed >> 1) % 4]!
        const engine = await arrange(
          graph,
          groups,
          createHierarchicalLayout({
            direction,
            edgeRouting,
            groupDirections: Object.fromEntries(
              groups.flatMap(({ id }, index) =>
                (seed + index) % 3 === 0
                  ? []
                  : [[id, directions[(seed + index) % 4]!]]
              )
            )
          })
        )
        expect(problems(engine), `seed ${seed}`).toEqual([])
        expect(hiddenEdges(engine), `seed ${seed}`).toEqual([])
        engine.destroy()
      }
    },
    60_000
  )

  /** Three stages from top to bottom, and the second one has three steps. */
  const stages: RawGraph = {
    nodes: ['start', 'build', 'test', 'pack', 'end'].map((id) => ({ id })),
    edges: [
      ['start', 'build'],
      ['build', 'test'],
      ['test', 'pack'],
      ['pack', 'end']
    ].map(([source, target]) => ({
      id: `${source}-${target}`,
      source: source!,
      target: target!,
      directed: true
    }))
  }
  const steps = [{ id: 'steps', nodeIds: ['build', 'test', 'pack'] }]
  const placesOf = (engine: GraphEngine) =>
    Object.fromEntries(
      engine.viewSnapshot().nodes.map(({ key, position }) => [key, position!])
    )

  it('runs from left to right inside a picture from top to bottom', async () => {
    const engine = await arrange(
      stages,
      steps,
      createHierarchicalLayout({ groupDirections: { steps: 'LR' } })
    )
    const { start, build, test, pack, end } = placesOf(engine)
    expect(new Set([build!.y, test!.y, pack!.y]).size).toBe(1)
    expect(build!.x).toBeLessThan(test!.x)
    expect(test!.x).toBeLessThan(pack!.x)
    expect(start!.y).toBeLessThan(build!.y)
    expect(end!.y).toBeGreaterThan(pack!.y)
    // The edges end at the steps and not at the middle of the box.
    const routes = engine.getLayoutArtifacts().edgeRoutes!
    const entry = routes.find(({ key }) => key === 'start-build')!.points
    expect(entry[entry.length - 1]).toEqual(build)
    expect(entry[entry.length - 2]!.x).toBe(build!.x)
    engine.destroy()
  })

  it('leaves the picture as it was without a matching open group', async () => {
    const plain = createHierarchicalLayout()
    const turned = createHierarchicalLayout({
      groupDirections: { steps: 'LR', unknown: 'BT' }
    })
    for (const [layout, collapsed] of [
      [turned, ['steps']],
      [createHierarchicalLayout({ groupDirections: { steps: 'TB' } }), []]
    ] as const) {
      const engines = await Promise.all(
        [plain, layout].map((layout) =>
          arrange(stages, steps, layout, [...collapsed])
        )
      )
      expect(placesOf(engines[1]!)).toEqual(placesOf(engines[0]!))
      for (const engine of engines) engine.destroy()
    }
  })

  it('is followed by the groups inside, unless they have their own', async () => {
    const nested = [
      { id: 'outer', nodeIds: ['start'] },
      { id: 'inner', parentId: 'outer', nodeIds: ['build', 'test', 'pack'] }
    ]
    const both = async (groupDirections: Record<string, 'LR' | 'TB'>) => {
      const engine = await arrange(
        stages,
        nested,
        createHierarchicalLayout({ groupDirections })
      )
      expect(problems(engine)).toEqual([])
      const { start, build, test } = placesOf(engine)
      engine.destroy()
      return [
        start!.x < build!.x ? 'LR' : 'TB',
        build!.x < test!.x ? 'LR' : 'TB'
      ]
    }
    expect(await both({ outer: 'LR' })).toEqual(['LR', 'LR'])
    expect(await both({ inner: 'LR' })).toEqual(['TB', 'LR'])
    expect((await both({ outer: 'LR', inner: 'TB' }))[1]).toBe('TB')
  })

  it('keeps the order and the place of a picture before', async () => {
    const layout = createHierarchicalLayout({
      keepOrder: true,
      groupDirections: { steps: 'LR' }
    })
    const engine = await arrange(stages, steps, layout)
    const before = placesOf(engine)
    await engine.startLayout(layout).finished
    const after = placesOf(engine)
    for (const [key, { x, y }] of Object.entries(before)) {
      expect(after[key]!.x).toBeCloseTo(x, 6)
      expect(after[key]!.y).toBeCloseTo(y, 6)
    }
    engine.destroy()
  })

  it('works without measured nodes and centers the picture', () => {
    const snapshot = createGraphStore(stages).snapshot()
    const padding = { top: 40, right: 28, bottom: 28, left: 28 }
    const { positions, bounds, provenance } = createHierarchicalLayout({
      center: { x: 100, y: 50 },
      groupDirections: { steps: 'LR' }
    }).run(snapshot, {
      groups: [{ id: 'steps', nodeKeys: ['build', 'test', 'pack'], padding }]
    })
    expect(positions.map(({ key }) => key)).toEqual(
      snapshot.nodes.map(({ key }) => key)
    )
    expect((bounds!.minX + bounds!.maxX) / 2).toBeCloseTo(100, 6)
    expect((bounds!.minY + bounds!.maxY) / 2).toBeCloseTo(50, 6)
    expect(provenance).toBeUndefined()
  })

  it('rejects unknown directions and compares the same ones as equal', () => {
    expect(() =>
      createHierarchicalLayout({ groupDirections: { steps: 'left' as never } })
    ).toThrow(/group "steps" must be one of/)
    expect(() =>
      createHierarchicalLayout({ groupDirections: 'LR' as never })
    ).toThrow(TypeError)
    const key = (groupDirections: Record<string, 'LR' | 'TB'>) =>
      createHierarchicalLayout({ groupDirections }).configurationKey
    expect(key({ a: 'LR', b: 'TB' })).toBe(key({ b: 'TB', a: 'LR' }))
    expect(key({ a: 'LR' })).not.toBe(key({ a: 'TB' }))
    expect(key({})).toBe(createHierarchicalLayout().configurationKey)
    const { options } = createHierarchicalLayout({
      groupDirections: { a: 'LR' }
    })
    expect(options.groupDirections).toEqual({ a: 'LR' })
  })
})

describe('open groups in the context of a layout', () => {
  const nested = [
    { id: 'outer', nodeIds: ['a'] },
    { id: 'inner', parentId: 'outer', nodeIds: ['b'] },
    { id: 'closed', nodeIds: ['c', 'd'] }
  ]

  /** A layout from before groups were passed on. */
  function custom(run = vi.fn()) {
    const layout: GraphLayout = {
      name: 'custom',
      capabilities: { nodeGeometry: 'optional' },
      run(snapshot, context) {
        run(context)
        const width = snapshot.nodes.length - 1
        return {
          bounds: { minX: 0, minY: 0, maxX: width, maxY: 0, width, height: 0 },
          positions: snapshot.nodes.map(({ id, key }, x) => ({
            id,
            key,
            position: { x, y: 0 }
          }))
        }
      }
    }
    return { layout, context: () => run.mock.calls[0]![0] as LayoutRunContext }
  }

  it('describes open groups and leaves out closed ones', async () => {
    const { layout, context } = custom()
    const engine = await arrange(chain, nested, layout, ['closed'])
    expect(context().groups).toEqual([
      {
        id: 'outer',
        nodeKeys: ['a', 'b'],
        padding: { top: 64, right: 52, bottom: 52, left: 52 }
      },
      {
        id: 'inner',
        parentId: 'outer',
        nodeKeys: ['b'],
        padding: { top: 40, right: 28, bottom: 28, left: 28 }
      }
    ])
    expect(Object.isFrozen(context().groups)).toBe(true)
    // Only a layout that asks for groups gets measured nodes because of them.
    expect(context().geometry).toBeUndefined()
    engine.destroy()
  })

  it('has no groups when none is open', async () => {
    const { layout, context } = custom()
    const engine = await arrange(chain, teams, layout, ['one', 'two'])
    expect(context()).not.toHaveProperty('groups')
    engine.destroy()
  })

  it('describes closed groups with their node and their members', async () => {
    const { layout, context } = custom()
    const engine = await arrange(chain, nested, layout, ['closed', 'inner'])
    const closed: readonly LayoutClosedGroup[] = context().closedGroups!
    const [inner, other] = closed
    expect(closed).toHaveLength(2)
    expect(inner!.id).toBe('inner')
    expect(inner!.parentId).toBe('outer')
    expect(inner!.memberKeys).toEqual(['b'])
    expect(other).not.toHaveProperty('parentId')
    expect(other!.memberKeys).toEqual(['c', 'd'])
    // Without a name, a group is called by its id.
    expect(other!.label).toBe('closed')
    const { nodes } = engine.viewSnapshot()
    for (const { nodeKey, label } of closed)
      expect(nodes.find(({ key }) => key === nodeKey)?.label).toBe(label)
    expect(Object.isFrozen(closed)).toBe(true)
    engine.destroy()
  })

  it('leaves out closed groups that are not on screen', async () => {
    const { layout, context } = custom()
    // The closed outer group hides the closed group inside it.
    let engine = await arrange(chain, nested, layout, ['outer', 'inner'])
    expect(context().closedGroups?.map(({ id }) => id)).toEqual(['outer'])
    engine.destroy()

    const open = custom()
    engine = await arrange(chain, nested, open.layout)
    expect(open.context()).not.toHaveProperty('closedGroups')
    engine.destroy()
  })

  it('tells which layouts keep group boxes apart', () => {
    const hierarchical = createHierarchicalLayout()
    const asked: LayoutCapabilities = hierarchical.capabilities
    expect(asked.groups).toBe(true)
    expect(hierarchical.capabilities.groups).toBe(true)
    const pipeline = (layout: GraphLayout) =>
      createLayoutPipeline({ positions: { layout } })
    expect(pipeline(hierarchical).capabilities.groups).toBe(true)
    expect(pipeline(createTreeLayout()).capabilities.groups).toBeUndefined()
  })

  it('reaches the stages of a pipeline and a Worker', async () => {
    const engine = await arrange(
      chain,
      teams,
      createLayoutPipeline({
        positions: { layout: createHierarchicalLayout() }
      })
    )
    expect(problems(engine)).toEqual([])
    engine.destroy()

    const { layout, context } = custom()
    const closing = await arrange(
      chain,
      nested,
      createLayoutPipeline({ positions: { layout } }),
      ['closed']
    )
    expect(context().closedGroups?.map(({ id }) => id)).toEqual(['closed'])
    closing.destroy()

    const groups: readonly LayoutGroup[] = Object.freeze([
      {
        id: 'one',
        nodeKeys: ['a'],
        padding: { top: 1, right: 2, bottom: 3, left: 4 }
      }
    ])
    const snapshot = createGraphStore(chain).snapshot()
    expect(createLayoutWorkerInput(snapshot, { groups }).groups).toEqual(groups)
    const closedGroups: readonly LayoutClosedGroup[] = Object.freeze([
      { id: 'two', label: 'Two', nodeKey: 'c', memberKeys: ['x', 'y'] }
    ])
    const input = createLayoutWorkerInput(snapshot, { closedGroups })
    expect(input.closedGroups).toEqual(closedGroups)
    expect(structuredClone(input).closedGroups).toEqual(closedGroups)
    const empty = createLayoutWorkerInput(snapshot, {})
    expect(empty).not.toHaveProperty('groups')
    expect(empty).not.toHaveProperty('closedGroups')
  })
})
