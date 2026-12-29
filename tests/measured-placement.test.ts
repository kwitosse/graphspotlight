import { createGraphStore, type GraphInput } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createLayoutPipeline,
  createRadialLayout,
  createTreeLayout,
  type GraphLayout,
  type LayoutGeometrySnapshot,
  type LayoutResult,
  type TreeLayoutOptions
} from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

interface Point {
  readonly x: number
  readonly y: number
}

/** A tree in which node `index` hangs below node `parent(index)`. */
function tree(count: number, parent: (index: number) => number): GraphInput {
  return {
    nodes: Array.from({ length: count }, (_, index) => ({ id: `n${index}` })),
    edges: Array.from({ length: count - 1 }, (_, index) => ({
      id: `e${index + 1}`,
      source: `n${parent(index + 1)}`,
      target: `n${index + 1}`,
      directed: true
    }))
  }
}
function random(seed: number): () => number {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}
const cards = (count: number) => tree(count, (index) => (index - 1) >> 2)

function measure(
  graph: GraphInput,
  size: (index: number) => { width: number; height: number } = () => ({
    width: 160,
    height: 40
  }),
  padding = { top: 8, right: 8, bottom: 8, left: 8 }
) {
  const snapshot = createGraphStore(graph).snapshot()
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 2
    },
    nodes: snapshot.nodes.map(({ id, key }, index) => ({
      id,
      key,
      size: size(index),
      padding
    })),
    labels: []
  }
  return { snapshot, geometry }
}
function boxes(result: LayoutResult, geometry: LayoutGeometrySnapshot) {
  const measured = new Map(geometry.nodes.map((node) => [node.key, node]))
  return result.positions.map(({ key, position }) => {
    const { size, padding } = measured.get(key)!
    return {
      key,
      left: position.x - size.width / 2 - padding.left,
      right: position.x + size.width / 2 + padding.right,
      top: position.y - size.height / 2 - padding.top,
      bottom: position.y + size.height / 2 + padding.bottom
    }
  })
}
function countOverlaps(
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot
): number {
  const all = boxes(result, geometry)
  return all.reduce(
    (sum, a, index) =>
      sum +
      all
        .slice(index + 1)
        .filter(
          (b) =>
            a.left < b.right &&
            b.left < a.right &&
            a.top < b.bottom &&
            b.top < a.bottom
        ).length,
    0
  )
}
function boundsMatch(result: LayoutResult, geometry: LayoutGeometrySnapshot) {
  const all = boxes(result, geometry)
  expect(result.bounds!.minX).toBeCloseTo(Math.min(...all.map((b) => b.left)))
  expect(result.bounds!.maxX).toBeCloseTo(Math.max(...all.map((b) => b.right)))
  expect(result.bounds!.minY).toBeCloseTo(Math.min(...all.map((b) => b.top)))
  expect(result.bounds!.maxY).toBeCloseTo(Math.max(...all.map((b) => b.bottom)))
}

const side = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
const cross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) * side(a, b, d) < -1e-6 && side(c, d, a) * side(c, d, b) < -1e-6

/** Edge lines, as routes or straight between the nodes. */
function lines(
  snapshot: ReturnType<typeof measure>['snapshot'],
  result: LayoutResult
) {
  const at = new Map(result.positions.map((item) => [item.key, item.position]))
  const routes = new Map(
    result.edgeRoutes?.mode === 'replace'
      ? result.edgeRoutes.items.map((item) => [item.key, item.points])
      : []
  )
  return snapshot.edges.map(({ key, sourceKey, targetKey }) => ({
    sourceKey,
    targetKey,
    points: routes.get(key) ?? [at.get(sourceKey)!, at.get(targetKey)!]
  }))
}
function countCrossings(edges: ReturnType<typeof lines>): number {
  let count = 0
  edges.forEach((a, index) => {
    for (const b of edges.slice(index + 1)) {
      if (
        [a.sourceKey, a.targetKey].some((key) =>
          [b.sourceKey, b.targetKey].includes(key)
        )
      )
        continue
      for (let i = 1; i < a.points.length; i++)
        for (let j = 1; j < b.points.length; j++)
          if (cross(a.points[i - 1], a.points[i], b.points[j - 1], b.points[j]))
            count++
    }
  })
  return count
}
/** Edges that pass behind the body of a node that is not one of their ends. */
function countHidden(
  edges: ReturnType<typeof lines>,
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot
): number {
  const none = { top: 0, right: 0, bottom: 0, left: 0 }
  const bodies = boxes(result, {
    ...geometry,
    nodes: geometry.nodes.map((node) => ({ ...node, padding: none }))
  })
  const inside = (a: Point, b: Point, box: (typeof bodies)[number]) => {
    let from = 0
    let to = 1
    for (const [step, room] of [
      [a.x - b.x, a.x - box.left],
      [b.x - a.x, box.right - a.x],
      [a.y - b.y, a.y - box.top],
      [b.y - a.y, box.bottom - a.y]
    ]) {
      if (step === 0) {
        if (room <= 0) return false
      } else if (step < 0) from = Math.max(from, room / step)
      else to = Math.min(to, room / step)
    }
    return to - from > 1e-6
  }
  return edges.filter(({ sourceKey, targetKey, points }) =>
    bodies.some(
      (box) =>
        box.key !== sourceKey &&
        box.key !== targetKey &&
        points.some(
          (point, index) => index > 0 && inside(points[index - 1], point, box)
        )
    )
  ).length
}

describe('measured nodes in force, circular and grid layouts', () => {
  const layouts: Record<string, () => GraphLayout> = {
    force: () => createForceLayout(),
    circular: () => createCircularLayout(),
    grid: () => createGridLayout()
  }
  const sizes = [
    () => ({ width: 160, height: 40 }),
    (index: number) => ({
      width: 20 + ((index * 53) % 240),
      height: 16 + ((index * 31) % 130)
    }),
    (index: number) =>
      index === 3 ? { width: 900, height: 500 } : { width: 24, height: 24 }
  ]

  it.each(Object.keys(layouts))(
    'leaves no overlaps in the %s layout',
    async (name) => {
      for (const size of sizes)
        for (const count of [1, 2, 7, 40]) {
          const { snapshot, geometry } = measure(cards(count), size, {
            top: 3,
            right: 12,
            bottom: 1,
            left: 5
          })
          const layout = layouts[name]()
          expect(layout.capabilities?.nodeGeometry).toBe('optional')
          const result = await layout.run(snapshot, { geometry })
          expect(result.positions.map(({ key }) => key)).toEqual(
            snapshot.nodes.map(({ key }) => key)
          )
          expect(countOverlaps(result, geometry)).toBe(0)
          expect(result.provenance).toEqual(geometry.provenance)
          boundsMatch(result, geometry)
          expect(await layouts[name]().run(snapshot, { geometry })).toEqual(
            result
          )
        }
    }
  )

  it.each(Object.keys(layouts))(
    'uses measureNodes of the engine in the %s layout',
    async (name) => {
      const graph = cards(40)
      const engine = createGraphEngine({
        graph: {
          ...graph,
          nodes: graph.nodes.map((node) => ({
            ...node,
            attributes: { 'graphora:nodeSize': { width: 160, height: 40 } }
          }))
        }
      })
      await engine.startLayout(layouts[name](), {
        measureNodes: { padding: 8 }
      }).finished
      const { geometry } = measure(graph)
      const positions = engine
        .snapshot()
        .nodes.map(({ id, key, position }) => ({
          id,
          key,
          position: position!
        }))
      expect(countOverlaps({ positions, bounds: null }, geometry)).toBe(0)
      engine.destroy()
    }
  )

  it.each(Object.keys(layouts))(
    'rejects foreign measurements and handles missing ones in the %s layout',
    async (name) => {
      const { snapshot, geometry } = measure(cards(5))
      const run = async (value: LayoutGeometrySnapshot) =>
        layouts[name]().run(snapshot, { geometry: value })
      await expect(
        run({
          ...geometry,
          provenance: { ...geometry.provenance, graphVersion: 99 }
        })
      ).rejects.toThrow('graph version')
      await expect(
        run({
          ...geometry,
          nodes: [{ ...geometry.nodes[0], key: 'other' }]
        })
      ).rejects.toThrow('unknown node')
      const partial = await run({ ...geometry, nodes: [geometry.nodes[0]] })
      expect(partial.positions).toHaveLength(5)
      const empty = measure({ nodes: [], edges: [] })
      expect(
        await layouts[name]().run(empty.snapshot, { geometry: empty.geometry })
      ).toEqual({
        positions: [],
        bounds: null,
        provenance: empty.geometry.provenance
      })
    }
  )

  it('fits each grid column and row and keeps larger cells', () => {
    const { snapshot, geometry } = measure(
      cards(4),
      (index) => ({ width: index === 0 ? 300 : 40, height: 40 }),
      { top: 0, right: 0, bottom: 0, left: 0 }
    )
    const at = (options = {}) =>
      createGridLayout({ columns: 2, ...options })
        .run(snapshot, { geometry })
        .positions.map(({ position }) => position)
    // Columns are 316 and 120 wide. The rows keep the default height.
    expect(at()).toEqual([
      { x: -60, y: -48 },
      { x: 158, y: -48 },
      { x: -60, y: 48 },
      { x: 158, y: 48 }
    ])
    expect(at({ cellWidth: 400 })).toEqual(
      createGridLayout({ columns: 2, cellWidth: 400 })
        .run(snapshot)
        .positions.map(({ position }) => position)
    )
    const small = measure(cards(3), () => ({ width: 24, height: 24 }))
    expect(
      createGridLayout({ columns: 5 }).run(small.snapshot, {
        geometry: small.geometry
      }).positions
    ).toEqual(createGridLayout({ columns: 5 }).run(small.snapshot).positions)
  })

  it('treats the circle radius as a minimum and keeps preserved nodes', () => {
    const { snapshot, geometry } = measure(cards(12))
    const radius = (value: number) => {
      const { x, y } = createCircularLayout({ radius: value }).run(snapshot, {
        geometry
      }).positions[0].position
      return Math.hypot(x, y)
    }
    const needed = radius(0)
    expect(needed).toBeGreaterThan(100)
    expect(radius(100)).toBe(needed)
    expect(radius(5000)).toBe(5000)

    const graph = cards(12)
    const placed = measure({
      ...graph,
      nodes: graph.nodes.map((node, index) =>
        index === 0 ? { ...node, position: { x: 7, y: 9 } } : node
      )
    })
    expect(
      createCircularLayout({ preserveExistingPositions: true }).run(
        placed.snapshot,
        { geometry: placed.geometry }
      ).positions[0].position
    ).toEqual({ x: 7, y: 9 })
  })

  it('separates crowded force nodes, also with accessors and no iterations', () => {
    const star = measure(tree(61, () => 0))
    expect(
      countOverlaps(
        createForceLayout().run(star.snapshot, { geometry: star.geometry }),
        star.geometry
      )
    ).toBe(0)
    const { snapshot, geometry } = measure(cards(40))
    for (const layout of [
      createForceLayout({ iterations: 0, linkDistance: 1 }),
      createForceLayout({
        accessors: { nodeCollisionRadius: () => 4, linkDistance: () => 10 }
      })
    ]) {
      const result = layout.run(snapshot, { geometry })
      expect(countOverlaps(result, geometry)).toBe(0)
      expect(result.provenance).toEqual(geometry.provenance)
    }
  })

  it('leaves few force crossings, although large nodes cannot pass', () => {
    const next = random(11)
    const pick = (count: number) => Math.floor(next() * count)
    const graph = {
      nodes: Array.from({ length: 40 }, (_, index) => ({ id: `n${index}` })),
      edges: Array.from({ length: 60 }, (_, index) => ({
        id: `e${index}`,
        source: `n${pick(20) * 2}`,
        target: `n${pick(20) * 2 + 1}`
      }))
    }
    const { snapshot, geometry } = measure(graph)
    const layout = createForceLayout()
    const points = countCrossings(lines(snapshot, layout.run(snapshot)))
    const result = layout.run(snapshot, { geometry })
    expect(countCrossings(lines(snapshot, result))).toBeLessThan(points * 1.2)
    expect(countOverlaps(result, geometry)).toBe(0)
  })

  it('works as the first stage of a pipeline', async () => {
    const { snapshot, geometry } = measure(cards(12))
    const result = await createLayoutPipeline({
      positions: { layout: createGridLayout() }
    }).run(snapshot, { geometry })
    expect(countOverlaps(result, geometry)).toBe(0)
  })
})

/** Three managers with 9, 4 and 1 people, and an assistant without any. */
const company: GraphInput = {
  nodes: [
    'boss',
    'a',
    'b',
    'c',
    'd',
    ...Array.from({ length: 9 }, (_, index) => `a${index}`),
    ...Array.from({ length: 4 }, (_, index) => `b${index}`),
    'c0'
  ].map((id) => ({ id })),
  edges: [
    ...['a', 'b', 'c', 'd'].map((target) => ({ source: 'boss', target })),
    ...Array.from({ length: 9 }, (_, index) => ({
      source: 'a',
      target: `a${index}`
    })),
    ...Array.from({ length: 4 }, (_, index) => ({
      source: 'b',
      target: `b${index}`
    })),
    { source: 'c', target: 'c0' }
  ].map((edge) => ({ ...edge, id: `${edge.source}-${edge.target}` }))
}

describe('stacked leaves in the tree layout', () => {
  const output = { edgeRoutes: 'if-supported' } as const

  it('makes a wide chart compact and keeps every edge clear', () => {
    const { snapshot, geometry } = measure(company, (index) => ({
      width: 90 + ((index * 37) % 80),
      height: 30 + ((index * 23) % 50)
    }))
    const row = createTreeLayout().run(snapshot, { geometry })
    for (const direction of ['TB', 'BT', 'LR', 'RL'] as const)
      for (const maxLeavesPerColumn of [1, 3, 10]) {
        const layout = createTreeLayout({
          leafPlacement: 'stacked',
          maxLeavesPerColumn,
          direction
        })
        const result = layout.run(snapshot, { geometry, output })
        const edges = lines(snapshot, result)
        expect(countOverlaps(result, geometry)).toBe(0)
        expect(countCrossings(edges)).toBe(0)
        expect(countHidden(edges, result, geometry)).toBe(0)
        for (const { points } of edges)
          for (let index = 1; index < points.length; index++)
            expect(
              Math.min(
                Math.abs(points[index].x - points[index - 1].x),
                Math.abs(points[index].y - points[index - 1].y)
              )
            ).toBeLessThan(1e-6)
        expect(result.provenance).toEqual(geometry.provenance)
      }
    const stacked = createTreeLayout({ leafPlacement: 'stacked' }).run(
      snapshot,
      { geometry }
    )
    expect(row.bounds!.width / row.bounds!.height).toBeGreaterThan(5)
    expect(stacked.bounds!.width / stacked.bounds!.height).toBeLessThan(2)
  })

  it('stacks the leaves of a very wide tree without an option', () => {
    // A root with teams of four people each.
    const teams = (count: number): GraphInput => {
      const pairs = Array.from({ length: count }, (_, team) => [
        ['root', `t${team}`],
        ...Array.from({ length: 4 }, (_, at) => [`t${team}`, `t${team}-${at}`])
      ]).flat()
      return {
        nodes: ['root', ...pairs.map(([, target]) => target)].map((id) => ({
          id
        })),
        edges: pairs.map(([source, target]) => ({ source, target }))
      }
    }
    const run = (
      count: number,
      options: TreeLayoutOptions = {},
      previousPositions?: LayoutResult['positions']
    ) => {
      const { snapshot, geometry } = measure(teams(count))
      const { positions } = createTreeLayout(options).run(snapshot, {
        geometry,
        previousPositions,
        output
      })
      return positions
    }
    const isStacked = (positions: LayoutResult['positions']) =>
      new Set(positions.map(({ position }) => position.y)).size > 3

    expect(run(3)).toEqual(run(3, { leafPlacement: 'row' }))
    expect(run(12)).toEqual(run(12, { leafPlacement: 'stacked' }))
    expect(isStacked(run(12, { leafPlacement: 'row' }))).toBe(false)
    expect(isStacked(run(12, { subtreePacking: 'compact' }))).toBe(false)
    // Straight edges would pass behind the nodes of a stack.
    const { snapshot } = measure(teams(12))
    expect(isStacked(createTreeLayout().run(snapshot).positions)).toBe(false)
    // A tree that runs to the side is a list already.
    expect(run(12, { direction: 'LR' })).toEqual(
      run(12, { direction: 'LR', leafPlacement: 'row' })
    )
    expect(
      createTreeLayout().run(createGraphStore({ nodes: [] }).snapshot())
        .positions
    ).toEqual([])

    // A bit smaller or larger, it keeps the look it had.
    const middle = Array.from({ length: 12 }, (_, at) => at + 1).filter(
      (count) =>
        isStacked(run(count, {}, run(12))) && !isStacked(run(count, {}, run(3)))
    )
    expect(middle.length).toBeGreaterThan(1)
    expect(isStacked(run(1, {}, run(12)))).toBe(false)
  })

  it('leaves room for the names below stacked nodes', () => {
    const { snapshot, geometry } = measure(tree(9, () => 0))
    const size = { width: 90, height: 16 }
    const { positions } = createTreeLayout({ leafPlacement: 'stacked' }).run(
      snapshot,
      {
        geometry,
        labelSizes: snapshot.nodes.map(({ id, key }, index) => ({
          id: key,
          ownerType: 'node' as const,
          ownerId: id,
          ownerKey: key,
          size: { ...size, width: 60 + 20 * index },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }))
      }
    )
    const leaves = positions.filter(({ key }) => key !== 'n0')
    expect(new Set(leaves.map(({ position }) => position.x)).size).toBe(1)
    const heights = new Map(
      geometry.nodes.map(({ key, size: { height } }) => [key, height])
    )
    const sorted = [...leaves].sort((a, b) => a.position.y - b.position.y)
    for (let at = 1; at < sorted.length; at++) {
      const [above, below] = [sorted[at - 1], sorted[at]]
      const room =
        below.position.y -
        above.position.y -
        (heights.get(above.key)! + heights.get(below.key)!) / 2
      expect(room).toBeGreaterThan(size.height + 12)
    }
  })

  it('continues long stacks in columns of similar length', () => {
    const { snapshot, geometry } = measure(tree(24, () => 0))
    const result = createTreeLayout({ leafPlacement: 'stacked' }).run(
      snapshot,
      { geometry }
    )
    const columns = new Map<number, number>()
    for (const { key, position } of result.positions)
      if (key !== 'n0')
        columns.set(position.x, (columns.get(position.x) ?? 0) + 1)
    expect([...columns.values()].sort()).toEqual([7, 8, 8])
  })

  it('returns routes only when asked and follows traversal and pins', () => {
    const { snapshot, geometry } = measure({
      ...company,
      nodes: company.nodes.map((node) =>
        node.id === 'a3' ? { ...node, position: { x: 500, y: -70 } } : node
      )
    })
    const options = { leafPlacement: 'stacked' } as const
    const layout = createTreeLayout(options)
    expect(layout.capabilities).toMatchObject({
      edgeRoutes: true,
      edgeRoutesByDefault: true
    })
    expect(layout.run(snapshot, { geometry }).edgeRoutes).toBeUndefined()

    const required = { edgeRoutes: 'required' } as const
    const pinned = createTreeLayout({ ...options, fixedNodeKeys: ['a3'] }).run(
      snapshot,
      { geometry, output: required }
    )
    expect(pinned.positions.some(({ key }) => key === 'a3')).toBe(false)
    const items =
      pinned.edgeRoutes?.mode === 'replace' ? pinned.edgeRoutes.items : []
    const route = items.find(({ key }) => key === 'a-a3')!
    expect(route.points[route.points.length - 1]).toEqual({ x: 500, y: -70 })
    expect(route.points[0]).toEqual(
      pinned.positions.find(({ key }) => key === 'a')!.position
    )

    const upward = createGraphStore({
      ...company,
      edges: company.edges!.map((edge) => ({
        ...edge,
        source: edge.target,
        target: edge.source
      }))
    }).snapshot()
    const reversed = createTreeLayout({
      ...options,
      traversal: 'incoming'
    }).run(upward, { output: required })
    const at = new Map(
      reversed.positions.map(({ key, position }) => [key, position])
    )
    const [first] =
      reversed.edgeRoutes?.mode === 'replace'
        ? reversed.edgeRoutes.items.filter(({ key }) => key === 'a-a0')
        : []
    expect(first.points[0]).toEqual(at.get('a0'))
    expect(first.points[first.points.length - 1]).toEqual(at.get('a'))
  })

  it('draws the routes through the engine without extra options', async () => {
    const engine = createGraphEngine({ graph: company })
    await engine.startLayout(createTreeLayout({ leafPlacement: 'stacked' }))
      .finished
    // Only the edge from c to its single leaf is a straight line.
    const routes = engine.getLayoutArtifacts().edgeRoutes!.map(({ id }) => id)
    expect(routes).toContain('a-a0')
    expect(routes).not.toContain('c-c0')
    engine.destroy()
  })

  it('handles deep trees, spanning trees and invalid options', () => {
    const deep = createGraphStore(
      tree(6000, (index) => Math.max(0, index - 1 - (index % 3)))
    ).snapshot()
    expect(
      createTreeLayout({ leafPlacement: 'stacked' }).run(deep, { output })
        .positions
    ).toHaveLength(6000)
    const cyclic = createGraphStore({
      ...company,
      edges: [...company.edges!, { id: 'back', source: 'b1', target: 'boss' }]
    }).snapshot()
    const spanning = createTreeLayout({
      mode: 'spanning',
      rootIds: ['boss'],
      leafPlacement: 'stacked'
    }).run(cyclic, { output })
    expect(
      spanning.edgeRoutes?.mode === 'replace' &&
        spanning.edgeRoutes.items.some(({ key }) => key === 'back')
    ).toBe(false)
    expect(() => createTreeLayout({ leafPlacement: 'grid' as 'row' })).toThrow(
      'leafPlacement'
    )
    for (const maxLeavesPerColumn of [0, 1.5, NaN])
      expect(() => createTreeLayout({ maxLeavesPerColumn })).toThrow(RangeError)
    expect(() =>
      createTreeLayout({ leafPlacement: 'stacked', subtreePacking: 'compact' })
    ).toThrow('compact')
    const keys = [
      createTreeLayout(),
      createTreeLayout({ leafPlacement: 'stacked' }),
      createTreeLayout({ leafPlacement: 'stacked', maxLeavesPerColumn: 4 })
    ].map((layout) => layout.configurationKey)
    expect(new Set(keys).size).toBe(3)
  })
})

describe('subtree wedges in the radial layout', () => {
  it('draws random trees without crossings, overlaps or hidden edges', () => {
    let crossingsBefore = 0
    for (let seed = 1; seed <= 24; seed++) {
      const next = random(seed * 7919)
      const count = 2 + Math.floor(next() * 90)
      const shape = 0.4 + next() * 2
      const { snapshot, geometry } = measure(
        tree(count, (index) => Math.floor(next() ** shape * index)),
        () => ({ width: 10 + next() * 200, height: 10 + next() * 80 })
      )
      const options = {
        startAngle: seed,
        direction: seed % 2 ? 'clockwise' : 'counterclockwise'
      } as const
      crossingsBefore += countCrossings(
        lines(
          snapshot,
          createRadialLayout({ ...options, placement: 'even' }).run(snapshot, {
            geometry
          })
        )
      )
      const layout = createRadialLayout({ ...options, placement: 'subtree' })
      const result = layout.run(snapshot, { geometry })
      // A tree does the same without the option.
      expect(createRadialLayout(options).run(snapshot, { geometry })).toEqual(
        result
      )
      const edges = lines(snapshot, result)
      expect(countCrossings(edges)).toBe(0)
      expect(countOverlaps(result, geometry)).toBe(0)
      expect(countHidden(edges, result, geometry)).toBe(0)
      const { rings, center } = layout.getDiagnostics()!.components[0]
      const at = new Map(
        result.positions.map(({ key, position }) => [key, position])
      )
      rings.forEach(({ radius, nodeKeys }, index) => {
        if (index > 0) expect(radius).toBeGreaterThan(rings[index - 1].radius)
        for (const key of nodeKeys)
          expect(
            Math.hypot(at.get(key)!.x - center.x, at.get(key)!.y - center.y)
          ).toBeCloseTo(radius, 3)
      })
    }
    expect(crossingsBefore).toBeGreaterThan(1000)
  })

  it('accepts cycles, unreachable nodes, parts and unmeasured graphs', () => {
    const snapshot = createGraphStore({
      nodes: ['a', 'b', 'c', 'd', 'up1', 'up2', 'x', 'y'].map((id) => ({ id })),
      edges: [
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'a'],
        ['a', 'd'],
        ['up1', 'b'],
        ['up2', 'c'],
        ['x', 'y']
      ].map(([source, target]) => ({ source, target, directed: true }))
    }).snapshot()
    const layout = createRadialLayout({
      rootId: 'a',
      traversal: 'outgoing',
      placement: 'subtree'
    })
    const result = layout.run(snapshot)
    expect(result.positions).toHaveLength(8)
    const { rings } = layout.getDiagnostics()!.components[0]
    expect(rings.map(({ nodeKeys }) => nodeKeys)).toEqual([
      ['a'],
      ['b', 'd'],
      ['c'],
      ['up1', 'up2']
    ])
    expect(rings.map(({ unreachable }) => unreachable)).toEqual([
      false,
      false,
      false,
      true
    ])
    expect(
      createRadialLayout({ placement: 'subtree' }).run({
        ...snapshot,
        nodes: [...snapshot.nodes].reverse(),
        edges: [...snapshot.edges].reverse()
      }).positions
    ).toEqual(
      [
        ...createRadialLayout({ placement: 'subtree' }).run(snapshot).positions
      ].reverse()
    )
  })

  it('handles deep trees and validates the option', () => {
    const deep = createGraphStore(
      tree(6000, (index) => (index % 2 ? Math.max(0, index - 2) : index - 1))
    ).snapshot()
    expect(
      createRadialLayout({ placement: 'subtree' }).run(deep).positions
    ).toHaveLength(6000)
    expect(() => createRadialLayout({ placement: 'tree' as 'even' })).toThrow(
      'placement'
    )
    expect(
      createRadialLayout({ placement: 'subtree' }).configurationKey
    ).not.toBe(createRadialLayout().configurationKey)
  })
})
