import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type Point
} from '@graphspotlight/core'
import {
  createForceLayout,
  createInitialLayout,
  type LayoutResult,
  type LayoutNodePosition
} from '@graphspotlight/layouts'

function expectAllPositionsFinite(result: LayoutResult): void {
  for (const nodePosition of result.positions) {
    expect(Number.isFinite(nodePosition.position.x)).toBe(true)
    expect(Number.isFinite(nodePosition.position.y)).toBe(true)
  }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function positionById(
  result: LayoutResult,
  id: string | number
): LayoutNodePosition {
  const position = result.positions.find(
    (nodePosition) => nodePosition.id === id
  )

  if (position === undefined) {
    throw new Error(`Missing position for ${id}.`)
  }

  return position
}

describe('force layout', () => {
  it('offers room for labels without changing the default distances', () => {
    expect(createForceLayout().options).toEqual(
      createForceLayout({ spacing: 'compact' }).options
    )
    expect(createForceLayout().options).toMatchObject({
      linkDistance: 80,
      chargeStrength: -120,
      collisionRadius: 0
    })
    expect(
      createForceLayout({ spacing: 'labels', linkDistance: 140 }).options
    ).toMatchObject({
      linkDistance: 140,
      chargeStrength: -320,
      collisionRadius: 34
    })
    expect(() => createForceLayout({ spacing: 'wide' as never })).toThrow(
      'spacing must be "compact" or "labels"'
    )

    const store = createGraphStore({
      nodes: ['hub', 'a', 'b', 'c', 'd', 'e'].map((id) => ({ id })),
      edges: ['a', 'b', 'c', 'd', 'e'].map((target) => ({
        source: 'hub',
        target
      }))
    })
    const closest = (spacing: 'compact' | 'labels') => {
      const { positions } = createForceLayout({ spacing }).run(store.snapshot())
      return Math.min(
        ...positions.flatMap((a, index) =>
          positions
            .slice(index + 1)
            .map((b) => distance(a.position, b.position))
        )
      )
    }
    expect(closest('labels')).toBeGreaterThan(closest('compact'))
    expect(closest('labels')).toBeGreaterThan(68)
  })

  it('returns no positions and null bounds for an empty graph', () => {
    const store = createGraphStore({ nodes: [] })
    const layout = createForceLayout()

    expect(layout.run(store.snapshot())).toEqual({
      positions: [],
      bounds: null
    })
  })

  it('centers a single-node graph', () => {
    const store = createGraphStore({ nodes: [{ id: 'only' }] })
    const layout = createForceLayout({ center: { x: 20, y: -15 } })
    const result = layout.run(store.snapshot())

    expect(result.positions).toEqual([
      {
        id: 'only',
        key: 'only',
        position: { x: 20, y: -15 }
      }
    ])
    expect(result.bounds).toEqual({
      minX: 20,
      minY: -15,
      maxX: 20,
      maxY: -15,
      width: 0,
      height: 0
    })
  })

  it('returns finite positions for disconnected graphs', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
    })
    const layout = createForceLayout({ iterations: 80, seed: 10 })
    const result = layout.run(store.snapshot())

    expect(result.positions.map((position) => position.id)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
    expect(result.bounds).not.toBeNull()
    expectAllPositionsFinite(result)
  })

  it('uses edges to pull connected nodes toward the configured link distance', () => {
    const linkedStore = createGraphStore({
      nodes: [
        { id: 'a', position: { x: -120, y: 0 } },
        { id: 'b', position: { x: 120, y: 0 } },
        { id: 'c', position: { x: 0, y: 180 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    })
    const unlinkedStore = createGraphStore({
      nodes: [
        { id: 'a', position: { x: -120, y: 0 } },
        { id: 'b', position: { x: 120, y: 0 } },
        { id: 'c', position: { x: 0, y: 180 } }
      ]
    })
    const layout = createForceLayout({
      iterations: 120,
      linkDistance: 40,
      chargeStrength: -80,
      seed: 6
    })

    const linkedResult = layout.run(linkedStore.snapshot())
    const unlinkedResult = layout.run(unlinkedStore.snapshot())
    const linkedDistance = distance(
      positionById(linkedResult, 'a').position,
      positionById(linkedResult, 'b').position
    )
    const unlinkedDistance = distance(
      positionById(unlinkedResult, 'a').position,
      positionById(unlinkedResult, 'b').position
    )

    expect(linkedDistance).toBeLessThan(unlinkedDistance)
    expect(linkedDistance).toBeLessThan(90)
    expectAllPositionsFinite(linkedResult)
  })

  it('is deterministic for repeated runs with the same input and options', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
      edges: [
        { source: 1, target: 2 },
        { source: 2, target: 3 },
        { source: 3, target: 4 }
      ]
    })
    const snapshot = store.snapshot()
    const layout = createForceLayout({ iterations: 90, seed: 42 })

    expect(layout.run(snapshot)).toEqual(layout.run(snapshot))
  })

  it('does not mutate input snapshots or existing positions', () => {
    const store = createGraphStore({
      nodes: [
        { id: 'a', position: { x: 1, y: 2 } },
        { id: 'b', position: { x: -1, y: -2 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    })
    const snapshot = store.snapshot()
    const beforeSnapshot = structuredClone(snapshot)
    const layout = createForceLayout({ iterations: 20 })

    layout.run(snapshot)

    expect(snapshot).toEqual(beforeSnapshot)
  })

  it('returns frozen layout result objects', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }]
    })
    const layout = createForceLayout()
    const result = layout.run(store.snapshot())

    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.positions)).toBe(true)
    expect(Object.isFrozen(result.positions[0])).toBe(true)
    expect(Object.isFrozen(result.positions[0].position)).toBe(true)
    expect(Object.isFrozen(result.bounds)).toBe(true)
  })

  describe('with thousands of nodes', () => {
    const side = 75
    const at = (row: number, column: number) => row * side + column
    const mesh = createGraphStore({
      nodes: Array.from({ length: side * side }, (_, id) => ({ id })),
      edges: Array.from({ length: side * side }, (_, id) => id).flatMap(
        (id) => {
          const [row, column] = [Math.floor(id / side), id % side]
          return [
            ...(column + 1 < side
              ? [{ source: id, target: at(row, column + 1) }]
              : []),
            ...(row + 1 < side
              ? [{ source: id, target: at(row + 1, column) }]
              : [])
          ]
        }
      )
    }).snapshot()

    it('unfolds a mesh around the middle that was asked for', () => {
      const layout = createForceLayout({
        center: { x: 5_000, y: -300 },
        collisionRadius: 6
      })
      const result = layout.run(mesh)
      expectAllPositionsFinite(result)
      expect(layout.run(mesh)).toEqual(result)
      const place = (row: number, column: number) =>
        result.positions[at(row, column)]!.position
      const middle = place(37, 37)
      expect(distance(middle, { x: 5_000, y: -300 })).toBeLessThan(100)
      // Opposite corners stay far apart, so nothing is folded.
      const steps = distance(place(0, 0), place(0, 1))
      for (const [a, b] of [
        [place(0, 0), place(74, 74)],
        [place(0, 74), place(74, 0)]
      ] as const)
        expect(distance(a, b)).toBeGreaterThan(20 * steps)
      const { width, height } = result.bounds!
      expect(width * height).toBeGreaterThan(5625 * 12 * 12)
    })

    it('leaves room for nodes with a size', () => {
      const size = { width: 90, height: 30 }
      const padding = { top: 0, right: 20, bottom: 0, left: 0 }
      const geometry = {
        units: 'world' as const,
        provenance: {
          graphVersion: mesh.version,
          styleRevision: 1,
          metricsRevision: 1
        },
        nodes: mesh.nodes.map(({ id, key }) => ({ id, key, size, padding })),
        labels: []
      }
      const { positions } = createForceLayout().run(mesh, {
        geometry,
        fixedNodes: []
      })
      const byColumn = positions
        .map(({ position }) => position)
        .sort((a, b) => a.x - b.x)
      const overlaps = byColumn.filter((a, index) => {
        for (let at = index + 1; at < byColumn.length; at++) {
          const b = byColumn[at]!
          if (b.x - a.x > 109.99) return false
          if (Math.abs(b.y - a.y) < 29.99) return true
        }
        return false
      })
      expect(overlaps).toEqual([])
    })

    it('starts from the places that nodes already have', () => {
      const first = createForceLayout().run(mesh)
      const placed = createGraphStore({
        nodes: first.positions.map(({ id, position }) => ({ id, position })),
        edges: mesh.edges.map(({ source, target }) => ({ source, target }))
      }).snapshot()
      const again = createForceLayout({ iterations: 5 }).run(placed)
      const moves = again.positions
        .map(({ position }, id) =>
          distance(position, first.positions[id]!.position)
        )
        .sort((a, b) => a - b)
      expect(moves[2800]).toBeLessThan(first.bounds!.width / 10)
      expect(moves[2800]).toBeGreaterThan(0)
    })
  })

  it('rejects invalid force layout options', () => {
    expect(() =>
      createForceLayout({ iterations: Number.POSITIVE_INFINITY })
    ).toThrow(RangeError)
    expect(() => createForceLayout({ iterations: 1.5 })).toThrow(RangeError)
    expect(() => createForceLayout({ iterations: -1 })).toThrow(RangeError)
    expect(() =>
      createForceLayout({ center: { x: Number.NaN, y: 0 } })
    ).toThrow(RangeError)
    expect(() => createForceLayout({ linkDistance: -1 })).toThrow(RangeError)
    expect(() =>
      createForceLayout({ chargeStrength: Number.NEGATIVE_INFINITY })
    ).toThrow(RangeError)
    expect(() => createForceLayout({ centerStrength: 2 })).toThrow(RangeError)
    expect(() => createForceLayout({ collisionRadius: -1 })).toThrow(RangeError)
    expect(() => createForceLayout({ seed: Number.NaN })).toThrow(RangeError)
  })
})

describe('initial layout', () => {
  const graphOf = (
    count: number,
    links: readonly (readonly [number, number])[],
    node: (index: number) => object = () => ({})
  ) =>
    createGraphStore({
      nodes: Array.from({ length: count }, (_, id) => ({ id, ...node(id) })),
      edges: links.map(([source, target], id) => ({ id, source, target }))
    }).snapshot()
  const grid = (side: number) => {
    const links: [number, number][] = []
    for (let row = 0; row < side; row++)
      for (let column = 0; column < side; column++) {
        const id = row * side + column
        if (column > 0) links.push([id - 1, id])
        if (row > 0) links.push([id - side, id])
      }
    return links
  }
  const crossings = (
    { positions }: LayoutResult,
    links: readonly (readonly [number, number])[]
  ) => {
    const at = (id: number) => positions[id]!.position
    const side = (a: Point, b: Point, c: Point) =>
      Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
    let count = 0
    for (const [index, [a, b]] of links.entries())
      for (const [c, d] of links.slice(0, index)) {
        if (new Set([a, b, c, d]).size < 4) continue
        if (
          side(at(a), at(b), at(c)) !== side(at(a), at(b), at(d)) &&
          side(at(c), at(d), at(a)) !== side(at(c), at(d), at(b))
        )
          count++
      }
    return count
  }
  const closest = ({ positions }: LayoutResult) => {
    let nearest = Infinity
    for (const [index, { position }] of positions.entries())
      for (const other of positions.slice(0, index))
        nearest = Math.min(nearest, distance(position, other.position))
    return nearest
  }

  it.each([
    // Distances and equal forces alone left 1,480 and 460 crossings.
    // Without `placeTree` and `turnBranches` it is 144 in the tree.
    ['a large tree', 1000, 0, 10],
    ['a graph with links across', 300, 60, 420]
  ])('crosses few edges in %s', async (_, count, extra, limit) => {
    let state = 7
    const below = (end: number) => {
      state = (state * 48271) % 2147483647
      return Math.floor((state / 2147483647) * end)
    }
    const links: [number, number][] = []
    for (let node = 1; node < count; node++) links.push([below(node), node])
    for (let link = 0; link < extra; link++) {
      const from = below(count)
      const to = below(count)
      if (from !== to) links.push([from, to])
    }
    const result = await createInitialLayout().run(graphOf(count, links))
    expect(crossings(result, links)).toBeLessThan(limit)
    expect(closest(result)).toBeGreaterThan(50)
  })

  it('leaves few crossings in trees with thousands of nodes', async () => {
    // Two or three branches at every node. Merged neighbors alone left 800.
    const links = Array.from(
      { length: 2499 },
      (_, id) => [Math.floor(id / 2.5), id + 1] as const
    )
    const result = await createInitialLayout().run(graphOf(2500, links))
    expect(crossings(result, links)).toBeLessThan(450)
    expect(closest(result)).toBeGreaterThan(20)
  })

  it('unfolds small trees and meshes without crossings', async () => {
    const tree = [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4]
    ] as const
    const layout = createInitialLayout()
    expect(crossings(await layout.run(graphOf(5, tree)), tree)).toBe(0)
    const mesh = grid(10)
    const result = await layout.run(graphOf(100, mesh))
    expect(crossings(result, mesh)).toBe(0)
    expect(closest(result)).toBeGreaterThan(60)
    expect(await createInitialLayout().run(graphOf(100, mesh))).toEqual(result)
  })

  it('unfolds graphs too large to compare every pair of nodes', async () => {
    const mesh = grid(26)
    const result = await createInitialLayout().run(graphOf(676, mesh))
    expect(crossings(result, mesh)).toBe(0)
  })

  it('fits a new picture to the shape of its view', async () => {
    const path = Array.from({ length: 7 }, (_, id) => [id, id + 1] as const)
    const shapeIn = async (width: number, height: number) => {
      const layout = createInitialLayout({ viewSize: { width, height } })
      const { bounds } = await layout.run(graphOf(8, path))
      return bounds!.width / bounds!.height
    }
    expect(await shapeIn(1200, 700)).toBeGreaterThan(1)
    expect(await shapeIn(390, 700)).toBeLessThan(1)
  })

  it('stays close to previous positions, turned or mirrored', async () => {
    const mesh = grid(7)
    const first = await createInitialLayout().run(graphOf(49, mesh))
    for (const mirror of [1, -1]) {
      const previousPositions = new Map(
        first.positions.map(({ key, position: { x, y } }) => [
          key,
          { x: 900 - y * mirror, y: x - 300 }
        ])
      )
      const layout = createInitialLayout({ previousPositions })
      // One node more than before.
      const next = await layout.run(graphOf(50, [...mesh, [24, 49]]))
      expect(crossings(next, mesh)).toBe(0)
      const moved = next.positions
        .slice(0, 49)
        .map(({ key, position }) =>
          distance(position, previousPositions.get(key)!)
        )
        .sort((a, b) => a - b)
      expect(moved[24]).toBeLessThan(25)
      expect(await layout.run(graphOf(50, [...mesh, [24, 49]]))).toEqual(next)
    }
  })

  it('keeps large graphs recognizable after an update', async () => {
    const mesh = grid(46)
    const size = 46 * 46
    const first = await createInitialLayout().run(graphOf(size, mesh))
    let previousPositions = new Map(
      first.positions.map(({ key, position }) => [key, position])
    )
    const grown = graphOf(size + 1, [...mesh, [1000, size]])
    const width = first.bounds!.width
    for (let update = 0; update < 3; update++) {
      const next = await createInitialLayout({ previousPositions }).run(grown)
      const moved = next.positions
        .slice(0, size)
        .map(({ key, position }) =>
          distance(position, previousPositions.get(key)!)
        )
        .sort((a, b) => a - b)
      expect(moved[size / 2]).toBeLessThan(width / 20)
      expect(next.bounds!.width).toBeLessThan(width * 1.15)
      previousPositions = new Map(
        next.positions.map(({ key, position }) => [key, position])
      )
    }
  })

  it('moves to the few nodes that were there before', async () => {
    const mesh = grid(3)
    const plain = await createInitialLayout().run(graphOf(9, mesh))
    const moved = await createInitialLayout({
      previousPositions: new Map([['4', { x: 5000, y: 70 }]])
    }).run(graphOf(9, mesh))
    expect(moved.positions[4]!.position).toEqual({ x: 5000, y: 70 })
    expect(closest(moved)).toBeCloseTo(closest(plain))
  })

  it('keeps unconnected nodes and parts apart', async () => {
    const result = await createInitialLayout().run(
      graphOf(12, [
        [0, 0],
        [0, 1],
        [1, 2],
        [3, 4]
      ])
    )
    expectAllPositionsFinite(result)
    expect(closest(result)).toBeGreaterThan(50)
  })

  it('makes room for nodes with their own size', async () => {
    const mesh = grid(5)
    const size = { width: 160, height: 60 }
    const result = await createInitialLayout().run(
      graphOf(25, mesh, () => ({
        attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size }
      }))
    )
    for (const [index, { position }] of result.positions.entries())
      for (const { position: other } of result.positions.slice(0, index))
        expect(
          Math.abs(position.x - other.x) >= size.width ||
            Math.abs(position.y - other.y) >= size.height
        ).toBe(true)
  })

  it('starts from the positions that nodes already have', async () => {
    const links = [
      [0, 1],
      [1, 2]
    ] as const
    const row = (direction: number) =>
      createInitialLayout().run(
        graphOf(3, links, (id) => ({
          position: { x: id * 100 * direction, y: 0 }
        }))
      )
    const [right, left] = await Promise.all([row(1), row(-1)])
    expect(right.positions[2]!.position.x).toBeGreaterThan(
      right.positions[0]!.position.x
    )
    expect(left.positions[2]!.position.x).toBeLessThan(
      left.positions[0]!.position.x
    )
  })

  it('handles empty and single-node graphs', async () => {
    const layout = createInitialLayout()
    expect(await layout.run(graphOf(0, []))).toEqual({
      positions: [],
      bounds: null
    })
    expect((await layout.run(graphOf(1, []))).positions[0]!.position).toEqual({
      x: 0,
      y: 0
    })
  })

  describe('with thousands of nodes', () => {
    const tree = (count: number) =>
      Array.from(
        { length: count - 1 },
        (_, index) => [Math.floor(index / 3), index + 1] as const
      )
    const lengths = (
      { positions }: LayoutResult,
      links: readonly (readonly [number, number])[]
    ) =>
      links
        .map(([a, b]) =>
          distance(positions[a]!.position, positions[b]!.position)
        )
        .sort((a, b) => a - b)

    it('keeps linked nodes close and equal graphs equal', async () => {
      const links = tree(4000)
      const result = await createInitialLayout().run(graphOf(4000, links))
      expectAllPositionsFinite(result)
      expect(lengths(result, links)[2000]).toBeLessThan(200)
      expect(closest(result)).toBeGreaterThan(20)
      expect(await createInitialLayout().run(graphOf(4000, links))).toEqual(
        result
      )
    })

    it('makes room for nodes with their own size', async () => {
      const size = { width: 160, height: 60 }
      const result = await createInitialLayout().run(
        graphOf(2500, grid(50), () => ({
          attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size }
        }))
      )
      expect(closest(result)).toBeGreaterThan(60)
    })

    it('arranges a second part of medium size', async () => {
      const first = 45 * 45
      const mesh = [
        ...grid(45),
        ...grid(30).map(([a, b]) => [first + a, first + b] as const)
      ]
      const result = await createInitialLayout().run(graphOf(first + 900, mesh))
      expect(crossings(result, mesh.slice(-1000))).toBe(0)
    })

    it('arranges graphs without links and with one busy node', async () => {
      const star = Array.from({ length: 2999 }, (_, id) => [0, id + 1] as const)
      for (const links of [[], star]) {
        const result = await createInitialLayout().run(graphOf(3000, links))
        expectAllPositionsFinite(result)
        expect(closest(result)).toBeGreaterThan(20)
      }
    })

    it('starts from existing positions and puts new nodes near them', async () => {
      const links = tree(3000)
      const first = await createInitialLayout().run(graphOf(3000, links))
      const again = await createInitialLayout().run(
        graphOf(3000, links, (id) =>
          id % 5 === 0 ? {} : { position: first.positions[id]!.position }
        )
      )
      const moved = again.positions
        .map(({ position }, id) =>
          distance(position, first.positions[id]!.position)
        )
        .sort((a, b) => a - b)
      expect(moved[1500]).toBeLessThan(first.bounds!.width / 10)
      expect(lengths(again, links)[1500]).toBeLessThan(200)
    })

    it('spreads out nodes that all have the same position', async () => {
      const links = tree(3000)
      const result = await createInitialLayout().run(
        graphOf(3000, links, () => ({ position: { x: 7, y: 7 } }))
      )
      expect(closest(result)).toBeGreaterThan(20)
      expect(lengths(result, links)[1500]).toBeLessThan(200)
    })
  })

  it('lets other work run in between and stops when it is cancelled', async () => {
    const controller = new AbortController()
    const run = createInitialLayout().run(graphOf(2500, grid(50)), {
      signal: controller.signal
    })
    setTimeout(() => controller.abort())
    await expect(run).rejects.toThrow('cancelled')
  })
})
