import { describe, expect, it } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CirclePackLayout,
  createCirclePackLayout,
  isSameLayoutConfiguration,
  packCircles,
  type CirclePackItem,
  type CirclePackLayoutDiagnostics,
  type CirclePackLayoutOptions,
  type CirclePackSpacing,
  type LayoutGeometrySnapshot,
  type PackedCircle
} from '@graphspotlight/layouts'

function random(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}
/** Checks gaps between siblings and padding inside parents. */
function verify(
  items: readonly CirclePackItem[],
  circles: readonly PackedCircle[],
  { nodeGap = 4, padding = 8 }: CirclePackSpacing = {}
) {
  expect(circles).toHaveLength(items.length)
  const parents = new Map(items.map(({ id, parentId }) => [id, parentId]))
  const byId = new Map(circles.map((circle) => [circle.id, circle]))
  const siblings = new Map<unknown, PackedCircle[]>()
  const distance = (a: PackedCircle, b: PackedCircle) =>
    Math.hypot(a.x - b.x, a.y - b.y)
  let overlap = 0
  let outside = 0
  for (const circle of circles) {
    expect(Number.isFinite(circle.x + circle.y + circle.radius)).toBe(true)
    const parent = byId.get(parents.get(circle.id) ?? NaN)
    const others = siblings.get(parent) ?? []
    for (const other of others) {
      const needed = other.radius + circle.radius + nodeGap
      overlap = Math.max(overlap, needed - distance(other, circle))
    }
    others.push(circle)
    siblings.set(parent, others)
    if (!parent) continue
    expect(circle.depth).toBe(parent.depth + 1)
    outside = Math.max(
      outside,
      distance(parent, circle) + circle.radius + padding - parent.radius
    )
  }
  const scale = Math.max(1, ...circles.map(({ radius }) => radius))
  expect(overlap / scale).toBeLessThan(1e-6)
  expect(outside / scale).toBeLessThan(1e-6)
}
function star(radii: readonly number[]): CirclePackItem[] {
  return [
    { id: 'all' },
    ...radii.map((radius, id) => ({ id, parentId: 'all', radius }))
  ]
}
const folders: RawGraph<{ parent: string | null; size?: number }> = {
  nodes: [
    { id: 'app', data: { parent: null } },
    { id: 'lib', data: { parent: 'app' } },
    { id: 'main', data: { parent: 'app', size: 12 } },
    { id: 'a', data: { parent: 'lib', size: 20 } },
    { id: 'b', data: { parent: 'lib', size: 9 } },
    { id: 'readme', data: { parent: null, size: 7 } }
  ],
  edges: [{ id: 'import', source: 'main', target: 'a' }]
}
type Folder = { parent: string | null; size?: number }
const byFolder: CirclePackLayoutOptions<Folder> = {
  parentId: ({ data }) => data!.parent,
  radius: ({ data }) => data!.size!
}

describe('packCircles', () => {
  it('keeps siblings apart and children inside for many sizes', () => {
    const next = random(7)
    for (let run = 0; run < 60; run++) {
      const spread = next() * 5
      const items = star(
        Array.from(
          { length: 1 + Math.floor(next() * 90) },
          () => 10 ** (next() * spread)
        )
      )
      const spacing = { nodeGap: run % 3, padding: run % 4 }
      verify(items, packCircles(items, spacing), spacing)
    }
  })

  it('fits the outer circle tightly', () => {
    const [outer, ...inner] = packCircles(star(Array(500).fill(5)), {
      nodeGap: 0,
      padding: 0
    })
    const touching = inner.filter(
      ({ x, y, radius }) =>
        Math.hypot(x - outer.x, y - outer.y) + radius >
        outer.radius * (1 - 1e-9)
    )
    expect(touching.length).toBeGreaterThanOrEqual(2)
    expect((500 * 5 ** 2) / outer.radius ** 2).toBeGreaterThan(0.8)

    // One, two and three circles have a known smallest circle around them.
    const around = (count: number) =>
      packCircles(star(Array(count).fill(1)), { nodeGap: 0, padding: 0 })[0]
        .radius
    expect(around(1)).toBe(1)
    expect(around(2)).toBeCloseTo(2, 12)
    expect(around(3)).toBeCloseTo(1 + 2 / Math.sqrt(3), 12)
  })

  it('handles zero, equal and very different radii', () => {
    for (const radii of [
      [0],
      [0, 0, 0, 0],
      [3, 0, 0, 0],
      [3, 2, 0, 0, 0],
      [1e6, ...Array(200).fill(1e-3)],
      [1e6, 1e6, 1e-3, 1e-3, 0]
    ])
      for (const nodeGap of [0, 2])
        verify(star(radii), packCircles(star(radii), { nodeGap }), { nodeGap })
  })

  it('does not depend on the order of the input', () => {
    const next = random(3)
    const items: CirclePackItem[] = Array.from({ length: 200 }, (_, id) => ({
      id,
      parentId: id < 5 ? null : Math.floor(next() * Math.min(id, 40)),
      radius: 1 + Math.floor(next() * 4)
    }))
    const circles = packCircles(items)
    verify(items, circles)
    expect(packCircles([...items].reverse())).toEqual(circles)
    expect(circles.map(({ depth }) => depth)).toEqual(
      circles.map(({ depth }) => depth).sort((a, b) => a - b)
    )
    expect(Object.isFrozen(circles) && Object.isFrozen(circles[0])).toBe(true)
  })

  it('centers the packing and accepts empty input', () => {
    expect(packCircles([])).toEqual([])
    expect(
      packCircles([{ id: 1, radius: 3 }], { origin: { x: 10, y: -4 } })
    ).toEqual([{ id: 1, x: 10, y: -4, radius: 3, depth: 0 }])
    const [a, b] = packCircles([
      { id: 'a', radius: 5 },
      { id: 'b', radius: 5 }
    ])
    expect(a.x + b.x).toBeCloseTo(0)
    expect(b.x - a.x).toBeCloseTo(14)
  })

  it('packs a deep chain and a wide star without recursion', () => {
    const depth = 20000
    const chain = packCircles(
      Array.from({ length: depth }, (_, id) => ({
        id,
        parentId: id ? id - 1 : null,
        radius: 1
      })),
      { padding: 2 }
    )
    expect(chain[0]).toMatchObject({ id: 0, radius: 2 * depth - 1, depth: 0 })
    expect(chain.at(-1)).toMatchObject({ id: depth - 1, depth: depth - 1 })

    const next = random(11)
    const items = star(Array.from({ length: 2000 }, () => 1 + next() * 20))
    verify(items, packCircles(items))
  })

  it('explains invalid input', () => {
    expect(() => packCircles([{ id: 'a' }])).toThrow(/needs a finite/)
    expect(() => packCircles([{ id: 'a', radius: -1 }])).toThrow(
      /a has nothing/
    )
    expect(() => packCircles([{ id: 'a', radius: NaN }])).toThrow(TypeError)
    expect(() =>
      packCircles([
        { id: 1, radius: 1 },
        { id: '1', radius: 1 }
      ])
    ).toThrow(/unique/)
    expect(() =>
      packCircles([{ id: 'a', parentId: 'gone', radius: 1 }])
    ).toThrow(/parent gone, which is missing/)
    expect(() =>
      packCircles([
        { id: 'a', parentId: 'b' },
        { id: 'b', parentId: 'a' }
      ])
    ).toThrow(/cycle of parents at a/)
    expect(() => packCircles([], { nodeGap: -1 })).toThrow(RangeError)
    expect(() => packCircles([], { padding: Infinity })).toThrow(RangeError)
  })
})

describe('circle pack layout', () => {
  it('reads parents from node data and reports every radius', () => {
    const snapshot = createGraphStore(folders).snapshot()
    const layout: CirclePackLayout<Folder> = createCirclePackLayout(byFolder)
    expect(layout.getDiagnostics()).toBeNull()
    const result = layout.run(snapshot)
    const report: CirclePackLayoutDiagnostics = layout.getDiagnostics()!

    expect(result.positions.map(({ id }) => id)).toEqual(
      snapshot.nodes.map(({ id }) => id)
    )
    const items = folders.nodes.map(({ id, data }) => ({
      id,
      parentId: data!.parent,
      radius: data!.size
    }))
    expect(report.circles).toEqual(packCircles(items))
    verify(items, report.circles)
    for (const { id, x, y } of report.circles)
      expect(result.positions.find((node) => node.id === id)!.position).toEqual(
        { x, y }
      )
    expect(report.rootKeys).toEqual(['app', 'readme'])
    expect(report.referenceEdgeKeys).toEqual(['import'])
    expect(report.pointNodeKeys).toEqual([])
    const roots = report.circles.filter(({ depth }) => depth === 0)
    expect(result.bounds!.width).toBeCloseTo(
      Math.max(...roots.map(({ x, radius }) => x + radius)) -
        Math.min(...roots.map(({ x, radius }) => x - radius))
    )
  })

  it('reads parents from edges with the rules of the tree layout', () => {
    const snapshot = createGraphStore({
      nodes: ['a', 'b', 'c', 'd', 'x', 'y'].map((id) => ({ id })),
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ac', source: 'a', target: 'c' },
        { id: 'cd', source: 'c', target: 'd' },
        { id: 'xy', source: 'x', target: 'y' }
      ]
    }).snapshot()
    const depths = (options: CirclePackLayoutOptions) => {
      const layout = createCirclePackLayout({ radius: 5, ...options })
      layout.run(snapshot)
      return Object.fromEntries(
        layout.getDiagnostics()!.circles.map(({ id, depth }) => [id, depth])
      )
    }
    expect(depths({})).toEqual({ a: 0, x: 0, b: 1, c: 1, y: 1, d: 2 })
    expect(depths({ traversal: 'undirected', rootIds: ['d'] })).toEqual({
      a: 2,
      b: 3,
      c: 1,
      d: 0,
      x: 0,
      y: 1
    })
    // Seen from child to parent, a has two parents.
    expect(() => depths({ traversal: 'incoming' })).toThrow(/multiple parents/)

    const cyclic = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ba', source: 'b', target: 'a' }
      ]
    }).snapshot()
    expect(() => createCirclePackLayout().run(cyclic)).toThrow(/cycle/)
    const spanning = createCirclePackLayout({ mode: 'spanning', radius: 5 })
    spanning.run(cyclic)
    expect(spanning.getDiagnostics()).toMatchObject({
      rootKeys: ['a'],
      referenceEdgeKeys: ['ba']
    })
  })

  it('uses measured sizes for nodes without children', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'p' }, { id: 'round' }, { id: 'card' }, { id: 'unknown' }],
      edges: ['round', 'card', 'unknown'].map((id) => ({
        source: 'p',
        target: id
      }))
    }).snapshot()
    const body = (id: string, width: number, height: number, pad: number) => ({
      id,
      key: id,
      size: { width, height },
      padding: { top: pad, right: pad, bottom: pad, left: pad }
    })
    const geometry: LayoutGeometrySnapshot = {
      units: 'world',
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 1,
        metricsRevision: 2
      },
      nodes: [
        body('p', 900, 900, 0),
        body('round', 40, 40, 5),
        body('card', 60, 80, 0)
      ],
      labels: []
    }
    const layout = createCirclePackLayout()
    const result = layout.run(snapshot, { geometry })
    const radius = new Map(
      layout
        .getDiagnostics()!
        .circles.map((circle) => [circle.id, circle.radius])
    )
    expect(radius.get('round')).toBe(25)
    expect(radius.get('card')).toBe(50)
    expect(radius.get('unknown')).toBe(0)
    expect(radius.get('p')).toBeLessThan(120)
    expect(layout.getDiagnostics()!.pointNodeKeys).toEqual(['unknown'])
    expect(result.provenance).toEqual(geometry.provenance)

    // A radius of your own wins over measurements.
    const fixed = createCirclePackLayout({ radius: 10 })
    fixed.run(snapshot, { geometry })
    expect(fixed.getDiagnostics()!.pointNodeKeys).toEqual([])
    expect(fixed.getDiagnostics()!.circles.at(-1)!.radius).toBe(10)
  })

  it('compares options and treats callbacks as a new layout', () => {
    const same = () => createCirclePackLayout({ radius: 5, padding: 3 })
    expect(isSameLayoutConfiguration(same(), same())).toBe(true)
    for (const options of [
      { radius: 5, padding: 4 },
      { radius: 6, padding: 3 },
      { radius: 5, padding: 3, rootIds: ['a'] }
    ])
      expect(
        isSameLayoutConfiguration(same(), createCirclePackLayout(options))
      ).toBe(false)
    expect(createCirclePackLayout(byFolder).configurationKey).toBeUndefined()
  })

  it('rejects invalid options, missing parents and oversized graphs', () => {
    expect(() => createCirclePackLayout({ radius: -1 })).toThrow(RangeError)
    expect(() => createCirclePackLayout({ padding: -1 })).toThrow(RangeError)
    expect(() =>
      createCirclePackLayout({ parentId: 'parent' as never })
    ).toThrow(TypeError)
    expect(() =>
      createCirclePackLayout({ parentId: () => null, rootIds: ['a'] })
    ).toThrow(/rootIds applies to edges/)
    const snapshot = createGraphStore(folders).snapshot()
    const run = (options: CirclePackLayoutOptions<Folder>) => () =>
      createCirclePackLayout({ ...byFolder, ...options }).run(snapshot)
    expect(run({ maxNodes: 2 })).toThrow(RangeError)
    expect(run({ parentId: () => 'gone' })).toThrow(/missing/)
    expect(run({ radius: () => NaN })).toThrow(/a finite, nonnegative radius/)
    expect(
      createCirclePackLayout().run(createGraphStore().snapshot())
    ).toMatchObject({ positions: [], bounds: null })
  })

  it('runs in an engine with measured nodes', async () => {
    const graph = {
      nodes: ['p', 'a', 'b'].map((id) => ({ id })),
      edges: ['a', 'b'].map((target) => ({ source: 'p', target }))
    }
    const layout = createCirclePackLayout({ nodeGap: 6 })
    const engine = createGraphEngine({
      graph,
      layout,
      theme: { node: { radius: 15 } }
    })
    await engine.runLayout({ measureNodes: {} })
    const [, a, b] = engine.snapshot().nodes.map(({ position }) => position!)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(36)
    expect(layout.capabilities).toEqual({
      nodeGeometry: 'optional',
      measuresNodes: true,
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(layout.name).toBe('circle-pack')
    expect(new CirclePackLayout({ nodeGap: 6 }).configurationKey).toBe(
      layout.configurationKey
    )
    engine.destroy()
  })
})
