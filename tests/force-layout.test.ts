import { describe, expect, it } from 'vitest'

import { createGraphStore, type Point } from '@graphspotlight/core'
import {
  createForceLayout,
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
