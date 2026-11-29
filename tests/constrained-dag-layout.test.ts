import { describe, expect, it } from 'vitest'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import {
  createConstrainedDagLayout,
  DagConstraintError,
  type ConstrainedDagLayoutOptions,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'

function input(
  ids: GraphId[] = ['a', 'b', 'c'],
  links: [GraphId, GraphId][] = [
    ['a', 'b'],
    ['b', 'c']
  ]
) {
  return createGraphStore({
    nodes: ids.map((id) => ({ id })),
    edges: links.map(([source, target], i) => ({
      id: `e${i}`,
      source,
      target,
      directed: true
    }))
  }).snapshot()
}
function measured(snapshot: ReturnType<typeof input>): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 2
    },
    labels: [],
    nodes: snapshot.nodes.map((n, i) => ({
      id: n.id,
      key: n.key,
      size: { width: 40 + i * 10, height: 20 + i * 5 },
      padding: { left: 3 + i, right: 17, top: 5, bottom: 13 + i }
    }))
  }
}
function failure(
  options: ConstrainedDagLayoutOptions,
  snapshot = input()
): DagConstraintError {
  try {
    createConstrainedDagLayout(options).run(snapshot)
  } catch (error) {
    expect(error).toBeInstanceOf(DagConstraintError)
    return error as DagConstraintError
  }
  throw new Error('Expected a constraint failure')
}
describe('constrained DAG layout', () => {
  it('handles sparse ranks at the ceiling without allocating intervening rows', () => {
    const layout = createConstrainedDagLayout({
      maxLayers: 10000,
      constraints: { layers: [{ nodeId: 'b', layer: 9999 }] }
    })
    layout.run(input(['a', 'b'], [['a', 'b']]))
    expect(layout.getDiagnostics()?.ranks.map((r) => r.layer)).toEqual([
      0, 9999
    ])
    expect(() =>
      createConstrainedDagLayout({
        maxLayers: 10000,
        constraints: { layers: [{ nodeId: 'b', layer: 10000 }] }
      })
    ).toThrow(RangeError)
  })
  it('resolves numeric edge aliases and preserves measured active-view identity', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 0 }, { id: '' }],
      edges: [{ id: 0, source: 0, target: '', directed: true }]
    }).snapshot()
    const layout = createConstrainedDagLayout({
      constraints: { edgeSpans: [{ edgeId: '0', minLayers: 3 }] }
    })
    const view = { ...snapshot, view: { id: 'grouped-view', version: 4 } }
    const geometry = {
      ...measured(snapshot),
      provenance: { ...measured(snapshot).provenance, view: view.view }
    }
    const result = layout.run(view, { geometry })
    expect(layout.getDiagnostics()?.ranks.map((r) => r.layer)).toEqual([0, 3])
    expect(result.provenance?.view).toEqual(view.view)
    expect(result.positions.map((p) => p.id)).toEqual(['', 0])
  })
  it('enforces constraint budgets for non-enumerable consumed fields', () => {
    const constraints = {}
    Object.defineProperty(constraints, 'roots', { value: ['a', 'b'] })
    expect(() =>
      createConstrainedDagLayout({ maxConstraints: 1, constraints })
    ).toThrow(/budget/)
  })
  it('rejects invalid runtime IDs without coercing objects or nonfinite numbers', () => {
    for (const nodeId of [NaN, Infinity, null, undefined, {}])
      expect(() =>
        createConstrainedDagLayout({
          constraints: { layers: [{ nodeId: nodeId as never, layer: 0 }] }
        })
      ).toThrow(TypeError)
  })
  it('returns frozen empty output and diagnostics', () => {
    const layout = createConstrainedDagLayout()
    const result = layout.run(input([], []))
    expect(result).toEqual({ positions: [], bounds: null })
    expect(Object.isFrozen(result.positions)).toBe(true)
    expect(layout.getDiagnostics()?.ranks).toEqual([])
  })
  it('solves partial exact ranks, spans, explicit root/sink and parallel edges', () => {
    const snapshot = input(
      ['a', 'b', 'c', 'd'],
      [
        ['a', 'b'],
        ['a', 'b'],
        ['b', 'c']
      ]
    )
    const layout = createConstrainedDagLayout({
      constraints: {
        roots: ['a'],
        sinks: ['c', 'd'],
        layers: [{ nodeId: 'b', layer: 3 }],
        edgeSpans: [
          { edgeId: 'e0', minLayers: 2 },
          { edgeId: 'e1', minLayers: 3 }
        ]
      }
    })
    layout.run(snapshot)
    expect(layout.getDiagnostics()?.ranks).toEqual([
      { layer: 0, nodeKeys: ['a'] },
      { layer: 3, nodeKeys: ['b'] },
      { layer: 4, nodeKeys: ['c', 'd'] }
    ])
  })
  it('requires order owners to have explicitly identical ranks', () => {
    expect(
      failure({ constraints: { order: [{ before: 'a', after: 'b' }] } }).kind
    ).toBe('unsupported')
    expect(
      failure({
        constraints: {
          layers: [
            { nodeId: 'a', layer: 0 },
            { nodeId: 'b', layer: 2 }
          ],
          order: [{ before: 'a', after: 'b' }]
        }
      }).kind
    ).toBe('unsupported')
    const layout = createConstrainedDagLayout({
      constraints: { roots: ['a', 'b'], order: [{ before: 'b', after: 'a' }] }
    })
    layout.run(input(['a', 'b'], []))
    expect(layout.getDiagnostics()?.ranks[0].nodeKeys).toEqual(['b', 'a'])
  })
  it('rejects cyclic within-layer order and clears preceding diagnostics', () => {
    const layout = createConstrainedDagLayout({
      constraints: {
        layers: [
          { nodeId: 'a', layer: 0 },
          { nodeId: 'b', layer: 0 }
        ],
        order: [
          { before: 'a', after: 'b' },
          { before: 'b', after: 'a' }
        ]
      }
    })
    expect(() => layout.run(input(['a', 'b'], []))).toThrow(/Cyclic/)
    expect(layout.getDiagnostics()).toBeNull()
    const good = createConstrainedDagLayout()
    good.run(input())
    expect(good.getDiagnostics()).not.toBeNull()
    expect(() => good.run(input(['a'], [['a', 'a']]))).toThrow()
    expect(good.getDiagnostics()).toBeNull()
  })
  it.each([
    { constraints: { layers: [{ nodeId: 'b', layer: 0 }] } },
    { constraints: { roots: ['b'] } },
    { constraints: { sinks: ['b'] } },
    {
      constraints: {
        layers: [
          { nodeId: 'a', layer: 0 },
          { nodeId: 'a', layer: 1 }
        ]
      }
    },
    {
      constraints: {
        layers: [
          { nodeId: 'c', layer: 2 },
          { nodeId: 'd', layer: 4 }
        ],
        sinks: ['c']
      }
    },
    { constraints: { roots: ['d'], sinks: ['d'] } },
    { constraints: { layers: [{ nodeId: 'unknown', layer: 0 }] } },
    { constraints: { edgeSpans: [{ edgeId: 'unknown', minLayers: 1 }] } }
  ])('rejects conflicting constraints %j', (options) => {
    expect(failure(options, input(['a', 'b', 'c', 'd'])).kind).toBe('conflict')
  })
  it('reports exact original keys for self-loops, cycles and unsupported edges', () => {
    expect(failure({}, input(['a'], [['a', 'a']])).edgeKeys).toEqual(['e0'])
    expect(
      failure(
        {},
        input(
          ['a', 'b'],
          [
            ['a', 'b'],
            ['b', 'a']
          ]
        )
      ).nodeKeys
    ).toEqual(['a', 'b'])
    const undirected = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 0, source: 'a', target: 'b', directed: false }]
    }).snapshot()
    expect(failure({}, undirected).kind).toBe('unsupported')
    expect(failure({}, undirected).edgeKeys).toEqual(['0'])
  })
  it('supports zero, empty and numeric aliases while retaining canonical IDs', () => {
    const snapshot = input(
      [0, '', 2],
      [
        [0, ''],
        ['', 2]
      ]
    )
    const layout = createConstrainedDagLayout({
      constraints: {
        roots: ['0'],
        layers: [{ nodeId: '', layer: 2 }],
        sinks: ['2'],
        edgeSpans: [{ edgeId: 'e0', minLayers: 2 }]
      }
    })
    expect(layout.run(snapshot).positions.map((p) => p.id)).toEqual(['', 0, 2])
    expect(layout.getDiagnostics()?.ranks.map((r) => r.layer)).toEqual([
      0, 2, 3
    ])
  })
  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'packs asymmetric measured bodies in %s without overlap',
    (direction) => {
      const snapshot = input(
        ['a', 'b', 'c'],
        [
          ['a', 'c'],
          ['b', 'c']
        ]
      )
      const geometry = measured(snapshot)
      const layout = createConstrainedDagLayout({
        direction,
        center: { x: 100, y: 200 },
        nodeSpacing: 11,
        rankSpacing: 23,
        constraints: { roots: ['a', 'b'], order: [{ before: 'b', after: 'a' }] }
      })
      const result = layout.run(snapshot, { geometry })
      const boxes = result.positions.map((p) => {
        const g = geometry.nodes.find((n) => n.key === p.key)!
        return {
          key: p.key,
          left: p.position.x - g.size.width / 2 - g.padding.left,
          right: p.position.x + g.size.width / 2 + g.padding.right,
          top: p.position.y - g.size.height / 2 - g.padding.top,
          bottom: p.position.y + g.size.height / 2 + g.padding.bottom
        }
      })
      const a = boxes.find((b) => b.key === 'a')!,
        b = boxes.find((b) => b.key === 'b')!,
        c = boxes.find((b) => b.key === 'c')!
      if (direction === 'TB' || direction === 'BT')
        expect(a.left - b.right).toBeCloseTo(11)
      else expect(a.top - b.bottom).toBeCloseTo(11)
      if (direction === 'TB')
        expect(c.top - Math.max(a.bottom, b.bottom)).toBeCloseTo(23)
      if (direction === 'BT')
        expect(Math.min(a.top, b.top) - c.bottom).toBeCloseTo(23)
      if (direction === 'LR')
        expect(c.left - Math.max(a.right, b.right)).toBeCloseTo(23)
      if (direction === 'RL')
        expect(Math.min(a.left, b.left) - c.right).toBeCloseTo(23)
      expect((result.bounds!.minX + result.bounds!.maxX) / 2).toBeCloseTo(100)
      expect((result.bounds!.minY + result.bounds!.maxY) / 2).toBeCloseTo(200)
      expect(result.provenance).toEqual(geometry.provenance)
      expect(Object.isFrozen(layout.getDiagnostics()?.ranks[0].nodeKeys)).toBe(
        true
      )
      expect(snapshot.nodes.every((n) => n.position === null)).toBe(true)
    }
  )
  it('copies configuration and is deterministic across insertion order', () => {
    const layers = [
      { nodeId: 'a', layer: 0 },
      { nodeId: 'b', layer: 2 }
    ]
    const layout = createConstrainedDagLayout({ constraints: { layers } })
    layers[1].layer = 0
    const first = layout.run(input())
    const shuffled = input(
      ['c', 'b', 'a'],
      [
        ['b', 'c'],
        ['a', 'b']
      ]
    )
    expect(layout.run(shuffled)).toEqual(first)
    expect(layout.getDiagnostics()?.pointNodeKeys).toEqual(['a', 'b', 'c'])
  })
  it('checks graph/view provenance and measured ID/key ownership', () => {
    const snapshot = input(),
      geometry = measured(snapshot)
    const layout = createConstrainedDagLayout()
    expect(() =>
      layout.run(snapshot, {
        geometry: {
          ...geometry,
          provenance: {
            ...geometry.provenance,
            graphVersion: snapshot.version + 1
          }
        }
      })
    ).toThrow(/different graph/)
    expect(() =>
      layout.run(snapshot, {
        geometry: {
          ...geometry,
          provenance: {
            ...geometry.provenance,
            view: { id: 'other', version: 0 }
          }
        }
      })
    ).toThrow(/different graph/)
    expect(() =>
      layout.run(snapshot, {
        geometry: { ...geometry, nodes: [{ ...geometry.nodes[0], id: 'b' }] }
      })
    ).toThrow(/unknown node/)
    expect(() =>
      layout.run(snapshot, {
        geometry: { ...geometry, nodes: [geometry.nodes[0], geometry.nodes[0]] }
      })
    ).toThrow(/duplicate/)
  })
  it('bounds graph, constraints, rank depth and coordinate accumulation', () => {
    expect(() =>
      createConstrainedDagLayout({ maxNodes: 2 }).run(input())
    ).toThrow()
    expect(() =>
      createConstrainedDagLayout({ maxEdges: 1 }).run(input())
    ).toThrow()
    expect(() =>
      createConstrainedDagLayout({ maxLayers: 2 }).run(input())
    ).toThrow(/maxLayers/)
    expect(() =>
      createConstrainedDagLayout({
        maxConstraints: 1,
        constraints: { roots: ['a', 'b'] }
      })
    ).toThrow(/budget/)
    expect(() =>
      createConstrainedDagLayout({ rankSpacing: 1e9 }).run(input())
    ).toThrow(/coordinates/)
    expect(() =>
      createConstrainedDagLayout({ center: { x: 1e9, y: 1e9 } }).run(input())
    ).toThrow(/coordinates/)
    expect(() => createConstrainedDagLayout({ maxLayers: 10001 })).toThrow()
  })
  it('captures getter families once and rejects non-enumerable unknown families', () => {
    let reads = 0
    const layout = createConstrainedDagLayout({
      maxConstraints: 1,
      constraints: {
        get roots() {
          reads++
          return reads === 1 ? ['a'] : ['a', 'b']
        }
      }
    })
    expect(reads).toBe(1)
    expect(() => layout.run(input())).not.toThrow()
    expect(layout.getDiagnostics()!.rootKeys).toEqual(['a'])
    expect(() =>
      createConstrainedDagLayout({
        constraints: Object.defineProperty({}, 'portOrder', { value: [] })
      })
    ).toThrow(DagConstraintError)
  })
  it.each([NaN, Infinity, -1, 0, 1.2])(
    'rejects invalid edge span %s',
    (minLayers) => {
      expect(() =>
        createConstrainedDagLayout({
          constraints: { edgeSpans: [{ edgeId: 'e0', minLayers }] }
        })
      ).toThrow()
    }
  )
  it('rejects unsupported pins, unknown constraint families and required artifacts', () => {
    expect(() => createConstrainedDagLayout({ fixedNodeKeys: ['a'] })).toThrow(
      DagConstraintError
    )
    expect(() =>
      createConstrainedDagLayout({ constraints: { portOrder: [] } as never })
    ).toThrow(/Unsupported/)
    const layout = createConstrainedDagLayout()
    expect(() =>
      layout.run(input(), { output: { edgeRoutes: 'required' } })
    ).toThrow(DagConstraintError)
    expect(
      layout.run(input(), {
        output: { edgeRoutes: 'if-supported', labelPlacements: 'ignore' }
      })
    ).not.toHaveProperty('edgeRoutes')
  })
})
