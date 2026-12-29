import { describe, expect, it } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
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

  it.each<HierarchicalLayoutDirection>(['TB', 'BT', 'LR', 'RL'])(
    'positions 1–5 parallel edges and an isolated node in %s',
    (direction) => {
      const layout = createHierarchicalLayout({ direction })

      for (let count = 1; count <= 5; count++) {
        const edges = Array.from({ length: count }, (_, index) => ({
          id: `bc-${index}`,
          source: 'b',
          target: 'c',
          directed: true,
          data: { channel: index }
        }))

        for (const nodeOrder of [
          ['a', 'b', 'c'],
          ['b', 'c', 'a'],
          ['c', 'a', 'b']
        ]) {
          for (const edgeOrder of [edges, [...edges].reverse()]) {
            const store = createGraphStore({
              nodes: nodeOrder.map((id) => ({ id })),
              edges: edgeOrder
            })
            const snapshot = store.snapshot()
            const geometry: LayoutGeometrySnapshot = {
              units: 'world',
              provenance: {
                graphVersion: snapshot.version,
                styleRevision: 0,
                metricsRevision: 0
              },
              nodes: snapshot.nodes.map(({ id, key }) => ({
                id,
                key,
                size: { width: 34, height: 21 },
                padding: { top: 2, right: 3, bottom: 4, left: 5 }
              })),
              labels: []
            }

            for (const context of [
              undefined,
              { geometry },
              {
                geometry: {
                  ...geometry,
                  nodes: geometry.nodes.filter(({ id }) => id !== 'b')
                }
              }
            ]) {
              const result = layout.run(snapshot, context)

              expect(result).toEqual(layout.run(snapshot, context))
              expect(result.positions.map(({ id }) => id)).toEqual(nodeOrder)
              for (const { position } of result.positions) {
                expect(Number.isFinite(position.x)).toBe(true)
                expect(Number.isFinite(position.y)).toBe(true)
              }
              expect(result.bounds).not.toBeNull()
              expect(Object.values(result.bounds!).every(Number.isFinite)).toBe(
                true
              )
              expect(result.provenance).toEqual(context?.geometry.provenance)
              expectDirection(
                direction,
                positionById(result, 'b'),
                positionById(result, 'c')
              )
            }

            expect(store.snapshot()).toEqual(snapshot)
            expect(
              store.getEdges().map(({ id, data }) => ({ id, data }))
            ).toEqual(edgeOrder.map(({ id, data }) => ({ id, data })))
          }
        }
      }
    }
  )

  it.each(['c', 'd'] as const)(
    'uses parallel edge multiplicity to favor the connection to %s',
    (target) => {
      const snapshot = createGraphStore({
        nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
        edges: [
          { source: 'a', target: 'c' },
          { source: 'a', target: 'd' },
          { source: 'b', target: 'c' },
          { source: 'b', target: 'd' },
          ...Array.from({ length: 4 }, () => ({ source: 'a', target }))
        ]
      }).snapshot()
      const result = createHierarchicalLayout().run(snapshot)
      const otherTarget = target === 'c' ? 'd' : 'c'

      // Match the left-to-right order of the sources and their preferred targets.
      expect(positionById(result, 'a').x > positionById(result, 'b').x).toBe(
        positionById(result, target).x > positionById(result, otherTarget).x
      )
    }
  )

  it('rejects a failed Dagre run without committing positions or edges', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'a', position: { x: 5, y: 10 } },
          { id: 'b', position: { x: 15, y: 20 } },
          { id: 'c', position: { x: 25, y: 30 } },
          { id: 'd', position: { x: 35, y: 40 } }
        ],
        edges: [
          { id: 'bc-1', source: 'b', target: 'c' },
          { id: 'bc-2', source: 'b', target: 'c' },
          { id: 'bc-3', source: 'b', target: 'c' },
          { id: 'cd', source: 'c', target: 'd' }
        ]
      }
    })

    try {
      const before = engine.snapshot()
      await expect(
        engine.startLayout(
          createHierarchicalLayout({ rankSpacing: Number.MAX_VALUE })
        ).finished
      ).rejects.toThrow()
      expect(engine.snapshot()).toEqual(before)

      await engine.startLayout(createHierarchicalLayout()).finished
      const after = engine.snapshot()
      expect(after.nodes.map(({ position }) => position)).not.toEqual(
        before.nodes.map(({ position }) => position)
      )
      expect(after.edges).toEqual(before.edges)
    } finally {
      engine.destroy()
    }
  })

  it('arranges nodes and edges named like object members', () => {
    const names = ['__proto__', 'constructor', 'toString', 'length', '_root']
    const graphOf = (ids: readonly string[]) =>
      createGraphStore({
        nodes: ids.map((id) => ({ id })),
        edges: ids.flatMap((id, index) => [
          { id, source: ids[0], target: id },
          { id: `next-${id}`, source: id, target: ids[(index + 1) % 5] }
        ])
      }).snapshot()
    const place = (ids: readonly string[]) =>
      createHierarchicalLayout()
        .run(graphOf(ids))
        .positions.map((item) => item.position)

    expect(place(names)).toEqual(place(['a', 'b', 'c', 'd', 'e']))
    expect(Object.keys(Object.prototype)).toEqual([])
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

  it('keeps linked nodes of a large graph close together', () => {
    let state = 7
    const random = (limit: number) => {
      state = (state * 48271) % 2147483647
      return state % limit
    }
    const count = 4000
    const edges = Array.from({ length: count + 2000 }, (_, index) => {
      const target = index < count ? Math.max(1, index) : 1 + random(count - 1)
      const source = Math.max(0, target - 1 - random(40))
      return { source: `n${source}`, target: `n${target}`, directed: true }
    })
    const snapshot = createGraphStore({
      nodes: Array.from({ length: count }, (_, index) => ({ id: `n${index}` })),
      edges
    }).snapshot()
    const { positions } = createHierarchicalLayout({ nodeSpacing: 40 }).run(
      snapshot
    )
    const x = new Map(positions.map(({ key, position }) => [key, position.x]))
    const length = snapshot.edges.reduce(
      (sum, { sourceKey, targetKey }) =>
        sum + Math.abs(x.get(sourceKey)! - x.get(targetKey)!),
      0
    )
    expect(length / snapshot.edges.length).toBeLessThan(150)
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
