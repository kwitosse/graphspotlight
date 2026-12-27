import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type GraphSnapshot,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  findLayoutRuleConflicts,
  type HierarchicalLayoutDirection,
  type HierarchicalLayoutOptions,
  type LayoutGeometrySnapshot,
  type LayoutGroup,
  type LayoutResult
} from '@graphspotlight/layouts'

const card = { width: 90, height: 36 }
const directions: HierarchicalLayoutDirection[] = ['TB', 'BT', 'LR', 'RL']
const routings = ['direct', 'orthogonal'] as const

function graphOf(links: readonly string[], more: readonly string[] = []) {
  const ids = new Set([...links.flatMap((link) => link.split('>')), ...more])
  const graph: RawGraph = {
    nodes: [...ids].map((id) => ({ id })),
    edges: links.map((id) => {
      const [source, target] = id.split('>')
      return { id, source: source!, target: target!, directed: true }
    })
  }
  return createGraphStore(graph).snapshot()
}

function cards(snapshot: GraphSnapshot): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 1
    },
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: card,
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    })),
    labels: []
  }
}

function arrange(
  snapshot: GraphSnapshot,
  options: HierarchicalLayoutOptions,
  groups?: readonly LayoutGroup[],
  previousPositions?: LayoutResult['positions']
) {
  const result = createHierarchicalLayout(options).run(snapshot, {
    geometry: cards(snapshot),
    output: { edgeRoutes: 'required' },
    ...(groups && { groups }),
    ...(previousPositions && { previousPositions })
  })
  const direction = options.direction ?? 'TB'
  const isHorizontal = direction === 'LR' || direction === 'RL'
  const forward = direction === 'TB' || direction === 'LR' ? 1 : -1
  const places = new Map(
    result.positions.map(({ id, position }) => [String(id), position])
  )
  const at = (id: string) => places.get(id)!
  return {
    result,
    at,
    /** Grows from layer to layer. */
    layer: (id: string) => (isHorizontal ? at(id).x : at(id).y) * forward,
    across: (id: string) => (isHorizontal ? at(id).y : at(id).x),
    routes: new Map(
      result.edgeRoutes?.mode === 'replace'
        ? result.edgeRoutes.items.map((route) => [
            String(route.id),
            (route as { points: readonly Point[] }).points
          ])
        : []
    )
  }
}
type Picture = ReturnType<typeof arrange>

function random(seed: number): () => number {
  let state = seed * 7919 + 1
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

/** A graph of 24 nodes, in which about every seventh edge leads back. */
function randomGraph(seed: number) {
  const next = random(seed)
  const pick = (count: number) => Math.floor(next() * count)
  const links = new Set<string>()
  while (links.size < 30) {
    const [a, b] = [pick(24), pick(24)]
    if (a === b) continue
    const [from, to] = next() < 0.15 ? [a, b] : [a, b].sort((x, y) => x - y)
    links.add(`n${from}>n${to}`)
  }
  const ids = Array.from({ length: 24 }, (_, index) => `n${index}`)
  /** Different nodes that no earlier call returned. */
  const left = [...ids]
  const take = (count: number) =>
    Array.from({ length: count }, () => left.splice(pick(left.length), 1)[0]!)
  return { ids, links: [...links], take }
}

/** Whether a part of a line lies inside a card. */
function crossesCard(a: Point, b: Point, center: Point): boolean {
  let from = 0
  let to = 1
  for (const [axis, half] of [
    ['x', card.width / 2 - 0.5],
    ['y', card.height / 2 - 0.5]
  ] as const) {
    const start = a[axis] - center[axis]
    const step = b[axis] - a[axis]
    if (Math.abs(step) < 1e-9) {
      if (Math.abs(start) >= half) return false
      continue
    }
    const [near, far] = [(-half - start) / step, (half - start) / step].sort(
      (x, y) => x - y
    )
    from = Math.max(from, near!)
    to = Math.min(to, far!)
  }
  return from < to
}

/** Edges with a line behind a card that is not one of their own ends. */
function hiddenEdges(picture: Picture, links: readonly string[]): string[] {
  const nodes = picture.result.positions
  return links.filter((link) => {
    const [source, target] = link.split('>')
    if (source === target) return false
    const points = picture.routes.get(link) ?? [
      picture.at(source!),
      picture.at(target!)
    ]
    return points
      .slice(1)
      .some((point, index) =>
        nodes.some(
          ({ id, position }) =>
            id !== source &&
            id !== target &&
            crossesCard(points[index]!, point, position)
        )
      )
  })
}

function expectSound(picture: Picture, links: readonly string[]) {
  const { positions } = picture.result
  positions.forEach(({ id, position: a }, index) => {
    expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true)
    for (const { id: other, position: b } of positions.slice(0, index))
      expect(
        Math.abs(a.x - b.x) > card.width - 1e-6 ||
          Math.abs(a.y - b.y) > card.height - 1e-6,
        `${id} overlaps ${other}`
      ).toBe(true)
  })
  for (const [id, points] of picture.routes) {
    const [source, target] = id.split('>')
    expect(points[0]).toEqual(picture.at(source!))
    expect(points.at(-1)).toEqual(picture.at(target!))
  }
  expect(hiddenEdges(picture, links)).toEqual([])
}

const isSlanted = (points: readonly Point[]) =>
  points
    .slice(1)
    .some(
      (point, index) =>
        Math.abs(point.x - points[index]!.x) > 1e-6 &&
        Math.abs(point.y - points[index]!.y) > 1e-6
    )

describe('layers and order in the hierarchical layout', () => {
  it.each(directions)(
    'puts nodes into the first and the last layer in %s, also in separate parts',
    (direction) => {
      const links = ['a>b', 'b>c', 'c>d', 'x>y', 'c>x2', 'x2>d']
      const picture = arrange(graphOf(links, ['alone']), {
        direction,
        firstLayer: ['a', 'y', 'x2'],
        lastLayer: ['b', 'alone']
      })
      expectSound(picture, links)
      const layers = ['a', 'b', 'c', 'd', 'x', 'y', 'x2', 'alone'].map(
        picture.layer
      )
      for (const id of ['a', 'y', 'x2'])
        expect(picture.layer(id)).toBeCloseTo(Math.min(...layers))
      for (const id of ['b', 'alone'])
        expect(picture.layer(id)).toBeCloseTo(Math.max(...layers))
    }
  )

  it('leads an edge inside a layer straight to a neighbor and around others', () => {
    const links = ['a>b', 'b>c', 'a>c', 'a>d', 'c>e']
    for (const edgeRouting of routings) {
      const picture = arrange(graphOf(links), {
        edgeRouting,
        sameLayer: [['a', 'b', 'c']],
        nodeOrder: [['a', 'b', 'c']]
      })
      expectSound(picture, links)
      expect(picture.routes.has('a>b')).toBe(false)
      expect(picture.routes.get('a>c')!.length).toBe(4)
    }
  })

  it('places a node that only has edges in its layer next to its neighbor', () => {
    const links = [
      'root>a',
      'root>b',
      'root>c',
      'root>d',
      'a>a2',
      'b>b2',
      'c>c2',
      'd>d2',
      'b>twin'
    ]
    const picture = arrange(graphOf(links), { sameLayer: [['b', 'twin']] })
    expectSound(picture, links)
    expect(picture.routes.has('b>twin')).toBe(false)
  })

  it('follows all rules in random graphs with cycles', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { links, take } = randomGraph(seed)
      const snapshot = graphOf(links)
      const known = (ids: string[]) =>
        ids.filter((id) => snapshot.nodes.some((node) => node.id === id))
      const firstLayer = known(take(2))
      const lastLayer = known(take(2))
      const sameLayer = [known(take(3)), known(take(2))]
      const nodeOrder = [take(5), [...sameLayer[0]!].reverse()]
      const options: HierarchicalLayoutOptions = {
        direction: directions[seed % 4]!,
        edgeRouting: routings[seed % 2]!,
        packComponents: false,
        keepOrder: seed % 3 === 0,
        firstLayer,
        lastLayer,
        sameLayer,
        nodeOrder
      }
      const first = arrange(snapshot, options)
      const again = arrange(
        snapshot,
        options,
        undefined,
        first.result.positions
      )
      for (const picture of [first, again]) {
        expectSound(picture, links)
        const layers = snapshot.nodes.map(({ id }) => picture.layer(String(id)))
        for (const id of firstLayer)
          expect(picture.layer(id)).toBeCloseTo(Math.min(...layers))
        for (const id of lastLayer)
          expect(picture.layer(id)).toBeCloseTo(Math.max(...layers))
        for (const list of sameLayer)
          for (const id of list)
            expect(picture.layer(id)).toBeCloseTo(picture.layer(list[0]!))
        for (const list of nodeOrder)
          known(list).forEach((id, index, all) => {
            for (const before of all.slice(0, index))
              if (Math.abs(picture.layer(id) - picture.layer(before)) < 1)
                expect(picture.across(before)).toBeLessThan(picture.across(id))
          })
      }
    }
  })

  it('keeps an order that differs from the picture before', () => {
    const snapshot = graphOf(['root>a', 'root>b', 'root>c', 'root>d'])
    const before = arrange(snapshot, { keepOrder: true })
    const after = arrange(
      snapshot,
      { keepOrder: true, nodeOrder: [['d', 'a']] },
      undefined,
      before.result.positions
    )
    expect(after.across('d')).toBeLessThan(after.across('a'))
    expect(after.across('b')).toBeLessThan(after.across('c'))
  })

  it('follows the rules with open groups, and the groups stay apart', () => {
    const padding = { top: 24, right: 12, bottom: 12, left: 12 }
    let checked = 0
    for (let seed = 1; seed <= 40; seed++) {
      const { ids, links, take } = randomGraph(seed)
      const snapshot = graphOf(links, ids)
      const keyOf = new Map(
        snapshot.nodes.map(({ id, key }) => [String(id), key])
      )
      const members = [take(5), take(4)]
      const groups = members.map((nodes, index): LayoutGroup => ({
        id: `group ${index}`,
        nodeKeys: nodes.map((id) => keyOf.get(id)!),
        padding
      }))
      const [firstLayer, sameLayer] = [
        [members[0]![0]!, ...take(1)],
        [members[0]![1]!, members[1]![0]!, ...take(1)]
      ]
      // Both nodes are outside the groups, so nothing can speak against it.
      const nodeOrder = take(4)
      const picture = arrange(
        snapshot,
        {
          direction: directions[seed % 4]!,
          edgeRouting: routings[seed % 2]!,
          firstLayer,
          sameLayer: [sameLayer],
          nodeOrder: [nodeOrder],
          mainPath: seed % 2 ? take(3) : []
        },
        groups
      )
      expectSound(picture, [])
      const layers = ids.map(picture.layer)
      for (const id of firstLayer)
        expect(picture.layer(id)).toBeCloseTo(Math.min(...layers))
      for (const id of sameLayer)
        expect(picture.layer(id)).toBeCloseTo(picture.layer(sameLayer[0]!))
      nodeOrder.forEach((id, index) => {
        for (const before of nodeOrder.slice(0, index)) {
          if (Math.abs(picture.layer(id) - picture.layer(before)) > 1) continue
          checked++
          expect(picture.across(before)).toBeLessThan(picture.across(id))
        }
      })
      const frames = members.map((nodes) => {
        const x = nodes.map((id) => picture.at(id).x)
        const y = nodes.map((id) => picture.at(id).y)
        return {
          left: Math.min(...x) - card.width / 2 - padding.left,
          right: Math.max(...x) + card.width / 2 + padding.right,
          top: Math.min(...y) - card.height / 2 - padding.top,
          bottom: Math.max(...y) + card.height / 2 + padding.bottom
        }
      })
      frames.forEach((frame, index) => {
        for (const id of ids) {
          if (members[index]!.includes(id)) continue
          const { x, y } = picture.at(id)
          expect(
            x + card.width / 2 <= frame.left + 1e-6 ||
              x - card.width / 2 >= frame.right - 1e-6 ||
              y + card.height / 2 <= frame.top + 1e-6 ||
              y - card.height / 2 >= frame.bottom - 1e-6,
            `seed ${seed}: ${id} in group ${index}`
          ).toBe(true)
        }
      })
    }
    expect(checked).toBeGreaterThan(10)
  })

  it('ignores rules for nodes that are not in the graph', () => {
    const snapshot = graphOf(['a>b', 'a>c'])
    const plain = arrange(snapshot, {})
    const other = arrange(snapshot, {
      firstLayer: ['gone'],
      sameLayer: [['gone', 'too']],
      nodeOrder: [['gone', 'a']],
      mainPath: ['gone']
    })
    expect(other.result.positions).toEqual(plain.result.positions)
  })

  it('rejects rules that contradict each other or have a wrong type', () => {
    const create = (options: unknown) => () =>
      createHierarchicalLayout(options as HierarchicalLayoutOptions)
    expect(
      create({
        firstLayer: ['a'],
        sameLayer: [['a', 'b']],
        lastLayer: ['b']
      })
    ).toThrow(/first and the last layer/)
    expect(
      create({
        nodeOrder: [
          ['a', 'b', 'c'],
          ['c', 'a']
        ]
      })
    ).toThrow(/contradicts itself/)
    expect(create({ mainPath: ['a', 'b', 'a'] })).toThrow(/repeat/)
    expect(create({ firstLayer: 'a' })).toThrow(/firstLayer/)
    expect(create({ sameLayer: ['a'] })).toThrow(/sameLayer/)
    expect(create({ lastLayer: [null] })).toThrow(/lastLayer/)
    expect(create({ maxLeavesPerLayer: 0 })).toThrow(/maxLeavesPerLayer/)
    expect(create({ maxLayersPerRow: 1.5 })).toThrow(/maxLayersPerRow/)
  })

  it('says which rules it follows', () => {
    const { options } = createHierarchicalLayout({
      firstLayer: ['a'],
      lastLayer: [2],
      sameLayer: [['b', 'c']],
      nodeOrder: [['c', 'b']],
      mainPath: ['a', 'b'],
      maxLeavesPerLayer: 6,
      maxLayersPerRow: 8
    })
    expect(options.firstLayer).toEqual(['a'])
    expect(options.lastLayer).toEqual([2])
    expect(options.sameLayer).toEqual([['b', 'c']])
    expect(options.nodeOrder).toEqual([['c', 'b']])
    expect(options.mainPath).toEqual(['a', 'b'])
    expect(options.maxLeavesPerLayer).toBe(6)
    expect(options.maxLayersPerRow).toBe(8)
  })

  it('has the same configuration for equal rules in new arrays', () => {
    const create = (last: string) =>
      createHierarchicalLayout({ firstLayer: ['a'], lastLayer: [last] })
    expect(create('b').configurationKey).toBe(create('b').configurationKey)
    expect(create('b').configurationKey).not.toBe(create('c').configurationKey)
  })

  it('follows the rules in the engine', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: ['web', 'api', 'db', 'log'].map((id) => ({ id })),
        edges: ['web>api', 'api>db', 'web>log'].map((id) => {
          const [source, target] = id.split('>')
          return { id, source: source!, target: target!, directed: true }
        })
      }
    })
    await engine.startLayout(
      createHierarchicalLayout({ lastLayer: ['db', 'log'] })
    ).finished
    const y = (id: string) =>
      engine.snapshot().nodes.find((node) => node.id === id)!.position!.y
    expect(y('log')).toBeCloseTo(y('db'))
    engine.destroy()
  })
})

describe('the main path in the hierarchical layout', () => {
  const links = [
    'start>check',
    'check>pay',
    'pay>pack',
    'pack>ship',
    'ship>done',
    'check>reject',
    'pay>retry',
    'retry>pay',
    'reject>done',
    'pack>missing',
    'missing>pack',
    'start>help',
    'done>start'
  ]
  const mainPath = ['start', 'check', 'pay', 'pack', 'ship', 'done']

  it.each(directions)('is one straight line in %s', (direction) => {
    for (const edgeRouting of routings) {
      const picture = arrange(graphOf([...links].reverse()), {
        direction,
        edgeRouting,
        mainPath
      })
      expectSound(picture, links)
      mainPath.slice(1).forEach((id, index) => {
        const before = mainPath[index]!
        expect(picture.across(id)).toBeCloseTo(picture.across('start'))
        expect(picture.layer(id)).toBeGreaterThan(picture.layer(before))
        expect(picture.routes.has(`${before}>${id}`)).toBe(false)
      })
    }
  })

  it('is straight in random graphs, also where it skips layers', () => {
    let skipped = 0
    for (let seed = 1; seed <= 60; seed++) {
      const { links: all, take } = randomGraph(seed)
      const path = take(4).sort(
        (a, b) => Number(a.slice(1)) - Number(b.slice(1))
      )
      const graph = [
        ...new Set([
          ...all,
          ...path.slice(1).map((id, index) => `${path[index]}>${id}`)
        ])
      ]
      const picture = arrange(graphOf(graph), {
        direction: directions[seed % 4]!,
        edgeRouting: routings[seed % 2]!,
        mainPath: path
      })
      expectSound(picture, graph)
      path.slice(1).forEach((id, index) => {
        const before = path[index]!
        expect(picture.across(id)).toBeCloseTo(picture.across(path[0]!))
        if (picture.layer(id) - picture.layer(before) > 200) skipped++
        // Two edges between the same nodes run side by side.
        if (graph.includes(`${id}>${before}`)) return
        expect(picture.routes.has(`${before}>${id}`)).toBe(false)
      })
    }
    expect(skipped).toBeGreaterThan(10)
  })
})

describe('many leaves in the hierarchical layout', () => {
  const leaves = Array.from({ length: 17 }, (_, index) => `leaf${index}`)
  const links = [
    'root>hub',
    'root>other',
    'hub>next',
    'next>end',
    ...leaves.map((leaf) => `hub>${leaf}`)
  ]

  it.each(directions)('form a block in %s', (direction) => {
    for (const edgeRouting of routings)
      for (const maxLeavesPerLayer of [1, 3, 6]) {
        const picture = arrange(graphOf(links), {
          direction,
          edgeRouting,
          maxLeavesPerLayer
        })
        expectSound(picture, links)
        const layers = new Map<number, number>()
        for (const leaf of leaves) {
          const layer = Math.round(picture.layer(leaf))
          layers.set(layer, (layers.get(layer) ?? 0) + 1)
          expect(picture.layer(leaf)).toBeGreaterThan(picture.layer('hub'))
        }
        expect(layers.size).toBe(Math.ceil(17 / maxLeavesPerLayer))
        expect(Math.max(...layers.values())).toBe(maxLeavesPerLayer)
        if (edgeRouting === 'orthogonal')
          for (const points of picture.routes.values())
            expect(isSlanted(points)).toBe(false)
      }
  })

  it('form a block before a node that all of them lead to', () => {
    const inward = leaves.map((leaf) => `${leaf}>hub`)
    for (const edgeRouting of routings) {
      const picture = arrange(graphOf([...inward, 'hub>end']), {
        edgeRouting,
        maxLeavesPerLayer: 5
      })
      expectSound(picture, inward)
      for (const leaf of leaves)
        expect(picture.layer(leaf)).toBeLessThan(picture.layer('hub'))
    }
  })

  it('make a wide picture much narrower', () => {
    const width = (options: HierarchicalLayoutOptions) => {
      const { bounds } = arrange(graphOf(links), options).result
      return bounds!.maxX - bounds!.minX
    }
    expect(width({ maxLeavesPerLayer: 4 })).toBeLessThan(width({}) / 2.5)
  })

  it('stay in one layer up to the limit, with a label or with a rule', () => {
    const snapshot = graphOf(links)
    expect(arrange(snapshot, { maxLeavesPerLayer: 17 }).result).toEqual(
      arrange(snapshot, {}).result
    )
    const ruled = arrange(snapshot, {
      maxLeavesPerLayer: 6,
      lastLayer: ['leaf3']
    })
    expect(ruled.layer('leaf3')).toBeCloseTo(ruled.layer('end'))
    const labels = snapshot.edges.map(({ key, id }) => ({
      id: `label ${key}`,
      ownerType: 'edge' as const,
      ownerId: id,
      ownerKey: key,
      size: { width: 40, height: 14 },
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    }))
    const { positions } = createHierarchicalLayout({
      maxLeavesPerLayer: 6
    }).run(snapshot, { geometry: cards(snapshot), labelSizes: labels })
    const rows = positions
      .filter(({ id }) => leaves.includes(String(id)))
      .map(({ position }) => Math.round(position.y))
    expect(new Set(rows).size).toBe(1)
  })

  it('stay in their open group', () => {
    const snapshot = graphOf(links)
    const inside = leaves.slice(0, 9)
    const picture = arrange(snapshot, { maxLeavesPerLayer: 3 }, [
      {
        id: 'group',
        nodeKeys: snapshot.nodes
          .filter(({ id }) => inside.includes(String(id)))
          .map(({ key }) => key),
        padding: { top: 24, right: 12, bottom: 12, left: 12 }
      }
    ])
    expectSound(picture, links)
    const x = inside.map((leaf) => picture.at(leaf).x)
    for (const leaf of leaves.slice(9))
      expect(
        picture.at(leaf).x < Math.min(...x) ||
          picture.at(leaf).x > Math.max(...x)
      ).toBe(true)
  })

  it('keep their order when more of them come', () => {
    for (const direction of directions) {
      const options = { direction, keepOrder: true, maxLeavesPerLayer: 3 }
      const before = arrange(graphOf(links), options)
      const after = arrange(
        graphOf(['hub>new', ...[...links].reverse()]),
        options,
        undefined,
        before.result.positions
      )
      const order = (picture: Picture, ids: string[]) =>
        [...ids].sort(
          (a, b) =>
            Math.round(picture.layer(a) - picture.layer(b)) ||
            picture.across(a) - picture.across(b)
        )
      expect(order(after, [...leaves, 'new'])).toEqual([
        ...order(before, leaves),
        'new'
      ])
    }
  })
})

describe('rows of layers in the hierarchical layout', () => {
  const chain = Array.from(
    { length: 29 },
    (_, index) => `n${index}>n${index + 1}`
  )

  it.each(directions)('wrap a long chain in %s', (direction) => {
    for (const edgeRouting of routings) {
      const picture = arrange(graphOf(chain), {
        direction,
        edgeRouting,
        maxLayersPerRow: 8
      })
      expectSound(picture, chain)
      const rows = new Map<number, number>()
      for (let index = 0; index < 30; index++) {
        const row = Math.round(picture.across(`n${index}`))
        rows.set(row, (rows.get(row) ?? 0) + 1)
      }
      expect([...rows.keys()]).toEqual([...rows.keys()].sort((a, b) => a - b))
      expect([...rows.values()]).toEqual([8, 8, 7, 7])
      // Every row starts at the same place.
      expect(picture.layer('n8')).toBeCloseTo(picture.layer('n0'))
      expect(picture.layer('n23')).toBeCloseTo(picture.layer('n0'))
      for (const points of picture.routes.values())
        expect(isSlanted(points)).toBe(false)
    }
  })

  it('make a chain fit a screen', () => {
    const size = (options: HierarchicalLayoutOptions) => {
      const { bounds } = arrange(graphOf(chain), {
        direction: 'LR',
        ...options
      }).result
      return [bounds!.maxX - bounds!.minX, bounds!.maxY - bounds!.minY] as const
    }
    expect(size({})[0]).toBeGreaterThan(5000)
    const [width, height] = size({ maxLayersPerRow: 8 })
    expect(width).toBeLessThan(1400)
    expect(height).toBeLessThan(500)
  })

  it('keep random graphs readable, with all other rules', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { links, take } = randomGraph(seed)
      const graph = [
        ...links,
        ...Array.from({ length: 7 }, (_, index) => `n1>leaf${index}`)
      ]
      const [lastLayer, mainPath, sameLayer] = [take(2), take(3), take(2)]
      const picture = arrange(graphOf(graph), {
        direction: directions[seed % 4]!,
        edgeRouting: routings[(seed >> 2) % 2]!,
        maxLayersPerRow: 2 + (seed % 3),
        keepOrder: seed % 5 === 0,
        ...(seed % 2 && {
          maxLeavesPerLayer: 3,
          lastLayer,
          mainPath,
          sameLayer: [sameLayer]
        })
      })
      expectSound(picture, graph)
      expect(picture.routes.size).toBeGreaterThan(0)
    }
  })

  it('change nothing when all layers fit or groups are open', () => {
    const snapshot = graphOf(['a>b', 'b>c', 'a>c'])
    expect(arrange(snapshot, { maxLayersPerRow: 3 }).result).toEqual(
      arrange(snapshot, {}).result
    )
    const groups: LayoutGroup[] = [
      {
        id: 'group',
        nodeKeys: [snapshot.nodes[0]!.key],
        padding: { top: 9, right: 9, bottom: 9, left: 9 }
      }
    ]
    expect(arrange(snapshot, { maxLayersPerRow: 2 }, groups).result).toEqual(
      arrange(snapshot, {}, groups).result
    )
  })

  it('place the nodes in rows without routes as well', () => {
    const result = createHierarchicalLayout({
      direction: 'LR',
      maxLayersPerRow: 8
    }).run(graphOf(chain))
    expect(result.edgeRoutes).toBeUndefined()
    expect(
      new Set(result.positions.map(({ position }) => Math.round(position.y)))
        .size
    ).toBe(4)
  })
})

describe('rules that the data contradicts', () => {
  const find = (
    links: readonly string[],
    options: HierarchicalLayoutOptions,
    grouped?: readonly string[]
  ) => {
    const snapshot = graphOf(links)
    const groups = grouped && [
      {
        id: 'group',
        nodeKeys: snapshot.nodes
          .filter(({ id }) => grouped.includes(String(id)))
          .map(({ key }) => key),
        padding: { top: 9, right: 9, bottom: 9, left: 9 }
      }
    ]
    const { positions } = arrange(snapshot, options, groups).result
    return findLayoutRuleConflicts(options, positions)
  }

  it.each(directions)('are not reported when all hold in %s', (direction) => {
    const links = ['a>b', 'b>c', 'c>d', 'a>x', 'x>d', 'b>y', 'a>c']
    expect(
      find(links, {
        direction,
        mainPath: ['a', 'b', 'c', 'd', 'gone'],
        nodeOrder: [['x', 'b']]
      })
    ).toEqual([])
  })

  it.each(directions)(
    'name a main path inside one layer in %s',
    (direction) => {
      const [conflict, ...more] = find(['a>b', 'a>c', 'b>d'], {
        direction,
        mainPath: ['a', 'b', 'c']
      })
      expect(more).toEqual([])
      expect(conflict!.rule).toBe('mainPath')
      expect(conflict!.nodeIds).toHaveLength(1)
      expect(['b', 'c']).toContain(conflict!.nodeIds[0])
      expect(conflict!.message).toContain('"b", "c" share a layer.')
    }
  )

  it('name an order that would tear an open group apart', () => {
    const links = ['a>b', 'a>c', 'a>d']
    const options = { nodeOrder: [['b', 'c', 'd']] }
    expect(find(links, options)).toEqual([])
    // Both outer nodes are in the group, so the middle one has to give way.
    const conflicts = find(links, options, ['b', 'd'])
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]!.rule).toBe('nodeOrder')
    expect(conflicts[0]!.nodeIds).toContain('c')
  })

  it('are all found in random graphs, and nothing else', () => {
    let found = 0
    for (let seed = 1; seed <= 120; seed++) {
      const { links, take } = randomGraph(seed)
      const mainPath = take(3)
      const options = {
        direction: directions[seed % 4]!,
        mainPath,
        nodeOrder: [take(3)]
      }
      const picture = arrange(graphOf(links, mainPath), options)
      const conflicts = findLayoutRuleConflicts(
        options,
        picture.result.positions
      )
      const layers = mainPath.map((id) => Math.round(picture.layer(id)))
      const sharesLayer = new Set(layers).size < layers.length
      if (sharesLayer) found++
      expect(conflicts.map(({ rule }) => rule)).toEqual(
        sharesLayer ? ['mainPath'] : []
      )
    }
    expect(found).toBeGreaterThan(5)
  })
})
