import { describe, expect, it } from 'vitest'
import {
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE,
  resolveEdgeGroups,
  type EdgeGroups,
  type Point,
  type RawEdge
} from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphViewGroup
} from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  type HierarchicalLayoutOptions
} from '@graphspotlight/layouts'
import {
  createViewport,
  resolveEdgeGeometries,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const edge = (
  source: string,
  target: string,
  groups?: EdgeGroups
): RawEdge => ({
  id: `${source}-${target}`,
  source,
  target,
  directed: true,
  ...(groups && { attributes: { [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: groups } })
})

const PADDING = 20

function setup(
  nodes: Record<string, Point | null>,
  edges: RawEdge[],
  groups: GraphViewGroup[],
  collapsedGroupIds: string[] = []
) {
  let picture: RenderSnapshot | undefined
  const engine = createGraphEngine({
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render(snapshot) {
        picture = snapshot
      },
      pick: () => null
    },
    graph: {
      nodes: Object.entries(nodes).map(([id, position]) => ({
        id,
        ...(position && { position })
      })),
      edges
    },
    viewport: createViewport({ width: 800, height: 600, zoom: 1 }),
    // The story of this test runs in a browser, where only elements have a size.
    resizeObserverFactory: null
  })
  pictures.set(engine, () => picture!)
  engine.mount({} as HTMLElement)
  engine.setViewGroups({ groups, collapsedGroupIds })
  engine.setGroupBoxPadding({ padding: PADDING, nestedPadding: 0 })
  return engine
}

const pictures = new WeakMap<object, () => RenderSnapshot>()

/** What the engine passes to its renderer. */
function pictureOf(engine: GraphEngine): RenderSnapshot {
  engine.render()
  return pictures.get(engine)!()
}

/** The box around the nodes of a group, as it is drawn. */
function boxOf(engine: GraphEngine, id: string) {
  const { visibleNodeKeys } = engine
    .viewSnapshot()
    .groups!.find((group) => group.id === id)!
  const nodes = pictureOf(engine).nodes.filter(({ key }) =>
    visibleNodeKeys.includes(key)
  )
  const side = (axis: 'x' | 'y', way: 1 | -1) =>
    way *
      Math.max(
        ...nodes.map(({ position, radius }) => way * position[axis] + radius)
      ) +
    way * PADDING
  return {
    left: side('x', -1),
    right: side('x', 1),
    top: side('y', -1),
    bottom: side('y', 1)
  }
}

function drawn(engine: GraphEngine, id: string) {
  const snapshot = pictureOf(engine)
  const path = resolveEdgeGeometries(snapshot).get(id)!
  const { center } = snapshot.viewport
  if (!('points' in path)) throw Error(`${id} is no polyline`)
  return path.points.map(({ x, y }) => ({
    x: x - 400 + center.x,
    y: y - 300 + center.y
  }))
}

function expectOnBorder(
  { x, y }: Point,
  { left, right, top, bottom }: ReturnType<typeof boxOf>
) {
  expect(x).toBeGreaterThan(left - 0.01)
  expect(x).toBeLessThan(right + 0.01)
  expect(y).toBeGreaterThan(top - 0.01)
  expect(y).toBeLessThan(bottom + 0.01)
  const distance = Math.min(x - left, right - x, y - top, bottom - y)
  expect(Math.abs(distance)).toBeLessThan(0.01)
}

describe('naming a group in an edge', () => {
  const members: Record<string, Set<string>> = {
    team: new Set(['a', 'b']),
    all: new Set(['a', 'b', 'c'])
  }
  const resolve = (source: string, target: string, value: unknown) =>
    resolveEdgeGroups(
      {
        sourceKey: source,
        targetKey: target,
        attributes: { [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: value as EdgeGroups }
      },
      (id) => members[id]
    )

  it('counts only when the group holds this end and not the other', () => {
    expect(resolve('c', 'a', { target: 'team' })).toEqual({ target: 'team' })
    expect(resolve('a', 'c', { source: 'team' })).toEqual({ source: 'team' })
    expect(resolve('c', 'a', { source: 'team' })).toBeUndefined()
    expect(resolve('c', 'a', { target: 'all' })).toBeUndefined()
    expect(resolve('c', 'a', { target: 'unknown' })).toBeUndefined()
    expect(resolve('a', 'b', { source: 'team', target: 'team' })).toEqual(
      undefined
    )
  })

  it('ignores everything else', () => {
    for (const value of [undefined, null, 'team', 7, [], { target: 7 }])
      expect(resolve('c', 'a', value)).toBeUndefined()
  })
})

describe('drawing an edge to a group', () => {
  const places = {
    out: { x: -300, y: 0 },
    a: { x: 0, y: -50 },
    b: { x: 100, y: 50 }
  }
  const team: GraphViewGroup = { id: 'team', nodeIds: ['a', 'b'] }
  const toTeam = edge('out', 'b', { target: 'team' })

  it('ends at the box, on the way to its middle', () => {
    const engine = setup(places, [toTeam], [team])
    const points = drawn(engine, 'out-b')
    expect(points).toHaveLength(2)
    const box = boxOf(engine, 'team')
    expectOnBorder(points[1]!, box)
    expect(points[1]!.x).toBeCloseTo(box.left, 6)
    expect(points[1]!.y).toBeCloseTo(0, 6)
  })

  it('starts at the box as well, and follows when nodes move', () => {
    const engine = setup(places, [edge('a', 'out', { source: 'team' })], [team])
    expectOnBorder(drawn(engine, 'a-out')[0]!, boxOf(engine, 'team'))
    const before = boxOf(engine, 'team')
    engine.store.updateNodePosition('b', { x: 100, y: 400 })
    const after = boxOf(engine, 'team')
    expect(after.bottom).toBeGreaterThan(before.bottom + 300)
    expectOnBorder(drawn(engine, 'a-out')[0]!, after)
  })

  it('connects two groups', () => {
    const engine = setup(
      { ...places, c: { x: 100, y: 500 } },
      [edge('a', 'c', { source: 'team', target: 'other' })],
      [team, { id: 'other', nodeIds: ['c'] }]
    )
    const points = drawn(engine, 'a-c')
    expectOnBorder(points[0]!, boxOf(engine, 'team'))
    expectOnBorder(points.at(-1)!, boxOf(engine, 'other'))
  })

  it('ends at the node of a closed group', () => {
    const engine = setup(places, [toTeam], [team], ['team'])
    const { edges, nodes } = pictureOf(engine)
    expect(nodes).toHaveLength(2)
    expect(edges).toHaveLength(1)
    expect(edges[0]!.targetAnchor).toBeUndefined()
    expect(edges[0]!.targetPoint).toEqual(
      nodes.find(({ key }) => key === edges[0]!.targetKey)!.position
    )
  })

  it('still ends at an open group when the other end is closed', () => {
    const from = { id: 'from', nodeIds: ['out', 'far'] }
    const engine = setup(
      { ...places, far: { x: -300, y: 100 } },
      [toTeam, edge('far', 'a', { target: 'team' })],
      [team, from],
      ['from']
    )
    // Both edges go to the box, but to different nodes in it.
    for (const { targetAnchor } of pictureOf(engine).edges)
      expectOnBorder(targetAnchor!, boxOf(engine, 'team'))
    const mixed = pictureOf(
      setup(
        { ...places, far: { x: -300, y: 100 } },
        [toTeam, edge('far', 'b')],
        [team, from],
        ['from']
      )
    )
    expect(mixed.edges).toHaveLength(1)
    expect(mixed.edges[0]!.targetAnchor).toBeUndefined()
  })

  it('ends at the node while the box covers the other end', () => {
    const engine = setup({ ...places, out: { x: 50, y: 0 } }, [toTeam], [team])
    expect(pictureOf(engine).edges[0]!.targetPoint).toEqual(places.b)
  })

  it('ends at the node when nobody has set groups', () => {
    const engine = setup(places, [toTeam], [])
    expect(pictureOf(engine).edges[0]).toMatchObject({
      sourcePoint: places.out,
      targetPoint: places.b
    })
  })

  it('leaves the saved graph as it is', () => {
    const engine = setup(places, [toTeam], [team])
    const [saved] = engine.snapshot().edges
    expect(saved).toMatchObject({ source: 'out', target: 'b' })
    expect(saved!.attributes).toEqual(toTeam.attributes)
  })
})

describe('layouts with edges to groups', () => {
  const groups: GraphViewGroup[] = [
    { id: 'g', nodeIds: ['a', 'b', 'c'] },
    { id: 'h', nodeIds: ['x'] },
    { id: 'inner', parentId: 'h', nodeIds: ['y', 'z'] }
  ]
  const edges = [
    edge('start', 'b', { target: 'g' }),
    edge('a', 'b'),
    edge('b', 'c'),
    edge('a', 'end', { source: 'g' }),
    edge('c', 'y', { source: 'g', target: 'inner' }),
    edge('x', 'z', { target: 'inner' }),
    edge('start', 'z', { target: 'inner' })
  ]
  const nodes = Object.fromEntries(
    ['start', 'a', 'b', 'c', 'x', 'y', 'z', 'end'].map((id) => [id, null])
  )
  const hierarchical = (options: HierarchicalLayoutOptions) =>
    createHierarchicalLayout(options)
  const layouts = {
    'hierarchical, down': () => hierarchical({ direction: 'TB' }),
    'hierarchical, right': () => hierarchical({ direction: 'LR' }),
    'hierarchical, up, orthogonal': () =>
      hierarchical({ direction: 'BT', edgeRouting: 'orthogonal' }),
    'hierarchical with a turned group': () =>
      hierarchical({ direction: 'TB', groupDirections: { g: 'LR' } })
  }

  it.each(Object.entries(layouts))(
    '%s: every edge ends at its box',
    async (_, create) => {
      const engine = setup(nodes, edges, groups)
      await engine.startLayout(create()).finished
      for (const { id, attributes } of edges) {
        const ends = attributes?.[GRAPHORA_EDGE_GROUPS_ATTRIBUTE] as
          EdgeGroups | undefined
        if (!ends) continue
        const points = drawn(engine, String(id))
        if (ends.source) expectOnBorder(points[0]!, boxOf(engine, ends.source))
        if (ends.target)
          expectOnBorder(points.at(-1)!, boxOf(engine, ends.target))
      }
    }
  )

  it('puts what follows a group after all of its nodes', async () => {
    const engine = setup(nodes, edges, groups)
    await engine.startLayout(hierarchical({ direction: 'TB' })).finished
    const box = boxOf(engine, 'g')
    const y = (id: string) => engine.store.getNode(id)!.position!.y
    expect(y('start')).toBeLessThan(box.top)
    // Its edge starts at the first node of the group.
    expect(y('end')).toBeGreaterThan(box.bottom)
  })
})

it('ends at the box in 80 random graphs', async () => {
  let seed = 7
  const below = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 2 ** 32) * limit)
  }
  let checked = 0
  for (let round = 0; round < 80; round++) {
    const ids = Array.from({ length: 6 + below(10) }, (_, i) => `n${i}`)
    const groupOf = ids.map(() => below(4))
    const groups = [1, 2, 3].map((group): GraphViewGroup => ({
      id: `g${group}`,
      // Sometimes one group lies inside another one.
      ...(group > 1 && round % 3 === 0 && { parentId: `g${group - 1}` }),
      nodeIds: ids.filter((_, index) => groupOf[index] === group)
    }))
    const edges = new Map<string, RawEdge>()
    for (let i = 0; i < ids.length * 1.5; i++) {
      const [source, target] = [below(ids.length), below(ids.length)]
      if (source === target) continue
      const item = edge(ids[source]!, ids[target]!, {
        ...(below(2) && { source: `g${groupOf[source]}` }),
        ...(below(2) && { target: `g${groupOf[target]}` })
      })
      edges.set(String(item.id), item)
    }
    const engine = setup(
      Object.fromEntries(ids.map((id) => [id, null])),
      [...edges.values()],
      groups
    )
    await engine.startLayout(
      createHierarchicalLayout({
        direction: (['TB', 'BT', 'LR', 'RL'] as const)[round % 4],
        edgeRouting: round % 2 ? 'orthogonal' : 'direct'
      })
    ).finished
    const open = new Map(
      engine
        .viewSnapshot()
        .groups!.map(({ id, visibleNodeKeys }) => [
          id,
          new Set<string>(visibleNodeKeys)
        ])
    )
    for (const item of engine.viewSnapshot().edges) {
      const ends = resolveEdgeGroups(item, (id) => open.get(id))
      const { sourceAnchor, targetAnchor } = pictureOf(engine).edges.find(
        ({ key }) => key === item.key
      )!
      expect(sourceAnchor !== undefined).toBe(ends?.source !== undefined)
      expect(targetAnchor !== undefined).toBe(ends?.target !== undefined)
      if (sourceAnchor)
        expectOnBorder(sourceAnchor, boxOf(engine, ends!.source!))
      if (targetAnchor)
        expectOnBorder(targetAnchor, boxOf(engine, ends!.target!))
      checked += Number(ends !== undefined)
    }
  }
  expect(checked).toBeGreaterThan(200)
})
