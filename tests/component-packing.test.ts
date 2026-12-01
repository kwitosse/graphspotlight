import { describe, expect, it } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  applyComponentPacking,
  applyMeasuredNoOverlap,
  type LayoutGeometrySnapshot,
  type LayoutResult
} from '@graphspotlight/layouts'

function fixture(
  graph: RawGraph = {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 100, y: 20 } },
      { id: 'c', position: { x: 0, y: 0 } },
      { id: 'd', position: { x: 0, y: 100 } },
      { id: 'e', position: { x: 0, y: 0 } }
    ],
    edges: [
      { source: 'b', target: 'a', directed: true },
      { source: 'a', target: 'b', directed: true },
      { source: 'c', target: 'd' },
      { source: 'e', target: 'e' }
    ]
  }
) {
  const snapshot = createGraphStore(graph).snapshot()
  const candidate: LayoutResult = {
    positions: snapshot.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      position: node.position ?? { x: 0, y: 0 }
    })),
    bounds: snapshot.bounds
  }
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 1
    },
    nodes: snapshot.nodes.map((node, index) => ({
      id: node.id,
      key: node.key,
      size: { width: 20 + index * 3, height: 30 + index * 2 },
      padding: { left: 10, right: 4, top: 8, bottom: 1 }
    })),
    labels: []
  }
  return { snapshot, candidate, geometry }
}

describe('component packing', () => {
  it('packs weak components with padded gaps while retaining internal offsets and inputs', () => {
    const { snapshot, candidate, geometry } = fixture()
    const before = JSON.stringify({ snapshot, candidate, geometry })
    const packed = applyComponentPacking(snapshot, candidate, geometry, {
      gap: 25,
      rowWidth: 150
    })
    expect(packed.diagnostics).toMatchObject({
      status: 'packed',
      componentCount: 3
    })
    expect(packed.diagnostics.movedComponents).toBeGreaterThan(0)
    expect(packed.components.map((item) => item.nodeKeys)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e']
    ])
    const positions = new Map(
      packed.result.positions.map((node) => [node.key, node.position])
    )
    for (const component of packed.components) {
      for (const key of component.nodeKeys) {
        const input = candidate.positions.find(
          (node) => node.key === key
        )!.position
        expect(positions.get(key)).toEqual({
          x: input.x + component.translation.x,
          y: input.y + component.translation.y
        })
      }
    }
    for (let a = 0; a < packed.components.length; a += 1) {
      for (let b = a + 1; b < packed.components.length; b += 1) {
        const first = packed.components[a].bounds
        const second = packed.components[b].bounds
        expect(
          first.maxX + 25 <= second.minX ||
            second.maxX + 25 <= first.minX ||
            first.maxY + 25 <= second.minY ||
            second.maxY + 25 <= first.minY
        ).toBe(true)
      }
    }
    expect(JSON.stringify({ snapshot, candidate, geometry })).toBe(before)
    expect(packed).toEqual(
      applyComponentPacking(snapshot, candidate, geometry, {
        gap: 25,
        rowWidth: 150
      })
    )
    expect(Object.isFrozen(packed.components[0].nodeKeys)).toBe(true)
    expect(Object.isFrozen(packed.result.positions[0].position)).toBe(true)
    expect(packed.result.provenance).toEqual(geometry.provenance)
  })

  it('anchors whole components and reports conflicts between immovable components', () => {
    const { snapshot, candidate, geometry } = fixture()
    const packed = applyComponentPacking(snapshot, candidate, geometry, {
      fixedNodeKeys: ['a', 'c']
    })
    expect(packed.diagnostics).toMatchObject({
      status: 'fixed-conflict',
      fixedConflicts: 1
    })
    expect(packed.result.positions.slice(0, 4)).toEqual(
      candidate.positions.slice(0, 4)
    )
    expect(packed.components[2].bounds.minX).toBeGreaterThan(
      packed.components[0].bounds.maxX + 40
    )
    const bounded = applyComponentPacking(snapshot, candidate, geometry, {
      fixedNodeKeys: ['a', 'c'],
      maxPairChecks: 0
    })
    expect(bounded.diagnostics).toMatchObject({
      status: 'work-limit',
      fixedConflicts: null,
      pairChecks: 0
    })
  })

  it('handles empty and unmeasured point-only components and preserves candidate order', () => {
    const empty = fixture({ nodes: [] })
    expect(
      applyComponentPacking(empty.snapshot, empty.candidate, empty.geometry)
        .result.bounds
    ).toBeNull()
    const { snapshot, candidate, geometry } = fixture()
    const packed = applyComponentPacking(
      snapshot,
      { ...candidate, positions: [...candidate.positions].reverse() },
      { ...geometry, nodes: [] },
      { gap: 0 }
    )
    expect(packed.diagnostics.status).toBe('packed')
    expect(packed.result.positions.map((node) => node.key)).toEqual([
      'e',
      'd',
      'c',
      'b',
      'a'
    ])
  })

  it('checks active endpoint keys, complete positions, fixed keys and stale provenance', () => {
    const { snapshot, candidate, geometry } = fixture()
    expect(() =>
      applyComponentPacking(
        snapshot,
        { ...candidate, positions: candidate.positions.slice(1) },
        geometry
      )
    ).toThrow(/every active node/)
    expect(() =>
      applyComponentPacking(snapshot, candidate, geometry, {
        fixedNodeKeys: ['unknown']
      })
    ).toThrow(/active node keys/)
    expect(() =>
      applyComponentPacking(snapshot, candidate, geometry, {
        fixedNodeKeys: ['a', 'a']
      })
    ).toThrow(/unique/)
    expect(() =>
      applyComponentPacking(snapshot, candidate, {
        ...geometry,
        provenance: { ...geometry.provenance, graphVersion: 99 }
      })
    ).toThrow(/version/)
    expect(() =>
      applyComponentPacking(
        snapshot,
        {
          ...candidate,
          provenance: { ...geometry.provenance, styleRevision: 2 }
        },
        geometry
      )
    ).toThrow(/provenance/)
    expect(() =>
      applyComponentPacking(
        {
          ...snapshot,
          edges: [{ ...snapshot.edges[0], targetKey: 'missing' }]
        },
        candidate,
        geometry
      )
    ).toThrow(/endpoints/)
    expect(() =>
      applyComponentPacking(
        snapshot,
        { ...candidate, edgeRoutes: { mode: 'clear' } },
        geometry
      )
    ).toThrow(/artifact/)
  })

  it('rejects unrepresentable body bounds rather than reporting false packing success', () => {
    const { snapshot, candidate, geometry } = fixture({
      nodes: [
        { id: 'a', position: { x: 1e20, y: 1e20 } },
        { id: 'b', position: { x: 1e20, y: 1e20 } }
      ]
    })
    expect(() => applyComponentPacking(snapshot, candidate, geometry)).toThrow(
      /precision/
    )
  })

  it('rejects invalid options and overflow without changing candidate coordinates', () => {
    const { snapshot, candidate, geometry } = fixture()
    for (const options of [
      { gap: -1 },
      { gap: Infinity },
      { rowWidth: 0 },
      { rowWidth: NaN },
      { origin: { x: NaN, y: 0 } },
      { maxPairChecks: -1 },
      { maxPairChecks: 0.5 }
    ]) {
      expect(() =>
        applyComponentPacking(snapshot, candidate, geometry, options)
      ).toThrow()
    }
    const before = JSON.stringify(candidate)
    expect(() =>
      applyComponentPacking(snapshot, candidate, geometry, {
        gap: Number.MAX_VALUE
      })
    ).toThrow(/overflow|finite/)
    expect(JSON.stringify(candidate)).toBe(before)
  })
})

describe('fixed measured rectangle separation', () => {
  it('moves only the unpinned body and reports impossible fixed intersections', () => {
    const { snapshot, candidate, geometry } = fixture({
      nodes: [{ id: 'a' }, { id: 'b' }]
    })
    const separated = applyMeasuredNoOverlap(snapshot, candidate, geometry, {
      fixedNodeKeys: ['a']
    })
    expect(separated.result.positions[0]).toEqual(candidate.positions[0])
    expect(separated.diagnostics.status).toBe('separated')
    expect(separated.result.positions[1].position).not.toEqual(
      candidate.positions[1].position
    )
    const reverse = applyMeasuredNoOverlap(snapshot, candidate, geometry, {
      fixedNodeKeys: ['b']
    })
    expect(reverse.result.positions[1]).toEqual(candidate.positions[1])
    expect(reverse.diagnostics.status).toBe('separated')
    const fixed = applyMeasuredNoOverlap(snapshot, candidate, geometry, {
      fixedNodeKeys: ['a', 'b']
    })
    expect(fixed.result.positions).toEqual(candidate.positions)
    expect(fixed.diagnostics).toMatchObject({
      status: 'residual-overlap',
      residualOverlaps: 1,
      moves: 0,
      iterations: 1
    })
    expect(() =>
      applyMeasuredNoOverlap(snapshot, candidate, geometry, {
        fixedNodeKeys: ['missing']
      })
    ).toThrow()
  })
})
