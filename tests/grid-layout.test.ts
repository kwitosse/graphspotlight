import { describe, expect, it } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import {
  applyNoOverlap,
  createGridLayout,
  type LayoutResult
} from '@graphspotlight/layouts'

function expectAllPositionsFinite(result: LayoutResult): void {
  for (const nodePosition of result.positions) {
    expect(Number.isFinite(nodePosition.position.x)).toBe(true)
    expect(Number.isFinite(nodePosition.position.y)).toBe(true)
  }
}

function distance(
  first: { readonly x: number; readonly y: number },
  second: { readonly x: number; readonly y: number }
): number {
  return Math.hypot(second.x - first.x, second.y - first.y)
}

describe('grid layout', () => {
  it('returns no positions and null bounds for an empty graph', () => {
    const store = createGraphStore({ nodes: [] })
    const layout = createGridLayout()

    expect(layout.run(store.snapshot())).toEqual({
      positions: [],
      bounds: null
    })
  })

  it('centers a single-node graph', () => {
    const store = createGraphStore({ nodes: [{ id: 'only' }] })
    const layout = createGridLayout({ center: { x: 10, y: -20 } })
    const result = layout.run(store.snapshot())

    expect(result.positions).toEqual([
      {
        id: 'only',
        key: 'only',
        position: { x: 10, y: -20 }
      }
    ])
    expect(result.bounds).toEqual({
      minX: 10,
      minY: -20,
      maxX: 10,
      maxY: -20,
      width: 0,
      height: 0
    })
  })

  it('positions multi-node graphs deterministically in snapshot order', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }]
    })
    const layout = createGridLayout({ cellWidth: 100, cellHeight: 80 })
    const result = layout.run(store.snapshot())

    expect(result.positions).toEqual([
      { id: 'a', key: 'a', position: { x: -100, y: -40 } },
      { id: 'b', key: 'b', position: { x: 0, y: -40 } },
      { id: 'c', key: 'c', position: { x: 100, y: -40 } },
      { id: 'd', key: 'd', position: { x: -100, y: 40 } },
      { id: 'e', key: 'e', position: { x: 0, y: 40 } }
    ])
    expect(result.bounds).toEqual({
      minX: -100,
      minY: -40,
      maxX: 100,
      maxY: 40,
      width: 200,
      height: 80
    })
    expectAllPositionsFinite(result)
  })

  it('supports custom columns, cell size, and center', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
    })
    const layout = createGridLayout({
      columns: 2,
      cellWidth: 50,
      cellHeight: 30,
      center: { x: 10, y: 20 }
    })
    const result = layout.run(store.snapshot())

    expect(result.positions).toEqual([
      { id: 1, key: '1', position: { x: -15, y: 5 } },
      { id: 2, key: '2', position: { x: 35, y: 5 } },
      { id: 3, key: '3', position: { x: -15, y: 35 } },
      { id: 4, key: '4', position: { x: 35, y: 35 } }
    ])
  })

  it('returns frozen layout result objects', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const layout = createGridLayout()
    const result = layout.run(store.snapshot())

    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.positions)).toBe(true)
    expect(Object.isFrozen(result.positions[0])).toBe(true)
    expect(Object.isFrozen(result.positions[0].position)).toBe(true)
    expect(Object.isFrozen(result.bounds)).toBe(true)
  })

  it('rejects invalid grid layout options', () => {
    expect(() => createGridLayout({ columns: 0 })).toThrow(RangeError)
    expect(() => createGridLayout({ columns: 1.5 })).toThrow(RangeError)
    expect(() =>
      createGridLayout({ cellWidth: Number.POSITIVE_INFINITY })
    ).toThrow(RangeError)
    expect(() => createGridLayout({ cellHeight: 0 })).toThrow(RangeError)
    expect(() => createGridLayout({ center: { x: 0, y: Number.NaN } })).toThrow(
      RangeError
    )
  })
})

describe('no-overlap pass', () => {
  it('separates overlapping layout positions without changing item identity', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    })
    const crowded = createGridLayout({
      columns: 3,
      cellWidth: 1,
      cellHeight: 1
    }).run(store.snapshot())
    const result = applyNoOverlap(crowded, {
      minimumDistance: 20,
      iterations: 12
    })

    expect(result.positions.map((position) => position.id)).toEqual([
      'a',
      'b',
      'c'
    ])
    expect(
      distance(result.positions[0].position, result.positions[1].position)
    ).toBeGreaterThanOrEqual(20)
    expect(
      distance(result.positions[1].position, result.positions[2].position)
    ).toBeGreaterThanOrEqual(20)
    expectAllPositionsFinite(result)
  })

  it('does not mutate the input layout result', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    })
    const crowded = createGridLayout({
      columns: 2,
      cellWidth: 1,
      cellHeight: 1
    }).run(store.snapshot())
    const before = structuredClone(crowded)

    applyNoOverlap(crowded, { minimumDistance: 20 })

    expect(crowded).toEqual(before)
  })

  it('returns frozen layout result objects', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const crowded = createGridLayout({ cellWidth: 1 }).run(store.snapshot())
    const result = applyNoOverlap(crowded)

    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.positions)).toBe(true)
    expect(Object.isFrozen(result.positions[0])).toBe(true)
    expect(Object.isFrozen(result.positions[0].position)).toBe(true)
    expect(Object.isFrozen(result.bounds)).toBe(true)
  })

  it('rejects invalid no-overlap options', () => {
    const result = createGridLayout().run(
      createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    )

    expect(() => applyNoOverlap(result, { minimumDistance: -1 })).toThrow(
      RangeError
    )
    expect(() =>
      applyNoOverlap(result, { minimumDistance: Number.NaN })
    ).toThrow(RangeError)
    expect(() => applyNoOverlap(result, { iterations: 1.5 })).toThrow(
      RangeError
    )
    expect(() => applyNoOverlap(result, { iterations: -1 })).toThrow(RangeError)
  })
})
