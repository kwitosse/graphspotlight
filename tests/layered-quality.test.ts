import { describe, expect, it } from 'vitest'

import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  frameInitialGraph,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import {
  createCircularLayout,
  createConcentricLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  createRadialLayout,
  createTreeLayout,
  type CustomGraphLayout,
  type GraphLayout,
  type HierarchicalLayoutEdgeRouting,
  type HierarchicalLayoutOptions,
  type LayoutRunContext
} from '@graphspotlight/layouts'
import {
  ciPipeline,
  layoutCounts,
  longNames,
  manyComponents,
  mixedCards,
  orgChart,
  randomLayers,
  serviceMap,
  SWEEP,
  withoutLabels
} from './fixtures/layered-audit.js'

const PADDED = { measureNodes: { padding: 6 } }

function pairs(...links: string[]): RawGraph {
  const edges = links.map((link) => {
    const [source, target] = link.split('>')
    return { id: link, source, target, directed: true }
  })
  const ids = new Set(edges.flatMap(({ source, target }) => [source, target]))
  return { nodes: [...ids].map((id) => ({ id })), edges }
}

async function place(graph: RawGraph, layout: GraphLayout) {
  const engine = createGraphEngine({ graph })
  await engine.startLayout(layout).finished
  const at = new Map(
    engine.snapshot().nodes.map(({ id, position }) => [id, position!])
  )
  const routes = new Map(
    engine
      .getLayoutArtifacts()
      .edgeRoutes?.map(({ id, points }) => [id, points])
  )
  engine.destroy()
  return { at, routes }
}

describe('nodes that nobody measured', () => {
  const layouts: readonly (readonly [string, () => GraphLayout])[] = [
    ['hierarchical', () => createHierarchicalLayout()],
    ['tree', () => createTreeLayout()],
    ['compact tree', () => createTreeLayout({ subtreePacking: 'compact' })],
    ['radial', () => createRadialLayout()],
    [
      'concentric',
      () => createConcentricLayout({ metric: ({ id }) => String(id).length })
    ],
    ['circular', () => createCircularLayout()],
    ['grid', () => createGridLayout()],
    ['force', () => createForceLayout()]
  ]

  // Before: 102 pairs in the hierarchical layout and 174 in the tree.
  it.each(layouts)('keeps cards apart in the %s layout', async (_, create) => {
    expect((await layoutCounts(mixedCards(true), create())).overlaps).toBe(0)
  })

  it.each(layouts.filter(([name]) => name !== 'force'))(
    'keeps default circles apart in the %s layout',
    async (_, create) => {
      const { nodes, edges } = orgChart(60)
      const circles = { nodes: nodes.map(({ id }) => ({ id })), edges }
      expect((await layoutCounts(circles, create())).overlaps).toBe(0)
    }
  )

  it('leaves custom layouts and an explicit measurement alone', async () => {
    const contexts: (LayoutRunContext | undefined)[] = []
    const custom: CustomGraphLayout = {
      name: 'custom',
      capabilities: { nodeGeometry: 'optional' },
      run(input, context) {
        contexts.push(context)
        return {
          positions: input.nodes.map(({ id }) => ({
            id,
            position: { x: 0, y: 0 }
          })),
          ...(context?.geometry && { provenance: context.geometry.provenance })
        }
      }
    }
    const engine = createGraphEngine({ graph: mixedCards() })
    await engine.startLayout(custom).finished
    await engine.startLayout(createHierarchicalLayout()).finished
    expect(engine.getLayoutGeometry()?.nodes[0].padding.top).toBe(0)
    await engine.startLayout(custom).finished
    expect(contexts.map((context) => context?.geometry)).toEqual([
      undefined,
      undefined
    ])
    await engine.startLayout(createHierarchicalLayout(), PADDED).finished
    await engine.startLayout(createHierarchicalLayout()).finished
    expect(engine.getLayoutGeometry()?.nodes[0].padding.top).toBe(6)
    await engine.startLayout(custom).finished
    expect(contexts[2]?.geometry?.nodes[0].padding.top).toBe(6)
    engine.destroy()
  })
})

describe('framing after a layout', () => {
  const renderer: GraphEngineRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render() {},
    pick: () => null
  }
  const show = (graph: RawGraph, clientWidth: number, clientHeight: number) => {
    const engine = createGraphEngine({
      graph,
      renderer,
      resizeObserverFactory: null
    })
    engine.mount({ clientWidth, clientHeight } as unknown as HTMLElement)
    return engine
  }

  it('frames a result that would be cut off, once', async () => {
    const engine = show(longNames(), 600, 200)
    const framing = frameInitialGraph(engine, { afterLayout: true })
    expect(framing.pending).toBe(true)
    await engine.startLayout(createHierarchicalLayout()).finished
    expect(framing.pending).toBe(false)
    const { center, zoom } = engine.getViewport()
    for (const { position } of engine.snapshot().nodes)
      expect(Math.abs(position!.y - center.y) * zoom).toBeLessThan(100)
    engine.setViewport({ zoom: 2 })
    await engine.startLayout(createGridLayout()).finished
    expect(engine.getViewport().zoom).toBe(2)
    engine.destroy()
  })

  it('keeps a camera that shows everything or that the app has set', async () => {
    const roomy = show(pairs('a>b'), 600, 400)
    const before = roomy.getViewport()
    frameInitialGraph(roomy, { afterLayout: true })
    await roomy.startLayout(createHierarchicalLayout()).finished
    expect(roomy.getViewport()).toEqual(before)
    roomy.destroy()

    const moved = show(longNames(), 600, 200)
    frameInitialGraph(moved, { afterLayout: true })
    moved.setViewport({ center: { x: 900, y: 0 } })
    await moved.startLayout(createHierarchicalLayout()).finished
    expect(moved.getViewport().center.x).toBe(900)
    moved.destroy()
  })

  /** Lays out a graph in a host without a size, such as in a hidden tab. */
  const showHidden = async (graph: RawGraph) => {
    const engine = show(graph, 0, 0)
    const framing = frameInitialGraph(engine, { afterLayout: true })
    await engine.startLayout(createHierarchicalLayout()).finished
    return { engine, framing }
  }

  it('frames the result once a hidden host gets its size', async () => {
    const visible = show(longNames(), 600, 200)
    frameInitialGraph(visible, { afterLayout: true })
    await visible.startLayout(createHierarchicalLayout()).finished

    const { engine, framing } = await showHidden(longNames())
    expect(framing.pending).toBe(true)
    engine.resize({ width: 600, height: 200 })
    expect(framing.pending).toBe(false)
    expect(engine.getViewport()).toEqual(visible.getViewport())
    // Later sizes are up to the reader.
    engine.setViewport({ zoom: 2 })
    engine.resize({ width: 300, height: 200 })
    expect(engine.getViewport().zoom).toBe(2)
    engine.destroy()
    visible.destroy()
  })

  it('leaves the camera of a hidden host where nothing is cut off', async () => {
    const { engine } = await showHidden(pairs('a>b'))
    const { center, zoom } = engine.getViewport()
    engine.resize({ width: 600, height: 400 })
    expect(engine.getViewport()).toMatchObject({ center, zoom })
    engine.destroy()

    const moved = await showHidden(longNames())
    moved.engine.setViewport({ center: { x: 900, y: 0 } })
    expect(moved.framing.pending).toBe(false)
    moved.engine.resize({ width: 600, height: 200 })
    expect(moved.engine.getViewport().center.x).toBe(900)
    moved.engine.destroy()
  })
})

describe('hierarchical layout order', () => {
  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'keeps siblings in the order of the input in %s',
    async (direction) => {
      const { at } = await place(
        pairs('r>n1', 'r>n2', 'r>n3', 'r>n4', 'r>n5', 'n2>a', 'n2>b', 'n4>c'),
        createHierarchicalLayout({ direction })
      )
      const across = direction === 'TB' || direction === 'BT' ? 'x' : 'y'
      for (const row of [
        ['n1', 'n2', 'n3', 'n4', 'n5'],
        ['a', 'b', 'c']
      ])
        for (const [index, id] of row.slice(1).entries())
          expect(at.get(id)![across]).toBeGreaterThan(
            at.get(row[index])![across]
          )
    }
  )

  // The counts before the change, in the comments, come from the same graphs.
  it('crosses fewer edges on the audit graphs', async () => {
    const count = async (
      graph: RawGraph,
      options?: HierarchicalLayoutOptions
    ) =>
      (await layoutCounts(graph, createHierarchicalLayout(options), PADDED))
        .crossings
    expect(await count(serviceMap())).toBeLessThanOrEqual(90) // 154
    expect(await count(ciPipeline(), { direction: 'LR' })).toBeLessThan(8) // 7
    expect(await count(mixedCards())).toBeLessThanOrEqual(5) // 7
    const before = [9.8, 57.2, 86.4, 230.4]
    for (const [index, [, widths, degree]] of SWEEP.entries()) {
      let sum = 0
      for (let seed = 1; seed <= 5; seed++)
        sum += await count(randomLayers(seed, widths, degree))
      expect(sum / 5).toBeLessThan(0.75 * before[index])
    }
  })

  it('crosses few edges on many graphs with cards of all sizes', async () => {
    let sum = 0
    for (let seed = 1; seed <= 60; seed++)
      sum += (
        await layoutCounts(
          mixedCards(false, seed),
          createHierarchicalLayout(),
          PADDED
        )
      ).crossings
    expect(sum / 60).toBeLessThan(6.8) // It was 8.2.
  })

  it('moves long edges as a whole to save crossings', async () => {
    // Sorting rank by rank ended at 2.8, 35.4, 52.8 and 115.8.
    const limits = [2.5, 31, 41, 100]
    for (const [index, [, widths, degree]] of SWEEP.entries()) {
      let sum = 0
      for (let seed = 1; seed <= 5; seed++)
        sum += (
          await layoutCounts(
            randomLayers(seed, widths, degree),
            createHierarchicalLayout(),
            PADDED
          )
        ).crossings
      expect(sum / 5).toBeLessThan(limits[index])
    }
  })

  it('returns the same picture for the same graph', () => {
    const snapshot = createGraphStore(
      randomLayers(2, [20, 25, 20, 15, 10], 2)
    ).snapshot()
    const run = () => createHierarchicalLayout().run(snapshot)
    expect(run()).toEqual(run())
  })
})

describe('room for labels', () => {
  it('keeps edge labels off the cards', async () => {
    for (const direction of ['LR', 'TB'] as const)
      for (const edgeRouting of ['direct', 'orthogonal'] as const) {
        const counts = await layoutCounts(
          ciPipeline(),
          createHierarchicalLayout({ direction, edgeRouting }),
          PADDED
        )
        expect(counts).toMatchObject({ labelsOnNodes: 0, overlaps: 0 }) // LR: 6
      }
  })

  it.each([
    ['TB', () => createHierarchicalLayout()],
    ['LR', () => createHierarchicalLayout({ direction: 'LR' })],
    ['tree', () => createTreeLayout({ mode: 'spanning' })]
  ] as const)('keeps long node names apart: %s', async (_, create) => {
    // Before: 5 in TB and 2 in LR.
    expect((await layoutCounts(longNames(), create())).namesTouching).toBe(0)
  })

  it('only changes positions for text that needs the room', async () => {
    const layout = createHierarchicalLayout()
    const short = {
      nodes: ['a', 'b', 'c'].map((id) => ({ id, label: id })),
      edges: [
        { id: 'ab', source: 'a', target: 'b', label: 'x' },
        { id: 'ac', source: 'a', target: 'c' }
      ]
    }
    expect((await place(short, layout)).at).toEqual(
      (await place(withoutLabels(short), layout)).at
    )
    const hidden = createGraphEngine({
      graph: longNames(),
      theme: { label: { visible: false } }
    })
    await hidden.startLayout(layout).finished
    const plain = await place(withoutLabels(longNames()), layout)
    for (const { id, position } of hidden.snapshot().nodes)
      expect(position).toEqual(plain.at.get(id))
    hidden.destroy()
  })
})

describe('separate parts of a graph', () => {
  it('packs them close to the shape of a screen', async () => {
    const run = (packComponents?: boolean) =>
      layoutCounts(
        manyComponents(),
        createHierarchicalLayout({ packComponents }),
        PADDED
      )
    const packed = await run() // 7520 x 700
    expect(packed).toMatchObject({ overlaps: 0, behind: 0, crossings: 0 })
    expect(packed.width / packed.height).toBeGreaterThan(1)
    expect(packed.width / packed.height).toBeLessThan(2.2)
    expect((await run(false)).width).toBeGreaterThan(2 * packed.width)
  })

  it('does not change a graph in one piece', () => {
    const snapshot = createGraphStore(
      pairs('a>b', 'a>c', 'b>d', 'c>d', 'a>d')
    ).snapshot()
    const run = (packComponents: boolean) =>
      createHierarchicalLayout({ packComponents }).run(snapshot, {
        output: { edgeRoutes: 'if-supported' }
      })
    expect(run(true)).toEqual(run(false))
  })
})

describe('right-angled edges', () => {
  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'shares one line in the middle for a fan-out in %s',
    async (direction) => {
      const { at, routes } = await place(
        pairs('r>a', 'r>b', 'r>c', 'r>d'),
        createHierarchicalLayout({ direction, edgeRouting: 'orthogonal' })
      )
      const along = direction === 'TB' || direction === 'BT' ? 'y' : 'x'
      const middle = (at.get('r')![along] + at.get('a')![along]) / 2
      expect(routes.size).toBe(4)
      for (const [id, points] of routes) {
        expect(points[0]).toEqual(at.get('r'))
        expect(points.at(-1)).toEqual(at.get(String(id).slice(2)))
        expect(points).toHaveLength(4)
        for (const point of points.slice(1, 3))
          expect(point[along]).toBeCloseTo(middle)
      }
    }
  )

  it('draws no slanted line and none behind a card', async () => {
    for (const graph of [
      serviceMap(),
      ciPipeline(),
      mixedCards(),
      manyComponents(),
      randomLayers(3, [20, 25, 20, 15, 10], 2)
    ])
      for (const direction of ['TB', 'LR'] as const)
        expect(
          await layoutCounts(
            graph,
            createHierarchicalLayout({ direction, edgeRouting: 'orthogonal' }),
            PADDED
          )
        ).toMatchObject({ slanted: 0, behind: 0, overlaps: 0 })
  })

  it('keeps edges between the same two nodes apart', async () => {
    const graph = pairs('a>b', 'b>c', 'a>d')
    const { routes } = await place(
      {
        nodes: graph.nodes,
        edges: [
          ...graph.edges!,
          { id: 'again', source: 'a', target: 'd' },
          { id: 'back', source: 'd', target: 'a' }
        ]
      },
      createHierarchicalLayout({ edgeRouting: 'orthogonal' })
    )
    const lines = ['a>d', 'again', 'back'].map(
      (id) => routes.get(id)?.[1].x ?? 0
    )
    expect(new Set(lines).size).toBe(3)
  })

  it('moves ranks apart when many lines share a gap', async () => {
    const count = 14
    const crossed = Array.from(
      { length: count },
      (_, index) => `s${index}>t${(index * 5 + 7) % count}`
    )
    const graph = pairs(
      ...crossed,
      ...Array.from({ length: count }, (_, index) => `s${index}>t${index}`)
    )
    const gap = async (edgeRouting: HierarchicalLayoutEdgeRouting) => {
      const { at } = await place(
        graph,
        createHierarchicalLayout({ edgeRouting, rankSpacing: 20 })
      )
      return at.get('t0')!.y - at.get('s0')!.y
    }
    expect(await gap('orthogonal')).toBeGreaterThan(await gap('direct'))
  })

  it('rejects unknown values', () => {
    expect(() =>
      createHierarchicalLayout({ edgeRouting: 'curved' as never })
    ).toThrow('edgeRouting')
    expect(() =>
      createHierarchicalLayout({ packComponents: 'yes' as never })
    ).toThrow('packComponents')
  })
})

describe('tree rows', () => {
  it.each(['interval', 'compact'] as const)(
    'draws no edge behind a card with %s packing',
    async (subtreePacking) => {
      for (const direction of ['TB', 'BT'] as const)
        // Before: 2 with intervals and 9 with compact packing.
        expect(
          await layoutCounts(
            orgChart(200),
            createTreeLayout({ subtreePacking, direction }),
            PADDED
          )
        ).toMatchObject({ behind: 0, overlaps: 0, slanted: 0, crossings: 0 })
    }
  )

  it('keeps straight lines where nothing is in the way', async () => {
    const { routes } = await place(
      pairs('r>a', 'r>b', 'r>c', 'a>d'),
      createTreeLayout()
    )
    expect(routes.size).toBe(0)
  })
})
