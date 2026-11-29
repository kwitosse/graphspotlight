import { describe, expect, it } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import {
  createHierarchicalLayout,
  type HierarchicalLayoutDirection,
  type LayoutGeometrySnapshot,
  type LayoutResult
} from '@graphspotlight/layouts'

function positionById(result: LayoutResult, id: string | number) {
  const item = result.positions.find((position) => position.id === id)
  expect(item).toBeDefined()
  return item!.position
}

function expectDirection(
  direction: HierarchicalLayoutDirection,
  source: { readonly x: number; readonly y: number },
  target: { readonly x: number; readonly y: number }
): void {
  if (direction === 'TB') expect(source.y).toBeLessThan(target.y)
  if (direction === 'BT') expect(source.y).toBeGreaterThan(target.y)
  if (direction === 'LR') expect(source.x).toBeLessThan(target.x)
  if (direction === 'RL') expect(source.x).toBeGreaterThan(target.x)
}

describe('hierarchical layout', () => {
  it('returns an empty frozen result for an empty graph', () => {
    const result = createHierarchicalLayout().run(
      createGraphStore({ nodes: [] }).snapshot()
    )

    expect(result).toEqual({ positions: [], bounds: null })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.positions)).toBe(true)
  })

  it.each<HierarchicalLayoutDirection>(['TB', 'BT', 'LR', 'RL'])(
    'places a directed chain in %s rank order',
    (direction) => {
      const snapshot = createGraphStore({
        nodes: [{ id: 'source' }, { id: 'middle' }, { id: 'target' }],
        edges: [
          { id: 'one', source: 'source', target: 'middle', directed: true },
          { id: 'two', source: 'middle', target: 'target', directed: true }
        ]
      }).snapshot()
      const result = createHierarchicalLayout({ direction }).run(snapshot)

      expectDirection(
        direction,
        positionById(result, 'source'),
        positionById(result, 'middle')
      )
      expectDirection(
        direction,
        positionById(result, 'middle'),
        positionById(result, 'target')
      )
    }
  )

  it('covers cyclic, disconnected, self-loop, and multi-edge graphs deterministically', () => {
    const snapshot = createGraphStore({
      nodes: [
        { id: 'a' },
        { id: 'b' },
        { id: 'isolated' },
        { id: 4 },
        { id: '5' }
      ],
      edges: [
        { id: 'ab-1', source: 'a', target: 'b', directed: true },
        { id: 'ab-2', source: 'a', target: 'b', directed: true },
        { id: 'ba', source: 'b', target: 'a', directed: true },
        { id: 'loop', source: 'b', target: 'b', directed: true },
        { id: 'numeric', source: 4, target: '5', directed: true }
      ]
    }).snapshot()
    const before = snapshot.nodes.map((node) => node.position)
    const layout = createHierarchicalLayout({ center: { x: 25, y: -30 } })
    const first = layout.run(snapshot)
    const second = layout.run(snapshot)

    expect(first).toEqual(second)
    expect(first.positions.map((position) => position.id)).toEqual([
      'a',
      'b',
      'isolated',
      4,
      '5'
    ])
    expect(first.positions).toHaveLength(snapshot.nodes.length)
    expect(snapshot.nodes.map((node) => node.position)).toEqual(before)
    for (const item of first.positions) {
      expect(Number.isFinite(item.position.x)).toBe(true)
      expect(Number.isFinite(item.position.y)).toBe(true)
      expect(Object.isFrozen(item)).toBe(true)
      expect(Object.isFrozen(item.position)).toBe(true)
    }
    expect(Object.isFrozen(first)).toBe(true)
    expect(Object.isFrozen(first.positions)).toBe(true)
    expect(Object.isFrozen(first.bounds)).toBe(true)
    expect((first.bounds!.minX + first.bounds!.maxX) / 2).toBeCloseTo(25)
    expect((first.bounds!.minY + first.bounds!.maxY) / 2).toBeCloseTo(-30)
  })

  it('does not mutate prior results across runs', () => {
    const layout = createHierarchicalLayout()
    const first = layout.run(
      createGraphStore({
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }]
      }).snapshot()
    )
    const before = JSON.stringify(first)

    layout.run(
      createGraphStore({
        nodes: [{ id: 'x' }, { id: 'y' }, { id: 'z' }],
        edges: [{ source: 'x', target: 'z' }]
      }).snapshot()
    )

    expect(JSON.stringify(first)).toBe(before)
  })

  it('uses measured boxes, asymmetric padding, and complete geometry bounds', () => {
    const snapshot = createGraphStore({ nodes: [{ id: 'box' }] }).snapshot()
    const geometry: LayoutGeometrySnapshot = {
      units: 'world',
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 'theme-1',
        metricsRevision: 0
      },
      nodes: [
        {
          id: 'box',
          key: snapshot.nodes[0].key,
          size: { width: 20, height: 10 },
          padding: { top: 5, right: 10, bottom: 25, left: 30 }
        }
      ],
      labels: []
    }

    const result = createHierarchicalLayout().run(snapshot, { geometry })

    expect(positionById(result, 'box')).toEqual({ x: 10, y: -10 })
    expect(result.bounds).toEqual({
      minX: -30,
      minY: -20,
      maxX: 30,
      maxY: 20,
      width: 60,
      height: 40
    })
    expect(result.provenance).toEqual(geometry.provenance)
    expect(Object.isFrozen(result.provenance)).toBe(true)
  })

  it('treats missing optional geometry entries as zero-size points', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'measured' }, { id: 'missing' }]
    }).snapshot()
    const base = {
      units: 'world' as const,
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      labels: []
    }
    const measured = {
      id: 'measured',
      key: snapshot.nodes[0].key,
      size: { width: 40, height: 30 },
      padding: { top: 2, right: 3, bottom: 4, left: 5 }
    }
    const partial = createHierarchicalLayout().run(snapshot, {
      geometry: { ...base, nodes: [measured] }
    })
    const explicitZero = createHierarchicalLayout().run(snapshot, {
      geometry: {
        ...base,
        nodes: [
          measured,
          {
            id: 'missing',
            key: snapshot.nodes[1].key,
            size: { width: 0, height: 0 },
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
          }
        ]
      }
    })

    expect(partial).toEqual(explicitZero)
  })

  it('applies rank spacing and freezes normalized options', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b', directed: true }]
    }).snapshot()
    const compact = createHierarchicalLayout({ rankSpacing: 20 })
    const spacious = createHierarchicalLayout({ rankSpacing: 120 })
    const compactResult = compact.run(snapshot)
    const spaciousResult = spacious.run(snapshot)
    const rankDistance = (result: LayoutResult) =>
      Math.abs(positionById(result, 'b').y - positionById(result, 'a').y)

    expect(rankDistance(spaciousResult)).toBeGreaterThan(
      rankDistance(compactResult)
    )
    expect(compact.options.rankSpacing).toBe(20)
    expect(Object.isFrozen(compact.options)).toBe(true)
    expect(Object.isFrozen(compact.options.center)).toBe(true)
  })

  it('rejects invalid options', () => {
    expect(() =>
      createHierarchicalLayout({
        direction: 'sideways' as HierarchicalLayoutDirection
      })
    ).toThrow(TypeError)
    expect(() => createHierarchicalLayout({ rankSpacing: 0 })).toThrow(
      RangeError
    )
    expect(() => createHierarchicalLayout({ nodeSpacing: Number.NaN })).toThrow(
      RangeError
    )
    expect(() => createHierarchicalLayout({ edgeSpacing: -1 })).toThrow(
      RangeError
    )
    expect(() =>
      createHierarchicalLayout({ center: { x: Infinity, y: 0 } })
    ).toThrow(RangeError)
  })
})
