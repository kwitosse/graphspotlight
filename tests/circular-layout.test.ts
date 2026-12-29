import { describe, expect, it } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import {
  DEFAULT_CIRCULAR_LAYOUT_RADIUS,
  createCircularLayout,
  type LayoutResult
} from '@graphspotlight/layouts'

function expectPointCloseTo(
  actual: { readonly x: number; readonly y: number },
  expected: { readonly x: number; readonly y: number }
): void {
  expect(actual.x).toBeCloseTo(expected.x, 10)
  expect(actual.y).toBeCloseTo(expected.y, 10)
}

function expectAllPositionsFinite(result: LayoutResult): void {
  for (const nodePosition of result.positions) {
    expect(Number.isFinite(nodePosition.position.x)).toBe(true)
    expect(Number.isFinite(nodePosition.position.y)).toBe(true)
  }
}

describe('circular layout', () => {
  it('returns no positions and null bounds for an empty graph', () => {
    const store = createGraphStore({ nodes: [] })
    const layout = createCircularLayout()

    expect(layout.run(store.snapshot())).toEqual({
      positions: [],
      bounds: null
    })
  })

  it('centers a single-node graph', () => {
    const store = createGraphStore({ nodes: [{ id: 'only' }] })
    const layout = createCircularLayout({ center: { x: 12, y: -4 } })
    const result = layout.run(store.snapshot())

    expect(result.positions).toEqual([
      {
        id: 'only',
        key: 'only',
        position: { x: 12, y: -4 }
      }
    ])
    expect(result.bounds).toEqual({
      minX: 12,
      minY: -4,
      maxX: 12,
      maxY: -4,
      width: 0,
      height: 0
    })
  })

  it('positions multi-node graphs deterministically in snapshot order', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
    })
    const layout = createCircularLayout({ radius: 10 })
    const result = layout.run(store.snapshot())

    expect(result.positions.map((position) => position.id)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
    expectPointCloseTo(result.positions[0].position, { x: 10, y: 0 })
    expectPointCloseTo(result.positions[1].position, { x: 0, y: 10 })
    expectPointCloseTo(result.positions[2].position, { x: -10, y: 0 })
    expectPointCloseTo(result.positions[3].position, { x: 0, y: -10 })
    expect(result.bounds).toEqual({
      minX: -10,
      minY: -10,
      maxX: 10,
      maxY: 10,
      width: 20,
      height: 20
    })
    expectAllPositionsFinite(result)
  })

  it('supports custom radius, center, start angle, and clockwise direction', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
    })
    const layout = createCircularLayout({
      radius: 5,
      center: { x: 20, y: 30 },
      startAngle: Math.PI / 2,
      direction: 'clockwise'
    })
    const result = layout.run(store.snapshot())

    expectPointCloseTo(result.positions[0].position, { x: 20, y: 35 })
    expectPointCloseTo(result.positions[1].position, { x: 25, y: 30 })
    expectPointCloseTo(result.positions[2].position, { x: 20, y: 25 })
    expectPointCloseTo(result.positions[3].position, { x: 15, y: 30 })
    expect(result.bounds).toEqual({
      minX: 15,
      minY: 25,
      maxX: 25,
      maxY: 35,
      width: 10,
      height: 10
    })
  })

  it('can preserve existing node positions without mutating the input snapshot', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a', position: { x: 1, y: 2 } }, { id: 'b' }]
    })
    const snapshot = store.snapshot()
    const beforeSnapshot = structuredClone(snapshot)
    const layout = createCircularLayout({
      radius: DEFAULT_CIRCULAR_LAYOUT_RADIUS,
      preserveExistingPositions: true
    })
    const result = layout.run(snapshot)

    expect(result.positions[0]).toEqual({
      id: 'a',
      key: 'a',
      position: { x: 1, y: 2 },
      outward: Math.atan2(2, 1)
    })
    expectPointCloseTo(result.positions[1].position, {
      x: -DEFAULT_CIRCULAR_LAYOUT_RADIUS,
      y: 0
    })
    expect(snapshot).toEqual(beforeSnapshot)
  })

  it('returns frozen layout result objects', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const layout = createCircularLayout()
    const result = layout.run(store.snapshot())

    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.positions)).toBe(true)
    expect(Object.isFrozen(result.positions[0])).toBe(true)
    expect(Object.isFrozen(result.positions[0].position)).toBe(true)
    expect(Object.isFrozen(result.bounds)).toBe(true)
  })

  it('rejects non-finite circular layout options', () => {
    expect(() =>
      createCircularLayout({ radius: Number.POSITIVE_INFINITY })
    ).toThrow(RangeError)
    expect(() => createCircularLayout({ radius: -1 })).toThrow(RangeError)
    expect(() =>
      createCircularLayout({ center: { x: 0, y: Number.NaN } })
    ).toThrow(RangeError)
    expect(() =>
      createCircularLayout({ startAngle: Number.NEGATIVE_INFINITY })
    ).toThrow(RangeError)
  })
})

describe('circular layout with a circle per part', () => {
  const size = { width: 60, height: 30 }
  function arrange(
    pairs: readonly (readonly [number, number])[],
    options: Parameters<typeof createCircularLayout>[0] = {},
    sizeOf: (node: number) => typeof size = () => size
  ) {
    const count = Math.max(-1, ...pairs.flat()) + 1
    const snapshot = createGraphStore({
      nodes: Array.from({ length: count }, (_, id) => ({ id })),
      edges: pairs.map(([source, target], id) => ({ id, source, target }))
    }).snapshot()
    const result = createCircularLayout({ circles: 'parts', ...options }).run(
      snapshot,
      {
        geometry: {
          units: 'world',
          provenance: {
            graphVersion: snapshot.version,
            styleRevision: 0,
            metricsRevision: 0
          },
          nodes: snapshot.nodes.map(({ id, key }) => ({
            id,
            key,
            size: sizeOf(Number(id)),
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
          })),
          labels: []
        }
      }
    )
    return { result, at: result.positions.map(({ position }) => position) }
  }
  type Pair = [number, number]
  const ring = (first: number, count: number): Pair[] =>
    Array.from({ length: count }, (_, index) => [
      first + index,
      first + ((index + 1) % count)
    ])
  /** The center of the circle through three points. */
  function centerOf(a: Place, b: Place, c: Place): Place {
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
    const [p, q, r] = [a, b, c].map(({ x, y }) => x * x + y * y)
    return {
      x: (p * (b.y - c.y) + q * (c.y - a.y) + r * (a.y - b.y)) / d,
      y: (p * (c.x - b.x) + q * (a.x - c.x) + r * (b.x - a.x)) / d
    }
  }
  type Place = { readonly x: number; readonly y: number }
  const between = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y)
  function countCrossings(pairs: readonly Pair[], at: readonly Place[]) {
    const side = (a: Place, b: Place, c: Place) =>
      (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    let count = 0
    pairs.forEach(([a, b], index) => {
      for (const [c, d] of pairs.slice(0, index))
        if (
          new Set([a, b, c, d]).size === 4 &&
          side(at[a], at[b], at[c]) * side(at[a], at[b], at[d]) < 0 &&
          side(at[c], at[d], at[a]) * side(at[c], at[d], at[b]) < 0
        )
          count++
    })
    return count
  }

  // Rings of 12 and 7 nodes with a link between them, and a tree on each.
  const twoRings: Pair[] = [
    ...ring(0, 12),
    ...ring(12, 7),
    [3, 14],
    [8, 19],
    [19, 20],
    [19, 21],
    [16, 22]
  ]

  it('puts each ring on a circle and trees on the outside', () => {
    const { at } = arrange(twoRings)
    expect(countCrossings(twoRings, at)).toBe(0)
    const circles = [
      [0, 12],
      [12, 7]
    ].map(([first, count]) => {
      const nodes = at.slice(first, first + count)
      const center = centerOf(nodes[0], nodes[2], nodes[4])
      const radius = between(center, nodes[0])
      for (const node of nodes)
        expect(between(center, node)).toBeCloseTo(radius, 3)
      return { center, radius }
    })
    expect(between(circles[0].center, circles[1].center)).toBeGreaterThan(
      circles[0].radius + circles[1].radius
    )
    for (const [node, circle] of [
      [19, 0],
      [20, 0],
      [21, 0],
      [22, 1]
    ])
      expect(between(at[node], circles[circle].center)).toBeGreaterThan(
        circles[circle].radius
      )
  })

  it('keeps nodes of all sizes apart, also in rings that share a node', () => {
    const pairs: Pair[] = [
      ...twoRings,
      [5, 23],
      [23, 24],
      [24, 25],
      [25, 5],
      ...ring(26, 5),
      // Two rows without a link to the rest.
      [31, 32],
      [32, 33]
    ]
    const sizeOf = (node: number) => ({
      width: 30 + (node % 5) * 40,
      height: 20 + (node % 4) * 15
    })
    const { at } = arrange(pairs, {}, sizeOf)
    at.forEach((a, node) =>
      at.slice(0, node).forEach((b, other) => {
        const [one, two] = [sizeOf(node), sizeOf(other)]
        expect(
          Math.abs(a.x - b.x) >= (one.width + two.width) / 2 ||
            Math.abs(a.y - b.y) >= (one.height + two.height) / 2
        ).toBe(true)
      })
    )
    expect(countCrossings(pairs, at)).toBe(0)
  })

  it('orders a ring so that only chords can cross', () => {
    // The same ring, with its nodes in another order in the data.
    const pairs = ring(0, 15).map(([a, b]): Pair => [
      (a * 7) % 15,
      (b * 7) % 15
    ])
    expect(countCrossings(pairs, arrange(pairs).at)).toBe(0)
    const tree = Array.from({ length: 80 }, (_, index): Pair => [
      Math.floor((index * 7919) / 80) % (index + 1),
      index + 1
    ])
    expect(countCrossings(tree, arrange(tree).at)).toBe(0)
  })

  it('takes center, start angle and direction', () => {
    const { bounds } = arrange(twoRings, { center: { x: 50, y: -30 } }).result
    expect((bounds!.minX + bounds!.maxX) / 2).toBeCloseTo(50)
    expect((bounds!.minY + bounds!.maxY) / 2).toBeCloseTo(-30)
    const one = arrange(twoRings, { startAngle: 0 }).at
    const mirrored = arrange(twoRings, {
      startAngle: 0,
      direction: 'clockwise'
    }).at
    one.forEach((place, node) =>
      expectPointCloseTo(mirrored[node], { x: place.x, y: -place.y })
    )
    const key = (options: object) =>
      createCircularLayout({ circles: 'parts', ...options }).configurationKey
    expect(key({})).not.toBe(key({ startAngle: 0 }))
    expect(key({})).not.toBe(createCircularLayout().configurationKey)
  })

  it('works without sizes, edges or nodes', () => {
    const layout = createCircularLayout({ circles: 'parts' })
    expect(layout.run(createGraphStore({ nodes: [] }).snapshot())).toEqual({
      positions: [],
      bounds: null
    })
    const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    const result = layout.run(createGraphStore({ nodes }).snapshot())
    expectAllPositionsFinite(result)
    expect(
      new Set(result.positions.map(({ position: { x, y } }) => `${x} ${y}`))
        .size
    ).toBe(3)
  })

  it('leaves room for the names under the nodes', () => {
    const snapshot = createGraphStore({
      nodes: Array.from({ length: 6 }, (_, id) => ({ id })),
      edges: ring(0, 6).map(([source, target], id) => ({ id, source, target }))
    }).snapshot()
    const layout = createCircularLayout({ circles: 'parts' })
    expect(layout.capabilities.labelRoom).toBe(true)
    expect(createCircularLayout().capabilities.labelRoom).toBeUndefined()
    const closest = (width: number) => {
      const { positions } = layout.run(snapshot, {
        labelSizes: snapshot.nodes.map(({ key }) => ({
          key: `${key}-name`,
          ownerKey: key,
          ownerType: 'node' as const,
          size: { width, height: 18 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }))
      })
      return between(positions[0].position, positions[1].position)
    }
    expect(closest(20)).toBeGreaterThan(40 + 18)
    expect(closest(120)).toBeGreaterThan(120)
    expect(closest(1000)).toBeLessThan(200)
  })

  it('says which options do not go together', () => {
    expect(() =>
      createCircularLayout({ circles: 'parts', radius: 80 })
    ).toThrow('Leave out radius')
    expect(() =>
      createCircularLayout({
        circles: 'parts',
        preserveExistingPositions: true
      })
    ).toThrow('preserveExistingPositions')
    expect(() => createCircularLayout({ circles: 'many' as 'parts' })).toThrow(
      "'one' or 'parts'"
    )
  })
})
