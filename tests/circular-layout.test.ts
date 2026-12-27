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
