import { describe, expect, it, vi } from 'vitest'
import {
  compareGraphSnapshots,
  createGraphStore,
  GraphError,
  type GraphSnapshot
} from '@graphspotlight/core'

function revisions() {
  const before = createGraphStore({
    nodes: [
      {
        id: '',
        label: 'Root',
        position: { x: 0, y: 0 },
        attributes: { z: [1, null], a: true }
      },
      { id: 1, label: 'Old', position: { x: 10, y: 0 } },
      { id: 'gone' },
      { id: 'moved', position: { x: 20, y: 0 } }
    ],
    edges: [
      { id: '', source: '', target: 1 },
      { id: 'removed', source: 1, target: 'gone' }
    ]
  })
  const after = createGraphStore({
    nodes: [
      { id: 'added' },
      { id: '1', label: 'New', position: { x: 10, y: 0 } },
      {
        id: '',
        label: 'Root',
        position: { x: 0, y: 0 },
        attributes: { a: true, z: [1, null] }
      },
      { id: 'moved', position: { x: 21, y: 0 } }
    ],
    edges: [
      { id: '', source: '1', target: '', directed: false },
      { id: 'new', source: '', target: 'added' }
    ]
  })
  return { before, after }
}

describe('independent source snapshot comparison', () => {
  it('retains exact provenance and separates moves from semantic changes with normalized and empty IDs', () => {
    const { before, after } = revisions()
    const left = before.snapshot(),
      right = after.snapshot()
    const events = vi.fn()
    before.onAny(events)
    after.onAny(events)
    const report = compareGraphSnapshots(left, right)
    expect(report.nodeIds).toEqual({
      added: ['added'],
      removed: ['gone'],
      changed: ['1'],
      unchanged: ['', 'moved']
    })
    expect(report.movedNodeIds).toEqual(['moved'])
    expect(report.edgeIds).toEqual({
      added: ['new'],
      removed: ['removed'],
      changed: [''],
      unchanged: []
    })
    expect(report.edges[0].fields).toEqual(['source', 'target', 'directed'])
    expect(report.nodes[1]).toMatchObject({
      id: '1',
      fields: ['label'],
      positionChanged: false
    })
    expect(report.nodes[3]).toMatchObject({
      status: 'unchanged',
      fields: [],
      positionChanged: true
    })
    expect(report.nodes[0].before).toBe(left.nodes[0])
    expect(report.nodes[0].after).toBe(right.nodes[2])
    expect(before.snapshot().nodes).toBe(left.nodes)
    expect(after.snapshot().nodes).toBe(right.nodes)
    expect(events).not.toHaveBeenCalled()
    expect(Object.isFrozen(report)).toBe(true)
    expect(Object.isFrozen(report.nodes[0].fields)).toBe(true)
    expect(Object.isFrozen(report.nodeIds.unchanged)).toBe(true)
  })
  it('ignores runtime counters, item order, bounds and derived layout metadata', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    }).snapshot()
    const other = {
      ...graph,
      version: 999,
      bounds: { minX: 1, minY: 1, maxX: 2, maxY: 2, width: 1, height: 1 },
      nodes: [...graph.nodes]
        .reverse()
        .map((node) => ({ ...node, index: 42, needsLayout: false }))
    }
    const report = compareGraphSnapshots(graph, other)
    expect(report.nodeIds.unchanged).toEqual(['a', 'b'])
    expect(report.edgeIds.unchanged).toEqual(['ab'])
    expect(report.movedNodeIds).toEqual([])
    expect(report).toMatchObject({
      beforeVersion: graph.version,
      afterVersion: 999
    })
  })
  it('supports application equality while defaulting to data identity', () => {
    const make = () =>
      createGraphStore({
        nodes: [{ id: 'a', data: { value: 1 } }],
        edges: [{ id: 'e', source: 'a', target: 'a', data: { value: 2 } }]
      }).snapshot()
    const a = make(),
      b = make()
    expect(compareGraphSnapshots(a, b).nodes[0].fields).toEqual(['data'])
    expect(compareGraphSnapshots(a, b).edges[0].fields).toEqual(['data'])
    const report = compareGraphSnapshots(a, b, {
      equalNodeData: (x, y) => x?.value === y?.value,
      equalEdgeData: (x, y) => x?.value === y?.value
    })
    expect(report.nodeIds.unchanged).toEqual(['a'])
    expect(report.edgeIds.unchanged).toEqual(['e'])
    expect(() =>
      compareGraphSnapshots(a, b, {
        equalNodeData: () => {
          throw new Error('application equality failed')
        }
      })
    ).toThrow('application equality failed')
  })
  it('reports null/finite moves independently, including semantically changed nodes', () => {
    const a = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b', position: { x: 0, y: 0 } }]
    }).snapshot()
    const b = createGraphStore({
      nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b' }]
    }).snapshot()
    expect(compareGraphSnapshots(a, b).movedNodeIds).toEqual(['a', 'b'])
    expect(compareGraphSnapshots(a, b).nodeIds.changed).toEqual(['a'])
  })
  it('compares nested attributes without key-order dependence or conflating missing keys', () => {
    const make = (attributes: {
      nested: { a?: number; b?: number }
      list: (number | null)[]
    }) => createGraphStore({ nodes: [{ id: 'a', attributes }] }).snapshot()
    const a = make({ nested: { a: 1, b: 2 }, list: [null, 3] })
    const b = make({ list: [null, 3], nested: { b: 2, a: 1 } })
    expect(compareGraphSnapshots(a, b).nodeIds.changed).toEqual([])
    expect(
      compareGraphSnapshots(a, make({ nested: { a: 1 }, list: [null, 3] }))
        .nodes[0].fields
    ).toEqual(['attributes'])
  })
  it('rejects generated edge identity rather than guessing cross-revision provenance', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'a' }],
      edges: [{ source: 'a', target: 'a' }]
    }).snapshot()
    expect(() => compareGraphSnapshots(graph, graph)).toThrow(
      /explicit stable edge IDs/
    )
  })
  it('bounds deeply nested attributes iteratively and permits shared acyclic children', () => {
    const graph = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const shared = { value: 1 }
    let nested: object = { left: shared, right: shared }
    for (let index = 0; index < 2_000; index++) nested = { child: nested }
    const deep = {
      ...graph,
      nodes: [{ ...graph.nodes[0], attributes: nested }]
    } as GraphSnapshot
    expect(
      compareGraphSnapshots(deep, deep, { maxAttributeVisits: 10_000 }).nodeIds
        .unchanged
    ).toEqual(['a'])
    expect(() =>
      compareGraphSnapshots(deep, deep, { maxAttributeVisits: 100 })
    ).toThrow(/work budget/)
  })
  it('rejects duplicate identities and mismatched edge endpoint provenance', () => {
    const { before } = revisions(),
      graph = before.snapshot()
    expect(() =>
      compareGraphSnapshots(graph, {
        ...graph,
        nodes: [...graph.nodes, graph.nodes[0]]
      })
    ).toThrow(/unique normalized node IDs/)
    expect(() =>
      compareGraphSnapshots(graph, {
        ...graph,
        edges: [{ ...graph.edges[0], sourceKey: 'missing' }]
      })
    ).toThrow(/endpoints/)
    expect(() =>
      compareGraphSnapshots(graph, {
        ...graph,
        edges: [...graph.edges, graph.edges[0]]
      })
    ).toThrow(/unique normalized edge IDs/)
  })
  it('fails explicitly on item/attribute limits and invalid options', () => {
    const { before, after } = revisions()
    expect(() =>
      compareGraphSnapshots(before.snapshot(), after.snapshot(), {
        maxItems: 2
      })
    ).toThrow(/item budget/)
    expect(() =>
      compareGraphSnapshots(before.snapshot(), after.snapshot(), {
        maxAttributeVisits: 2
      })
    ).toThrow(/work budget/)
    for (const maxItems of [0, -1, 1.5, Infinity, NaN, 1_000_001])
      expect(() =>
        compareGraphSnapshots(before.snapshot(), after.snapshot(), { maxItems })
      ).toThrow(GraphError)
  })
  it('validates forged snapshots and cyclic/accessor attributes without invoking getters', () => {
    const graph = createGraphStore({ nodes: [{ id: '' }] }).snapshot()
    const forged = (node: object) =>
      ({ ...graph, nodes: [{ ...graph.nodes[0], ...node }] }) as GraphSnapshot
    expect(() =>
      compareGraphSnapshots(graph, forged({ key: 'wrong' }))
    ).toThrow(/matching keys/)
    expect(() =>
      compareGraphSnapshots(graph, forged({ position: { x: Infinity, y: 0 } }))
    ).toThrow(/finite/)
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    expect(() =>
      compareGraphSnapshots(graph, forged({ attributes: cyclic }))
    ).toThrow(/Cyclic/)
    const getter = vi.fn()
    expect(() =>
      compareGraphSnapshots(
        graph,
        forged({
          attributes: Object.defineProperty({}, 'x', {
            enumerable: true,
            get: getter
          })
        })
      )
    ).toThrow(/data properties/)
    expect(getter).not.toHaveBeenCalled()
  })
})
