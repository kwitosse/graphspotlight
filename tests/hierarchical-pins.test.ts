import { describe, expect, it } from 'vitest'
import { createGraphStore, type Point } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  findLayoutRuleConflicts,
  type HierarchicalLayoutDirection,
  type HierarchicalLayoutOptions,
  type LayoutLabelGeometry,
  type LayoutPins,
  type LayoutResult
} from '@graphspotlight/layouts'

const directions: HierarchicalLayoutDirection[] = ['TB', 'BT', 'LR', 'RL']
const card = { width: 90, height: 36 }
const none = { top: 0, right: 0, bottom: 0, left: 0 }

type Places = Readonly<Record<string, Point>>

function setUp(
  links: readonly string[],
  options: HierarchicalLayoutOptions = {},
  {
    more = [],
    sizeOf = () => card,
    names = false
  }: {
    more?: readonly string[]
    sizeOf?: (id: string) => typeof card
    names?: boolean
  } = {}
) {
  const ids = [
    ...new Set([...links.flatMap((link) => link.split('>')), ...more])
  ]
  const snapshot = createGraphStore({
    nodes: ids.map((id) => ({ id })),
    edges: links.map((id) => {
      const [source, target] = id.split('>')
      return { id, source: source!, target: target! }
    })
  }).snapshot()
  const layout = createHierarchicalLayout(options)
  const arrange = (pins: Places = {}) => {
    const result = layout.run(snapshot, {
      geometry: {
        units: 'world',
        provenance: {
          graphVersion: snapshot.version,
          styleRevision: 1,
          metricsRevision: 1
        },
        nodes: snapshot.nodes.map(({ id, key }) => ({
          id,
          key,
          size: sizeOf(String(id)),
          padding: none
        })),
        labels: []
      },
      ...(names && {
        labelSizes: snapshot.nodes.map(({ id, key }): LayoutLabelGeometry => ({
          id: `name ${id}`,
          ownerType: 'node',
          ownerId: id,
          ownerKey: key,
          size: { width: 120, height: 14 },
          padding: none
        }))
      }),
      fixedNodes: snapshot.nodes.flatMap(({ id, key }) =>
        pins[id] ? [{ id, key, position: pins[id] }] : []
      ),
      output: { edgeRoutes: 'if-supported' }
    })
    const places = Object.fromEntries(
      result.positions.map(({ id, position }) => [id, position])
    ) as Record<string, Point>
    const conflicts = findLayoutRuleConflicts(options, result.positions, {
      pinnedNodeIds: Object.keys(pins),
      edges: snapshot.edges
    }).filter(({ rule }) => rule === 'pinnedNodes')
    return { result, places, conflicts }
  }
  /** Pairs of nodes on top of each other, except for two pinned ones. */
  const overlaps = (places: Places, pins: Places) =>
    ids.flatMap((a, index) =>
      ids.slice(index + 1).filter((b) => {
        if (pins[a] && pins[b]) return false
        const [one, other] = [sizeOf(a), sizeOf(b)]
        return (
          Math.abs(places[a]!.x - places[b]!.x) <
            (one.width + other.width) / 2 - 0.01 &&
          Math.abs(places[a]!.y - places[b]!.y) <
            (one.height + other.height) / 2 - 0.01
        )
      })
    )
  return { ids, snapshot, arrange, overlaps }
}

/** The engine refuses a result whose bounds do not agree with their size. */
function expectExactBounds({ bounds }: LayoutResult) {
  expect(bounds!.width).toBe(bounds!.maxX - bounds!.minX)
  expect(bounds!.height).toBe(bounds!.maxY - bounds!.minY)
}

function createRandom(seed: number) {
  let state = seed
  return () => (state = (state * 48271) % 2147483647) / 2147483647
}

const shop = [
  'web>gateway',
  'app>gateway',
  'gateway>orders',
  'gateway>accounts',
  'gateway>catalog',
  'orders>payments',
  'orders>stock',
  'payments>bank',
  'payments>ledger',
  'catalog>search',
  'accounts>users'
]

describe('pinned nodes in the hierarchical layout', () => {
  it.each(directions)(
    'move the usual picture when they fit it in %s',
    (direction) => {
      const { ids, arrange } = setUp(shop, { direction })
      const usual = arrange()
      const pins = Object.fromEntries(
        ['orders', 'search', 'web'].map((id) => [
          id,
          { x: usual.places[id]!.x + 400, y: usual.places[id]!.y - 70 }
        ])
      )
      const { places, result, conflicts } = arrange(pins)
      for (const id of ids) {
        expect(places[id]!.x).toBeCloseTo(usual.places[id]!.x + 400)
        expect(places[id]!.y).toBeCloseTo(usual.places[id]!.y - 70)
      }
      expect(result.bounds!.minX).toBeCloseTo(usual.result.bounds!.minX + 400)
      expect(conflicts).toEqual([])
    }
  )

  it('hardly change the rest when they move a little', () => {
    const { ids, arrange, overlaps } = setUp(shop)
    const usual = arrange().places
    const pins = {
      gateway: usual.gateway!,
      stock: { x: usual.stock!.x + 30, y: usual.stock!.y + 15 },
      catalog: { x: usual.catalog!.x - 20, y: usual.catalog!.y }
    }
    const { places } = arrange(pins)
    expect(places).toMatchObject(pins)
    expect(overlaps(places, pins)).toEqual([])
    for (const id of ids)
      expect(
        Math.hypot(places[id]!.x - usual[id]!.x, places[id]!.y - usual[id]!.y)
      ).toBeLessThan(60)
  })

  it('decide the order of the others', () => {
    const { arrange } = setUp(['a>b', 'a>c', 'b>d', 'b>e', 'c>f', 'c>g'])
    const usual = arrange().places
    const [left, right] = [usual.b!, usual.c!]
    const { places, conflicts } = arrange({ a: usual.a!, b: right, c: left })
    // The children follow their parents to the other side.
    for (const child of ['d', 'e'])
      for (const other of ['f', 'g'])
        expect(places[child]!.x).toBeGreaterThan(places[other]!.x)
    expect(conflicts).toEqual([])
  })

  it('take their layer along', () => {
    const { arrange } = setUp(['a>b', 'a>c', 'c>d', 'd>e'])
    const { places, conflicts } = arrange({
      a: { x: 0, y: 0 },
      b: { x: 0, y: 700 }
    })
    // "c" stays in the layer of "b", and the others follow below.
    expect(places.c!.y).toBeCloseTo(700)
    expect(places.d!.y).toBeGreaterThan(700 + 36)
    expect(places.e!.y).toBeGreaterThan(places.d!.y + 36)
    expect(conflicts).toEqual([])
  })

  it('keep room for the names between close layers', () => {
    const { arrange } = setUp(['a>b', 'b>c', 'a>d'], {}, { names: true })
    const { places } = arrange({ a: { x: 0, y: 0 }, c: { x: 90, y: 150 } })
    expect(places.b!.y).toBeGreaterThan(36 + 14)
    expect(places.b!.y).toBeLessThan(150 - 36 - 14)
  })

  it.each(directions)('are never covered in %s', (direction) => {
    for (let seed = 1; seed <= 60; seed++) {
      const random = createRandom(seed * 31 + directions.indexOf(direction))
      const pick = (count: number) => Math.floor(random() * count)
      const count = 4 + pick(26)
      const links = [
        ...new Set(
          Array.from({ length: count * 1.4 }, () => {
            const [a, b] = [pick(count), pick(count)]
            const [from, to] =
              seed % 3 ? [Math.min(a, b), Math.max(a, b)] : [a, b]
            return `${from}>${to}`
          })
        )
      ]
      const options: HierarchicalLayoutOptions = {
        direction,
        ...(seed % 4 === 0 && { edgeRouting: 'orthogonal' }),
        ...(seed % 5 === 0 && { maxLeavesPerLayer: 2 }),
        ...(seed % 6 === 0 && { maxLayersPerRow: 3 }),
        ...(seed % 7 === 0 && { firstLayer: ['1'], nodeOrder: [['2', '3']] }),
        ...(seed % 8 === 0 && { mainPath: ['0', '1', '2'] })
      }
      const { ids, snapshot, arrange, overlaps } = setUp(links, options, {
        more: ['alone'],
        sizeOf: (id) => ({
          width: 30 + (Number(id) % 7 || 0) * 12,
          height: 24 + (Number(id) % 5 === 1 ? 160 : 0)
        })
      })
      const usual = arrange()
      const { width, height } = usual.result.bounds!
      const pins = Object.fromEntries(
        Array.from({ length: 1 + pick(5) }, () => {
          const id = ids[pick(ids.length)]!
          const { x, y } = usual.places[id]!
          return [
            id,
            seed % 2
              ? { x: x + random() * 80 - 40, y: y + random() * 80 - 40 }
              : { x: (random() - 0.5) * width, y: (random() - 0.5) * height }
          ]
        })
      )
      const { places, result } = arrange(pins)
      expect(places).toMatchObject(pins)
      expect(overlaps(places, pins)).toEqual([])
      // The same pins always give the same picture.
      expect(arrange(pins).places).toEqual(places)
      const edges = new Map(snapshot.edges.map((edge) => [edge.key, edge]))
      if (result.edgeRoutes?.mode !== 'replace') throw new Error('No routes')
      for (const { key, points } of result.edgeRoutes.items) {
        expect(points[0]).toEqual(places[edges.get(key)!.source])
        expect(points.at(-1)).toEqual(places[edges.get(key)!.target])
        if (options.edgeRouting)
          points.slice(1).forEach((point, at) => {
            const { x, y } = points[at]!
            expect(
              Math.min(Math.abs(point.x - x), Math.abs(point.y - y))
            ).toBeLessThan(0.01)
          })
      }
    }
  })

  it('hold separate parts where they are, and new ones find room', () => {
    const { arrange, overlaps } = setUp(
      ['a>b', 'b>c', 'd>e', 'e>f'],
      {},
      {
        more: ['alone']
      }
    )
    // Both parts in the same place, so they have to share their layers.
    const pins = { b: { x: 0, y: 0 }, e: { x: 95, y: 10 } }
    const { places } = arrange(pins)
    expect(places).toMatchObject(pins)
    expect(overlaps(places, pins)).toEqual([])
    expect(places.a!.y).toBeCloseTo(places.d!.y)
  })

  it('put parts that share their layers side by side in the order of the pins', () => {
    const { arrange } = setUp(['a>b', 'a>c', 'd>e', 'd>f'])
    for (const side of [1, -1]) {
      const { places } = arrange({
        a: { x: 0, y: 0 },
        d: { x: 95 * side, y: 20 }
      })
      for (const own of ['b', 'c'])
        for (const other of ['e', 'f'])
          expect((places[other]!.x - places[own]!.x) * side).toBeGreaterThan(0)
    }
  })

  it('are held in the engine with the routes of all bent edges', async () => {
    const pinned = { gateway: { x: 0, y: 0 }, bank: { x: -300, y: 420 } }
    const engine = createGraphEngine({
      graph: {
        nodes: [...new Set(shop.flatMap((link) => link.split('>')))].map(
          (id) => ({
            id,
            ...(id in pinned && {
              position: pinned[id as keyof typeof pinned]
            })
          })
        ),
        edges: shop.map((id) => {
          const [source, target] = id.split('>')
          return { id, source: source!, target: target! }
        })
      },
      pinnedNodeIds: Object.keys(pinned)
    })
    await engine.startLayout(
      createHierarchicalLayout({ edgeRouting: 'orthogonal' })
    ).finished
    for (const [id, place] of Object.entries(pinned))
      expect(engine.store.getNode(id)!.position).toEqual(place)
    const bent = engine.snapshot().edges.filter(({ sourceKey, targetKey }) => {
      const [from, to] = [sourceKey, targetKey].map(
        (key) =>
          engine.snapshot().nodes.find((node) => node.key === key)!.position!
      )
      return Math.abs(from!.x - to!.x) > 1 && Math.abs(from!.y - to!.y) > 1
    })
    const routed = engine.getLayoutArtifacts().edgeRoutes!.map(({ id }) => id)
    expect(bent.length).toBeGreaterThan(3)
    expect(routed).toEqual(expect.arrayContaining(bent.map(({ id }) => id)))
    engine.destroy()
  })
})

describe('pinned nodes that contradict the layers', () => {
  it.each(directions)('are reported in %s', (direction) => {
    const { arrange } = setUp(['a>x', 'x>b', 'b>c'], { direction })
    const usual = arrange().places
    const { places, conflicts } = arrange({ a: usual.b!, b: usual.a! })
    expect(conflicts).toEqual([
      {
        rule: 'pinnedNodes',
        nodeIds: ['a', 'b'],
        message: '"b" is not pinned after "a", although edges lead there.'
      }
    ])
    expect(places).toMatchObject({ a: usual.b!, b: usual.a! })
  })

  it('are reported when the nodes between them have no room', () => {
    const { arrange, overlaps } = setUp(['a>x', 'x>y', 'y>b'])
    const pins = { a: { x: 0, y: 0 }, b: { x: 0, y: 100 } }
    const { places, conflicts } = arrange(pins)
    expect(conflicts.map(({ nodeIds, message }) => [nodeIds, message])).toEqual(
      [
        [
          ['a', 'b'],
          '"a" and "b" are pinned too close to each other for the layers between them.'
        ]
      ]
    )
    expect(overlaps(places, pins)).toEqual([])
  })

  it('are not reported for a cycle or without a contradiction', () => {
    const { arrange } = setUp(['a>b', 'b>c', 'c>a', 'c>d'])
    expect(
      arrange({ a: { x: 0, y: 300 }, b: { x: 0, y: 0 } }).conflicts
    ).toEqual([])
    expect(
      arrange({ c: { x: 0, y: 0 }, d: { x: 0, y: 300 } }).conflicts
    ).toEqual([])
  })

  it('are reported when they contradict a rule for layers', () => {
    const find = (options: HierarchicalLayoutOptions, pins: Places) =>
      setUp(['a>b', 'a>c', 'c>d'], options).arrange(pins).conflicts
    const top = { x: 0, y: 0 }
    const low = { x: 200, y: 300 }
    expect(
      find({ sameLayer: [['b', 'c']] }, { b: top, c: low })[0]
    ).toMatchObject({
      nodeIds: ['b', 'c'],
      message: '"b" and "c" are not pinned in the same layer.'
    })
    expect(find({ firstLayer: ['b'] }, { a: top, b: low })[0]).toMatchObject({
      nodeIds: ['b', 'a'],
      message:
        '"b" is not pinned in the first layer, because "a" is pinned before it.'
    })
    expect(find({ lastLayer: ['c'] }, { c: top, d: low })[0]).toMatchObject({
      nodeIds: ['c', 'd'],
      message:
        '"c" is not pinned in the last layer, because "d" is pinned after it.'
    })
    expect(find({ sameLayer: [['b', 'c']] }, { b: top, a: low })).toHaveLength(
      1
    )
  })

  it('keep bounds that agree with their size', () => {
    const random = createRandom(7)
    const { arrange } = setUp(shop, { direction: 'LR' })
    for (let run = 0; run < 40; run++)
      expectExactBounds(
        arrange({ orders: { x: random() * 900, y: random() * 900 } }).result
      )
  })

  it('need the pins, so that nothing changes without them', () => {
    const pins: LayoutPins = {
      pinnedNodeIds: [],
      edges: [{ source: 'gateway', target: 'web' }]
    }
    const { result } = setUp(shop).arrange()
    expect(findLayoutRuleConflicts({}, result.positions, pins)).toEqual([])
    expect(findLayoutRuleConflicts({}, result.positions)).toEqual([])
  })
})
