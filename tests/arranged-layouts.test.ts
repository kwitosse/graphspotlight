import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  createRegionLayer,
  type RegionLayerOptions
} from '@graphspotlight/engine'
import { createAtlasTheme } from '@graphspotlight/renderer'
import {
  createArcLayout,
  createBalloonLayout,
  createClusterLayout,
  createColumnsLayout,
  createDendrogramLayout,
  createFishboneLayout,
  createForceAtlasLayout,
  createHiveLayout,
  createHoneycombLayout,
  createFamilyTreeLayout,
  createIndentedLayout,
  createLineageLayout,
  createMindMapLayout,
  createOrgChartLayout,
  createOrganicLayout,
  createOrthogonalLayout,
  createScatterLayout,
  createSnakeLayout,
  createSpiralLayout,
  createStressLayout,
  createSwimlaneLayout,
  createTimelineLayout,
  createTreemapLayout,
  isLayoutAbortError,
  isSameLayoutConfiguration,
  type ArcLayoutOptions,
  type ArrangementOptions,
  type BalloonLayoutOptions,
  type ClusterLayoutOptions,
  type ColumnsLayoutOptions,
  type DendrogramLayoutOptions,
  type DirectLayout,
  type EdgeField,
  type FishboneLayoutOptions,
  type ForceAtlasLayoutOptions,
  type GraphLayout,
  type HiveLayoutOptions,
  type HoneycombLayoutOptions,
  type IndentedLayoutOptions,
  type LayoutGeometrySnapshot,
  type LayoutRegion,
  type LayoutResult,
  type LineageLayoutOptions,
  type MindMapLayoutOptions,
  type NodeField,
  type OrderedLayoutOptions,
  type ParentOptions,
  type RegionLayout,
  type ScatterLayout,
  type ScatterLayoutOptions,
  type SnakeLayoutOptions,
  type SpiralLayoutOptions,
  type SteppedLayout,
  type StressLayoutOptions,
  type SwimlaneLayoutOptions,
  type TimelineLayout,
  type TimelineLayoutOptions,
  type TreeArrangementOptions,
  type TreeLayoutDirection,
  type TreemapLayoutOptions
} from '@graphspotlight/layouts'

interface Item {
  team: string
  at: number
  size: number
}
interface Way {
  km: number
}
type Snapshot = ReturnType<
  ReturnType<typeof createGraphStore<Item, Way>>['snapshot']
>

function random(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}
/** A graph with cycles, loops, parallel edges and nodes without edges. */
function network(count: number, links: number, seed = 1): RawGraph<Item, Way> {
  const next = random(seed)
  const pick = (limit: number) => Math.floor(next() * limit)
  return {
    nodes: Array.from({ length: count }, (_, id) => ({
      id,
      data: { team: 'team ' + pick(4), at: pick(500), size: 1 + pick(9) }
    })),
    edges: Array.from({ length: links }, () => ({
      source: pick(count),
      target: pick(count),
      data: { km: 1 + pick(20) }
    }))
  }
}
function tree(count: number, seed = 1): RawGraph<Item, Way> {
  const next = random(seed)
  const { nodes } = network(count, 0, seed)
  return {
    nodes,
    edges: nodes.slice(1).map((_, index) => ({
      source: Math.floor(next() * Math.min(index + 1, 1 + index / 2)),
      target: index + 1,
      data: { km: 1 + (index % 7) }
    }))
  }
}
const snapshotOf = (graph: RawGraph<Item, Way>): Snapshot =>
  createGraphStore<Item, Way>(graph).snapshot()

/** Cards of different sizes, with more padding on one side. */
function measure(snapshot: Snapshot, seed = 5): LayoutGeometrySnapshot {
  const next = random(seed)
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
      size: { width: 20 + next() * 120, height: 20 + next() * 40 },
      padding: { top: 2, right: 10, bottom: 6, left: 0 }
    })),
    labels: []
  }
}
function boxesOf(result: LayoutResult, geometry: LayoutGeometrySnapshot) {
  const sizes = new Map(geometry.nodes.map((node) => [node.key, node]))
  return result.positions.map(({ key, position }) => {
    const { size, padding } = sizes.get(key)!
    return {
      key,
      left: position.x - size.width / 2 - padding.left,
      right: position.x + size.width / 2 + padding.right,
      top: position.y - size.height / 2 - padding.top,
      bottom: position.y + size.height / 2 + padding.bottom
    }
  })
}
function overlaps(boxes: ReturnType<typeof boxesOf>): string[] {
  const found: string[] = []
  boxes.forEach((a, index) => {
    for (const b of boxes.slice(0, index))
      if (
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1e-3 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1e-3
      )
        found.push(a.key + ' and ' + b.key)
  })
  return found
}
const positionsOf = (result: LayoutResult) =>
  new Map(result.positions.map(({ id, position }) => [id, position]))

const all: Record<string, () => GraphLayout<Item, Way>> = {
  arc: () => createArcLayout<Item, Way>(),
  balloon: () => createBalloonLayout<Item, Way>(),
  clusters: () => createClusterLayout<Item, Way>({ group: 'team' }),
  columns: () => createColumnsLayout<Item, Way>({ column: 'team' }),
  dendrogram: () => createDendrogramLayout<Item, Way>(),
  'dendrogram in a circle': () =>
    createDendrogramLayout<Item, Way>({ shape: 'radial' }),
  fishbone: () => createFishboneLayout<Item, Way>(),
  'force-atlas': () => createForceAtlasLayout<Item, Way>(),
  hive: () => createHiveLayout<Item, Way>({ axis: 'team' }),
  honeycomb: () => createHoneycombLayout<Item, Way>(),
  'family-tree': () => createFamilyTreeLayout<Item, Way>(),
  indented: () => createIndentedLayout<Item, Way>(),
  lineage: () => createLineageLayout<Item, Way>({ focusId: 0 }),
  'mind-map': () => createMindMapLayout<Item, Way>(),
  'org-chart': () => createOrgChartLayout<Item, Way>(),
  'org-chart in columns': () =>
    createOrgChartLayout<Item, Way>({ placement: 'columns' }),
  'org-chart below each other': () =>
    createOrgChartLayout<Item, Way>({ placement: 'stacked', direction: 'LR' }),
  organic: () => createOrganicLayout<Item, Way>(),
  'organic with rules': () =>
    createOrganicLayout<Item, Way>({
      rows: [[1, 2, 3]],
      leftToRight: [[4, 1, 5]],
      together: 'team'
    }),
  orthogonal: () => createOrthogonalLayout<Item, Way>(),
  scatter: () => createScatterLayout<Item, Way>({ x: 'at', y: 'size' }),
  snake: () => createSnakeLayout<Item, Way>(),
  spiral: () => createSpiralLayout<Item, Way>(),
  stress: () => createStressLayout<Item, Way>({ distance: 'km' }),
  swimlanes: () => createSwimlaneLayout<Item, Way>({ lane: 'team' }),
  timeline: () => createTimelineLayout<Item, Way>({ time: 'at', lane: 'team' }),
  treemap: () => createTreemapLayout<Item, Way>()
}

const names = Object.keys(all) as (keyof typeof all)[]

describe('arranged layouts', () => {
  it.each(names)('places every node once: %s', async (name) => {
    const create = all[name]
    for (const graph of [network(40, 70), tree(40), network(9, 0)]) {
      const snapshot = snapshotOf(graph)
      const result = await create().run(snapshot)
      expect(result.positions.map(({ key }) => key)).toEqual(
        snapshot.nodes.map(({ key }) => key)
      )
      for (const { position } of result.positions)
        expect(Number.isFinite(position.x + position.y)).toBe(true)
      expect(await create().run(snapshot)).toEqual(result)
    }
  })

  it.each(names.filter((name) => name !== 'scatter'))(
    'keeps measured cards apart: %s',
    async (name) => {
      const create = all[name]
      for (const seed of [1, 2, 3])
        for (const graph of [network(45, 80, seed), tree(45, seed)]) {
          const snapshot = snapshotOf(graph)
          const geometry = measure(snapshot, seed)
          const result = await create().run(snapshot, { geometry })
          const boxes = boxesOf(result, geometry)
          expect(overlaps(boxes)).toEqual([])
          expect(result.provenance).toEqual(geometry.provenance)
          expect(result.bounds!.minX).toBeCloseTo(
            Math.min(...boxes.map(({ left }) => left))
          )
          expect(result.bounds!.maxY).toBeCloseTo(
            Math.max(...boxes.map(({ bottom }) => bottom))
          )
        }
    }
  )

  it.each(names)('works with one node and with none: %s', async (name) => {
    const create = all[name]
    const one = await create().run(snapshotOf(network(1, 0)))
    expect(one.positions[0]!.position.x).toBeCloseTo(0)
    expect(one.positions[0]!.position.y).toBeCloseTo(0)
    if (name === 'lineage') return
    const none = await create().run(snapshotOf(network(0, 0)))
    expect(none).toMatchObject({ positions: [], bounds: null })
  })

  it.each(names)('has a comparable configuration: %s', (name) => {
    const create = all[name]
    expect(isSameLayoutConfiguration(create(), create())).toBe(true)
  })

  it.each(names)(
    'starts and ends every route at its nodes: %s',
    async (name) => {
      const layout = all[name]()
      const snapshot = snapshotOf(network(30, 60))
      const without = await layout.run(snapshot)
      expect(without.edgeRoutes).toBeUndefined()
      const run = async () =>
        layout.run(snapshot, { output: { edgeRoutes: 'required' } })
      if (!layout.capabilities!.edgeRoutes) {
        await expect(run()).rejects.toThrow('does not route edges')
        return
      }
      const result = await run()
      const at = new Map(
        result.positions.map(({ key, position }) => [key, position])
      )
      const edges = new Map(snapshot.edges.map((edge) => [edge.key, edge]))
      const update = result.edgeRoutes!
      if (update.mode !== 'replace') throw new Error('Expected routes.')
      expect(update.items.length).toBeGreaterThan(0)
      for (const { key, points } of update.items) {
        const { sourceKey, targetKey } = edges.get(key)!
        const [first, last] = [points[0]!, points[points.length - 1]!]
        expect(last).toEqual(at.get(targetKey))
        expect(first).toEqual(at.get(sourceKey))
        for (const { x, y } of points) expect(Number.isFinite(x + y)).toBe(true)
      }
    }
  )

  it('moves the picture to the given center', () => {
    const { bounds } = createHoneycombLayout({
      center: { x: 500, y: -20 }
    }).run(snapshotOf(network(7, 0)))
    expect((bounds!.minX + bounds!.maxX) / 2).toBeCloseTo(500)
    expect((bounds!.minY + bounds!.maxY) / 2).toBeCloseTo(-20)
  })

  it('cannot compare functions', () => {
    const create = () =>
      createClusterLayout<Item>({ group: ({ data }) => data!.team })
    expect(create().configurationKey).toBeUndefined()
  })

  it('rejects options and data it cannot use', async () => {
    const snapshot = snapshotOf(network(3, 0))
    expect(() => createSpiralLayout({ nodeGap: -1 })).toThrow('nodeGap')
    expect(() => createArcLayout({ center: { x: NaN, y: 0 } })).toThrow(
      'center'
    )
    expect(() =>
      createColumnsLayout({ column: 'team', direction: 'XX' as 'LR' })
    ).toThrow('direction')
    expect(() => createSnakeLayout({ columns: 0 })).toThrow('columns')
    expect(() => createForceAtlasLayout({ iterations: 0.5 })).toThrow(
      'iterations'
    )
    expect(() => createLineageLayout({ focusId: 99 }).run(snapshot)).toThrow(
      'focus node 99'
    )
    expect(() => createBalloonLayout({ rootId: 99 }).run(snapshot)).toThrow(
      'root 99'
    )
    expect(() =>
      createTimelineLayout<Item>({ time: 'gone' as 'at' }).run(snapshot)
    ).toThrow('time of node 0')
    expect(() =>
      createIndentedLayout({ parentId: () => 99 }).run(snapshot)
    ).toThrow('parent 99')
    expect(() =>
      createIndentedLayout({ parentId: ({ id }) => id }).run(snapshot)
    ).toThrow('its own ancestor')
    expect(() =>
      createTreemapLayout({ value: () => -1 }).run(snapshot)
    ).toThrow('value of node')
    await expect(
      createStressLayout({ distance: () => 0 }).run(snapshotOf(tree(3)))
    ).rejects.toThrow('distance of edge')
  })
})

/** A small graph from pairs such as `a>b`. */
function links(text: string, data: Record<string, Partial<Item>> = {}) {
  const pairs = text.split(' ').map((pair) => pair.split('>'))
  return createGraphStore<Partial<Item>>({
    nodes: [...new Set(pairs.flat())].map((id) => ({
      id,
      data: data[id] ?? {}
    })),
    edges: pairs
      .filter(({ length }) => length === 2)
      .map(([source, target]) => ({ source: source!, target: target! }))
  }).snapshot()
}

describe('columns and lanes', () => {
  it('puts columns in the given order and avoids crossings', () => {
    const snapshot = links('a>2 b>1 1>x 2>y', {
      a: { team: 'left' },
      b: { team: 'left' },
      1: { team: 'middle' },
      2: { team: 'middle' },
      x: { team: 'right' },
      y: { team: 'right' }
    })
    const layout = createColumnsLayout<Partial<Item>>({
      column: 'team',
      columnOrder: ['right', 'middle']
    })
    const at = positionsOf(layout.run(snapshot))
    expect(at.get('x')!.x).toBeLessThan(at.get('1')!.x)
    expect(at.get('1')!.x).toBeLessThan(at.get('a')!.x)
    // Linked nodes are at the same height, so no edges cross.
    for (const [from, to] of ['a2', 'b1', '1x', '2y'])
      expect(at.get(from!)!.y).toBeCloseTo(at.get(to!)!.y)
    expect(layout.getRegions().map(({ id }) => id)).toEqual([
      'right',
      'middle',
      'left'
    ])
  })

  it('leads edges around the nodes of a column they skip', () => {
    const snapshot = links('a>b b>c a>c', {
      a: { team: '1' },
      b: { team: '2' },
      c: { team: '3' }
    })
    const layout = createColumnsLayout<Partial<Item>>({ column: 'team' })
    const result = layout.run(snapshot, {
      output: { edgeRoutes: 'if-supported' }
    })
    const update = result.edgeRoutes!
    if (update.mode !== 'replace') throw new Error('Expected routes.')
    expect(update.items).toHaveLength(1)
    const middle = positionsOf(result).get('b')!
    for (const { x, y } of update.items[0]!.points.slice(1, -1)) {
      expect(Math.abs(x - middle.x)).toBeLessThanOrEqual(20)
      expect(Math.abs(y - middle.y)).toBeGreaterThan(20)
    }
  })

  it('keeps nodes in their lane and steps in the order of the edges', () => {
    const graph = network(40, 0, 3)
    const edges = graph.nodes
      .slice(1)
      .map((_, index) => ({ source: Math.floor(index / 3), target: index + 1 }))
    const snapshot = snapshotOf({ nodes: graph.nodes, edges })
    const layout = createSwimlaneLayout<Item, Way>({ lane: 'team' })
    const at = positionsOf(layout.run(snapshot))
    const lanes = new Map(
      layout.getRegions().map((region) => [region.id, region])
    )
    for (const { id, data } of snapshot.nodes) {
      const { y, height } = lanes.get(data!.team)!
      expect(at.get(id)!.y - 20).toBeGreaterThanOrEqual(y)
      expect(at.get(id)!.y + 20).toBeLessThanOrEqual(y + height)
    }
    for (const { source, target } of edges)
      expect(at.get(source)!.x).toBeLessThan(at.get(target)!.x)
  })

  it('takes steps from the data and turns the reading direction', () => {
    const snapshot = links('a>b b>c', {
      a: { size: 3 },
      b: { size: 1 },
      c: { size: 1 }
    })
    const at = positionsOf(
      createSwimlaneLayout<Partial<Item>>({
        lane: 'team',
        step: 'size',
        direction: 'BT'
      } as SwimlaneLayoutOptions<Partial<Item>>).run(snapshot)
    )
    expect(at.get('b')!.y).toBeCloseTo(at.get('c')!.y)
    expect(at.get('a')!.y).toBeLessThan(at.get('b')!.y)
  })

  it('places causes before and effects after the focus', () => {
    const snapshot = links('a>b b>focus focus>c c>d x>c lost>found')
    const at = positionsOf(
      createLineageLayout({ focusId: 'focus' }).run(snapshot)
    )
    const order = ['a', 'b', 'focus', 'c', 'd'].map((id) => at.get(id)!.x)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    // Another input of an effect is one step before it.
    expect(at.get('x')!.x).toBeCloseTo(at.get('focus')!.x)
    for (const id of ['a', 'b', 'focus', 'c', 'd', 'x'])
      expect(at.get('lost')!.y).toBeGreaterThan(at.get(id)!.y)
  })
})

describe('axes', () => {
  it('puts nodes exactly at their time', () => {
    const snapshot = createGraphStore({
      nodes: [
        { id: 'start', data: { day: '2026-01-01' } },
        { id: 'middle', data: { day: new Date('2026-01-06') } },
        { id: 'same', data: { day: new Date('2026-01-06') } },
        { id: 'end', data: { day: Date.parse('2026-01-11') } }
      ],
      edges: []
    }).snapshot()
    const layout = createTimelineLayout<{ day: string | Date | number }>({
      time: 'day',
      width: 400,
      center: { x: 1000, y: 0 }
    })
    expect(layout.positionOf('2026-01-01')).toBeNull()
    const at = positionsOf(layout.run(snapshot))
    expect(at.get('start')!.x).toBeCloseTo(800)
    expect(at.get('middle')!.x).toBeCloseTo(1000)
    expect(at.get('same')!.x).toBeCloseTo(1000)
    expect(at.get('same')!.y).not.toBeCloseTo(at.get('middle')!.y)
    expect(at.get('end')!.x).toBeCloseTo(1200)
    expect(layout.positionOf('2026-01-06')).toBeCloseTo(1000)
    expect(layout.positionOf('no date')).toBeNull()
    // Without lanes there is nothing to draw.
    expect(layout.getRegions()).toEqual([])
  })

  it('reads two numbers like a chart, also on a logarithmic axis', () => {
    const snapshot = createGraphStore({
      nodes: [1, 10, 100].map((cost) => ({ id: cost, data: { cost } })),
      edges: []
    }).snapshot()
    const layout = createScatterLayout<{ cost: number }>({
      x: 'cost',
      y: 'cost',
      xScale: 'log',
      width: 200,
      height: 99
    })
    const at = positionsOf(layout.run(snapshot))
    expect([1, 10, 100].map((id) => Math.round(at.get(id)!.x))).toEqual([
      -100, 0, 100
    ])
    expect(at.get(1)!.y).toBeCloseTo(49.5)
    expect(at.get(10)!.y).toBeCloseTo(40.5)
    expect(at.get(100)!.y).toBeCloseTo(-49.5)
    expect(layout.positionOf(10, 100)!.x).toBeCloseTo(0)
    expect(layout.positionOf(0, 1)).toBeNull()
    expect(() =>
      createScatterLayout({ x: () => 0, y: () => 1, xScale: 'log' }).run(
        snapshot
      )
    ).toThrow('x of node 1')
  })
})

describe('lines and rings', () => {
  it('orders an arc diagram so that a chain has no long arcs', () => {
    const at = positionsOf(createArcLayout().run(links('a>e e>c c>b b>d')))
    const line = [...at].sort((a, b) => a[1].x - b[1].x).map(([id]) => id)
    expect(['aecbd', 'dbcea']).toContain(line.join(''))
  })

  it('draws parallel edges and edges back as arcs of their own', () => {
    const result = createArcLayout({
      order: ({ id }) => String(id),
      sides: 'both'
    }).run(links('a>b a>b b>a'), { output: { edgeRoutes: 'required' } })
    const update = result.edgeRoutes!
    if (update.mode !== 'replace') throw new Error('Expected routes.')
    const level = result.positions[0]!.position.y
    const peaks = update.items.map(({ points }) => {
      const heights = points.map(({ y }) => y - level)
      return heights.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a))
    })
    expect(peaks[0]).toBeLessThan(peaks[1]!)
    expect(peaks[1]).toBeLessThan(0)
    expect(peaks[2]).toBeGreaterThan(0)
  })

  it('winds a chain so that each step is next to the one before', () => {
    const chain = Array.from({ length: 11 }, (_, id) => `${id}>${id + 1}`)
    const at = positionsOf(
      createSnakeLayout({ columns: 4 }).run(links(chain.reverse().join(' ')))
    )
    for (let step = 0; step < 11; step++) {
      const [a, b] = [at.get(String(step))!, at.get(String(step + 1))!]
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(88)
    }
  })

  it('puts the busiest node in the middle of a honeycomb', () => {
    const at = positionsOf(
      createHoneycombLayout().run(links('a>hub b>hub c>hub d>hub e>hub f>hub'))
    )
    const hub = at.get('hub')!
    const distances = [...'abcdef'].map((id) =>
      Math.hypot(at.get(id)!.x - hub.x, at.get(id)!.y - hub.y)
    )
    // All six neighbors are equally far away.
    for (const distance of distances)
      expect(distance).toBeCloseTo(distances[0]!)
  })

  it('winds a spiral outwards in the given order', () => {
    const snapshot = snapshotOf(network(30, 0))
    const at = positionsOf(
      createSpiralLayout({ order: ({ id }) => -Number(id) }).run(snapshot)
    )
    const middle = at.get(29)!
    const away = (id: number) =>
      Math.hypot(at.get(id)!.x - middle.x, at.get(id)!.y - middle.y)
    for (let id = 28; id > 0; id--) expect(away(id)).toBeLessThan(away(id - 1))
  })

  it('gives every kind of node its own axis in a hive', () => {
    const data = Object.fromEntries(
      [...'abcdef'].map((id, index) => [id, { team: 'axis ' + (index % 3) }])
    )
    const at = positionsOf(
      createHiveLayout<Partial<Item>>({ axis: 'team' }).run(
        links('a>b b>c c>a d>a e>a f>a', data)
      )
    )
    // Nodes of the first axis are above each other, the busiest one outside.
    expect(at.get('a')!.x).toBeCloseTo(at.get('d')!.x)
    expect(at.get('a')!.y).toBeLessThan(at.get('d')!.y)
  })
})

describe('trees', () => {
  const company = 'boss>a boss>b boss>c a>a1 a>a2 b>b1 b1>deep'

  it('reads parents from edges, from data or from a chosen root', () => {
    const above = { a: 'boss', b: 'boss', leaf: 'a' } as Record<string, string>
    const at = positionsOf(
      createIndentedLayout({ parentId: ({ id }) => above[String(id)] }).run(
        links('boss a b leaf')
      )
    )
    expect(['boss', 'a', 'leaf', 'b'].map((id) => at.get(id)!.y)).toEqual(
      ['boss', 'a', 'leaf', 'b']
        .map((id) => at.get(id)!.y)
        .sort((a, b) => a - b)
    )
    expect(at.get('leaf')!.x - at.get('boss')!.x).toBeCloseTo(80)
    // From another root, edges also lead back to their source.
    const other = positionsOf(
      createIndentedLayout({ rootId: 'a1' }).run(links(company))
    )
    expect(other.get('boss')!.x - other.get('a1')!.x).toBeCloseTo(80)
  })

  it('takes the best connected node as root without directions', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'hub' }, { id: 'b' }, { id: 'c' }],
      edges: ['a', 'b', 'c'].map((id) => ({
        source: id,
        target: 'hub',
        directed: false
      }))
    })
    const at = positionsOf(createIndentedLayout().run(store.snapshot()))
    for (const id of ['a', 'b', 'c'])
      expect(at.get(id)!.x).toBeGreaterThan(at.get('hub')!.x)
  })

  it('grows a mind map to both sides', () => {
    const at = positionsOf(createMindMapLayout().run(links(company)))
    const boss = at.get('boss')!.x
    const sides = ['a', 'b', 'c'].map((id) => Math.sign(at.get(id)!.x - boss))
    expect(new Set(sides)).toEqual(new Set([1, -1]))
    expect(Math.sign(at.get('deep')!.x - at.get('b1')!.x)).toBe(sides[1])
  })

  it('grows a mind map up and down', () => {
    const at = positionsOf(
      createMindMapLayout({ direction: 'TB' }).run(links(company))
    )
    const boss = at.get('boss')!.y
    const sides = ['a', 'b', 'c'].map((id) => Math.sign(at.get(id)!.y - boss))
    expect(new Set(sides)).toEqual(new Set([1, -1]))
    expect(Math.sign(at.get('deep')!.y - at.get('b1')!.y)).toBe(sides[1])
  })

  it('ends a dendrogram on one line or one circle', () => {
    const ends = ['c', 'a1', 'a2', 'deep']
    const line = positionsOf(createDendrogramLayout().run(links(company)))
    for (const id of ends) expect(line.get(id)!.x).toBeCloseTo(line.get('c')!.x)
    const ring = positionsOf(
      createDendrogramLayout({ shape: 'radial' }).run(links(company))
    )
    const boss = ring.get('boss')!
    const away = ends.map((id) =>
      Math.hypot(ring.get(id)!.x - boss.x, ring.get(id)!.y - boss.y)
    )
    for (const distance of away) expect(distance).toBeCloseTo(away[0]!)
  })

  it('places categories on both sides of a fishbone', () => {
    const at = positionsOf(createFishboneLayout().run(links(company)))
    const spine = at.get('boss')!.y
    expect(at.get('a')!.y).toBeLessThan(spine)
    expect(at.get('b')!.y).toBeGreaterThan(spine)
    for (const id of ['a', 'b', 'c', 'a1', 'deep'])
      expect(at.get(id)!.x).toBeLessThan(at.get('boss')!.x)
  })

  it('stays small for long chains', () => {
    const chain = Array.from({ length: 3000 }, (_, id) => `${id}>${id + 1}`)
    const snapshot = links(chain.join(' '))
    const { bounds } = createBalloonLayout().run(snapshot)
    expect(Math.max(bounds!.width, bounds!.height)).toBeLessThan(200_000)
  })

  it('divides a treemap by value', () => {
    const snapshot = links('all>big all>small', {
      big: { size: 3 },
      small: { size: 1 }
    })
    const layout = createTreemapLayout<Partial<Item>>({
      value: ({ data }) => data!.size ?? 0,
      width: 400,
      height: 200,
      padding: 0,
      headerHeight: 0
    })
    layout.run(snapshot)
    const [whole, ...parts] = layout.getRegions()
    expect(whole).toMatchObject({ id: 'all', depth: 0, width: 400 })
    const area = Object.fromEntries(
      parts.map(({ id, width, height }) => [id, width * height])
    )
    expect(area.big).toBeCloseTo(60_000)
    expect(area.small).toBeCloseTo(20_000)
  })
})

describe('distances and clusters', () => {
  it('turns distances of edges into distances on screen', async () => {
    const snapshot = createGraphStore<unknown, Way>({
      nodes: ['a', 'b', 'c'].map((id) => ({ id })),
      edges: [
        { source: 'a', target: 'b', data: { km: 1 } },
        { source: 'b', target: 'c', data: { km: 3 } }
      ]
    }).snapshot()
    const at = positionsOf(
      await createStressLayout<unknown, Way>({
        distance: 'km',
        linkDistance: 200
      }).run(snapshot)
    )
    const between = (from: string, to: string) =>
      Math.hypot(
        at.get(from)!.x - at.get(to)!.x,
        at.get(from)!.y - at.get(to)!.y
      )
    expect(between('a', 'b')).toBeCloseTo(100, -1)
    expect(between('b', 'c')).toBeCloseTo(300, -1)
    expect(between('a', 'c')).toBeCloseTo(400, -1)
  })

  it('takes the shorter way when links have different lengths', async () => {
    const pairs = [
      ['a', 'b', 10],
      ['a', 'c', 1],
      ['c', 'b', 1]
    ] as const
    const snapshot = createGraphStore<unknown, Way>({
      nodes: ['a', 'b', 'c'].map((id) => ({ id })),
      edges: pairs.map(([source, target, km]) => ({
        source,
        target,
        data: { km }
      }))
    }).snapshot()
    const at = positionsOf(
      await createStressLayout<unknown, Way>({
        distance: 'km',
        linkDistance: 400
      }).run(snapshot)
    )
    const long = Math.hypot(
      at.get('a')!.x - at.get('b')!.x,
      at.get('a')!.y - at.get('b')!.y
    )
    expect(long).toBeCloseTo(200, -1)
  })

  it('separates two groups that share a single edge', async () => {
    const pairs: string[] = []
    for (const group of 'ab')
      for (let from = 0; from < 8; from++)
        for (let to = 0; to < from; to++)
          pairs.push(`${group}${from}>${group}${to}`)
    for (const linLog of [true, false]) {
      const at = positionsOf(
        await createForceAtlasLayout({ linLog }).run(
          links([...pairs, 'a0>b0'].join(' '))
        )
      )
      const middle = (group: string) => {
        const points = [...at]
          .filter(([id]) => String(id).startsWith(group))
          .map(([, point]) => point)
        const x = points.reduce((sum, point) => sum + point.x, 0) / 8
        const y = points.reduce((sum, point) => sum + point.y, 0) / 8
        const reach = Math.max(
          ...points.map((point) => Math.hypot(point.x - x, point.y - y))
        )
        return { x, y, reach }
      }
      const [a, b] = [middle('a'), middle('b')]
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(
        Math.max(a.reach, b.reach)
      )
    }
  })

  it('stops when the run is cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    const error = await createForceAtlasLayout()
      .run(snapshotOf(network(3000, 6000)), { signal: controller.signal })
      .catch((reason: unknown) => reason)
    expect(isLayoutAbortError(error)).toBe(true)
  })

  it('holds every node inside the circle of its group', () => {
    const snapshot = snapshotOf(network(60, 90))
    const geometry = measure(snapshot)
    const layout = createClusterLayout<Item, Way>({ group: 'team' })
    const boxes = boxesOf(layout.run(snapshot, { geometry }), geometry)
    const regions = new Map<string, LayoutRegion>(
      layout.getRegions().map((region) => [region.id, region])
    )
    snapshot.nodes.forEach(({ data }, index) => {
      const { x, y, radius } = regions.get(data!.team)!
      const { left, right, top, bottom } = boxes[index]!
      for (const cornerX of [left, right])
        for (const cornerY of [top, bottom])
          expect(
            Math.hypot(cornerX - x - radius!, cornerY - y - radius!)
          ).toBeLessThanOrEqual(radius! + 1e-6)
    })
    const circles = [...regions.values()]
    for (const a of circles)
      for (const b of circles)
        if (a !== b)
          expect(
            Math.hypot(
              a.x + a.radius! - b.x - b.radius!,
              a.y + a.radius! - b.y - b.radius!
            )
          ).toBeGreaterThanOrEqual(a.radius! + b.radius! + 72 - 1e-3)
  })

  it('collects nodes without a group in the last one', () => {
    const layout = createClusterLayout<Partial<Item>>({ group: 'team' })
    layout.run(links('a>b b>c', { b: { team: 'x' } }))
    expect(layout.getRegions().map(({ id }) => id)).toEqual(['x', ''])
  })
})

it('runs in an engine, with routes and without calling for them', async () => {
  const engine = createGraphEngine<Item, Way>({
    graph: network(30, 60),
    layout: createArcLayout<Item, Way>()
  })
  await engine.runLayout()
  expect(engine.snapshot().nodes[0]!.position).not.toBeNull()
  expect(engine.getLayoutArtifacts().edgeRoutes!.length).toBeGreaterThan(0)
  engine.destroy()
})

it('installs its routes in an engine: every layout', async () => {
  // The engine refuses a route that does not end exactly in its nodes.
  for (const name of names) {
    const engine = createGraphEngine<Item, Way>({
      graph: network(25, 40),
      layout: all[name]() as GraphLayout<Item, Way>
    })
    await engine.runLayout({ measureNodes: { padding: 3 } })
    expect(engine.snapshot().nodes[0]!.position).not.toBeNull()
    engine.destroy()
  }
})

it('draws the areas of a layout as a layer', () => {
  const layout = createClusterLayout<Item, Way>({ group: 'team' })
  const options: RegionLayerOptions = {
    layout,
    fill: ({ id }) => (id === 'team 1' ? 'gold' : 'silver'),
    labels: ({ id }) => (id === 'team 2' ? '' : id.toUpperCase())
  }
  const layer = createRegionLayer<Item, Way>(options)
  // The layer reads only these two values.
  const context = {
    snapshot: { theme: createAtlasTheme('light').theme },
    viewport: { zoom: 1 }
  }
  const draw = () => layer.svg!(context as never)
  expect(draw()).toEqual([])

  layout.run(snapshotOf(network(20, 20)))
  const regions = layout.getRegions()
  const drawn = draw()
  expect(drawn.filter(({ type }) => type === 'circle')).toHaveLength(4)
  expect(
    drawn.flatMap((item) => (item.type === 'text' ? [item.text] : [])).sort()
  ).toEqual(['TEAM 0', 'TEAM 1', 'TEAM 3'])
  expect(drawn.find((item) => 'fill' in item && item.fill === 'gold')).toEqual(
    expect.objectContaining({
      r: regions.find(({ id }) => id === 'team 1')!.radius
    })
  )
  // A name above a circle needs room when the camera fits the graph.
  const bounds = layer.bounds!(context as never)
  regions.forEach(({ id, y, height, radius }, index) => {
    const room = id === 'team 2' ? 0 : Math.max(12, radius! * 0.3) + 8
    expect(bounds[index]).toMatchObject({ y: y - room, height: height + room })
  })
})

it('gives several area layers IDs of their own', () => {
  const layout = createClusterLayout<Item, Way>({ group: 'team' })
  expect(createRegionLayer({ layout }).id).toBe('layout-regions')
  expect(createRegionLayer({ id: 'teams', layout }).id).toBe('teams')
})

it('reads the size that an app gives its nodes', () => {
  const nodes = [1, 2, 3].map((id) => ({
    id,
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 200, height: 20 } }
  }))
  const { positions } = createSnakeLayout({ columns: 3, nodeGap: 10 }).run(
    createGraphStore({ nodes, edges: [] }).snapshot()
  )
  expect(positions.map(({ position }) => position.x)).toEqual([-210, 0, 210])
})

// Every public option type accepts what the examples above use.
type Shared = ArrangementOptions &
  ParentOptions<Item> &
  OrderedLayoutOptions<Item>
const field: NodeField<Item, string> = 'team'
const way: EdgeField<Way, number> = 'km'
const direction: TreeLayoutDirection = 'TB'
const typed: {
  options: readonly [
    Shared,
    ArcLayoutOptions<Item>,
    BalloonLayoutOptions<Item>,
    ClusterLayoutOptions<Item>,
    ColumnsLayoutOptions<Item>,
    DendrogramLayoutOptions<Item>,
    FishboneLayoutOptions<Item>,
    ForceAtlasLayoutOptions<Way>,
    HiveLayoutOptions<Item>,
    HoneycombLayoutOptions<Item>,
    IndentedLayoutOptions<Item>,
    LineageLayoutOptions,
    MindMapLayoutOptions<Item>,
    ScatterLayoutOptions<Item>,
    SnakeLayoutOptions<Item>,
    SpiralLayoutOptions<Item>,
    StressLayoutOptions<Way>,
    SwimlaneLayoutOptions<Item>,
    TimelineLayoutOptions<Item>,
    TreeArrangementOptions<Item>,
    TreemapLayoutOptions<Item>
  ]
  layouts: readonly [
    DirectLayout<Item>,
    SteppedLayout<Item, Way>,
    RegionLayout<Item>,
    TimelineLayout<Item>,
    ScatterLayout<Item>
  ]
} = {
  options: [
    { center: { x: 0, y: 0 }, nodeGap: 4, order: 'at' },
    { sides: 'both' },
    { rootId: 1 },
    { group: field },
    { column: field, direction },
    { shape: 'radial' },
    { boneGap: 10 },
    { weight: way },
    { axis: field },
    { order: 'at' },
    { indent: 20 },
    { focusId: 1 },
    { levelGap: 30 },
    { x: 'at', y: 'size' },
    { columns: 3 },
    { order: 'at' },
    { distance: way },
    { lane: field },
    { time: 'at' },
    { nodeGap: 3 },
    { value: 'size' }
  ],
  layouts: [
    createSpiralLayout<Item>(),
    createStressLayout<Item, Way>(),
    createClusterLayout<Item>({ group: 'team' }),
    createTimelineLayout<Item>({ time: 'at' }),
    createScatterLayout<Item>({ x: 'at', y: 'size' })
  ]
}

it('accepts field names, functions and shared options', () => {
  expect(typed.options).toHaveLength(21)
  for (const layout of typed.layouts) expect(layout.name).toBeTruthy()
})

it('uses the spacing and scale options', () => {
  const snapshot = snapshotOf(network(12, 20))
  const area = (options: Partial<ClusterLayoutOptions<Item>>) => {
    const layout = createClusterLayout<Item, Way>({ group: 'team', ...options })
    const { width } = layout.run(snapshot).bounds!
    return { width, radius: layout.getRegions()[0]!.radius! }
  }
  expect(area({ groupPadding: 40 }).radius).toBeCloseTo(area({}).radius + 24)
  expect(area({ groupGap: 300 }).width).toBeGreaterThan(area({}).width)

  const lane = (lanePadding: number) => {
    const layout = createTimelineLayout<Item, Way>({
      time: 'at',
      lane: 'team',
      lanePadding
    })
    layout.run(snapshot)
    return layout.getRegions()[0]!.height
  }
  expect(lane(50)).toBeCloseTo(lane(20) + 60)

  const rows = createSnakeLayout<Item, Way>({ columns: 6, rowGap: 100 })
  expect(rows.run(snapshot).bounds!.height).toBe(180)

  const scale = createScatterLayout<Item, Way>({
    x: 'at',
    y: 'size',
    yScale: 'log'
  })
  const near = createGraphStore<Item, Way>({
    nodes: [1, 10, 100].map((size) => ({
      id: size,
      data: { team: '', at: size, size }
    })),
    edges: []
  }).snapshot()
  expect(scale.run(near).positions.map(({ position }) => position.y)).toEqual([
    250, 0, -250
  ])

  const hive = createHiveLayout<Item, Way>({ axis: 'team', order: 'at' })
  const placed = hive.run(snapshot).positions
  const team = snapshot.nodes
    .map(({ data }, index) => ({ ...data!, ...placed[index]!.position }))
    .filter(({ team }) => team === snapshot.nodes[0]!.data!.team)
    .sort((a, b) => a.at - b.at)
  const steps = team
    .slice(1)
    .map(({ x, y }, index) => [
      Math.sign(Math.round(x - team[index]!.x)),
      Math.sign(Math.round(y - team[index]!.y))
    ])
  for (const step of steps) expect(step).toEqual(steps[0])
})

it('uses the length and gravity options of the network layouts', async () => {
  const snapshot = snapshotOf(tree(30))
  const run = async (options: ForceAtlasLayoutOptions<Way>) =>
    (await createForceAtlasLayout<Item, Way>(options).run(snapshot)).bounds!
  expect((await run({ linkDistance: 400 })).width).toBeGreaterThan(
    (await run({ linkDistance: 100 })).width * 2
  )
  expect(await run({ gravity: 4 })).not.toEqual(await run({ gravity: 1 }))
})
