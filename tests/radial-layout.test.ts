import { describe, expect, it, vi } from 'vitest'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import {
  createRadialLayout,
  createConcentricLayout,
  type LayoutGeometrySnapshot,
  type LayoutResult
} from '@graphspotlight/layouts'

function fixture(): GraphSnapshot {
  return createGraphStore({
    nodes: ['a', 'b', 'c', 'd', 'x', 'y', 'z'].map((id) => ({ id })),
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'ac', source: 'a', target: 'c' },
      { id: 'bd', source: 'b', target: 'd' },
      { id: 'da', source: 'd', target: 'a' },
      { id: 'xy', source: 'x', target: 'y' }
    ]
  }).snapshot()
}
function measured(snapshot: GraphSnapshot): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 'base',
      metricsRevision: 3
    },
    nodes: snapshot.nodes.map((node, index) => ({
      id: node.id,
      key: node.key,
      size: { width: 40 + index * 23, height: 30 + (index % 3) * 31 },
      padding: { left: 3, right: 11, top: 7, bottom: 2 }
    })),
    labels: []
  }
}
function positions(snapshot: GraphSnapshot, result: LayoutResult) {
  return new Map(
    snapshot.nodes.map((node) => [
      node.key,
      result.positions.find((item) => item.key === node.key)?.position ??
        node.position!
    ])
  )
}
function expectSeparated(
  snapshot: GraphSnapshot,
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot
): void {
  const placed = positions(snapshot, result)
  const boxes = geometry.nodes.map((node) => {
    const p = placed.get(node.key)!
    return {
      left: p.x - node.size.width / 2 - node.padding.left,
      right: p.x + node.size.width / 2 + node.padding.right,
      top: p.y - node.size.height / 2 - node.padding.top,
      bottom: p.y + node.size.height / 2 + node.padding.bottom
    }
  })
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j]
      expect(
        a.right <= b.left ||
          b.right <= a.left ||
          a.bottom <= b.top ||
          b.bottom <= a.top
      ).toBe(true)
    }
  expect(result.bounds!.minX).toBeLessThanOrEqual(
    Math.min(...boxes.map((box) => box.left))
  )
  expect(result.bounds!.maxX).toBeGreaterThanOrEqual(
    Math.max(...boxes.map((box) => box.right))
  )
}
describe('radial and concentric structural layouts', () => {
  it('keeps fractional non-root pins exact despite floating-point cancellation', () => {
    const store = createGraphStore({
        nodes: [
          { id: 'a' },
          { id: 'b', position: { x: 0.1, y: 0.2 } },
          { id: 'c' }
        ],
        edges: [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'ac', source: 'a', target: 'c' }
        ]
      }),
      snapshot = store.snapshot(),
      original = store.getNode('b')!.position,
      geometry = measured(snapshot)
    const layout = createRadialLayout({
        rootId: 'a',
        controlledNodeKeys: ['b']
      }),
      result = layout.run(snapshot, { geometry })
    expect(result.positions.map((node) => node.id)).toEqual(['a', 'c'])
    expect(store.getNode('b')!.position).toBe(original)
    expect(store.getNode('b')!.position).toEqual({ x: 0.1, y: 0.2 })
    expectSeparated(snapshot, result, geometry)
  })
  it('allows ULP-scale pin rounding at large finite coordinates but rejects real contradictions', () => {
    const edges = [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ac', source: 'a', target: 'c' }
      ],
      base = createGraphStore({
        nodes: ['a', 'b', 'c'].map((id) => ({ id })),
        edges
      }).snapshot()
    const canonical = createRadialLayout({ rootId: 'a' }).run(base, {
      geometry: measured(base)
    })
    const shifted = canonical.positions.map((node) => ({
      id: node.id,
      ...(node.id === 'a'
        ? {}
        : {
            position: {
              x: node.position.x + 900000000.1,
              y: node.position.y - 900000000.2
            }
          })
    }))
    shifted[2].position!.x += Number.EPSILON * Math.abs(shifted[2].position!.x)
    const store = createGraphStore({ nodes: shifted, edges }),
      snapshot = store.snapshot(),
      beforeB = store.getNode('b')!.position,
      beforeC = store.getNode('c')!.position
    const result = createRadialLayout({
      rootId: 'a',
      fixedNodeKeys: ['b', 'c']
    }).run(snapshot, { geometry: measured(snapshot) })
    expect(result.positions.map((node) => node.id)).toEqual(['a'])
    expect(store.getNode('b')!.position).toBe(beforeB)
    expect(store.getNode('c')!.position).toBe(beforeC)
    expectSeparated(snapshot, result, measured(snapshot))
    const contradictory = createGraphStore({
      nodes: shifted.map((node) =>
        node.id === 'c'
          ? {
              ...node,
              position: { ...node.position!, x: node.position!.x + 0.01 }
            }
          : node
      ),
      edges
    }).snapshot()
    expect(() =>
      createRadialLayout({ fixedNodeKeys: ['b', 'c'] }).run(contradictory, {
        geometry: measured(contradictory)
      })
    ).toThrow('compatible component translation')
  })
  it('uses measured BFS rings with finite distance, disconnected packing and unchanged input', () => {
    const snapshot = fixture(),
      geometry = measured(snapshot),
      before = JSON.stringify(snapshot),
      layout = createRadialLayout({ rootId: 'a', traversal: 'outgoing' })
    const result = layout.run(snapshot, { geometry })
    const component = layout.getDiagnostics()!.components[0]
    expect(component.rootId).toBe('a')
    expect(
      component.rings.map((ring) => [ring.distance, ring.nodeKeys])
    ).toEqual([
      [0, ['a']],
      [1, ['b', 'c']],
      [2, ['d']]
    ])
    expect(component.center).toEqual({ x: 0, y: 0 })
    expect(layout.getDiagnostics()!.components).toHaveLength(3)
    expect(result.provenance).toEqual(geometry.provenance)
    expect(result.edgeRoutes).toBeUndefined()
    expect(result.labelPlacements).toBeUndefined()
    expectSeparated(snapshot, result, geometry)
    expect(JSON.stringify(snapshot)).toBe(before)
  })
  it('changes focus, distinguishes directed unreachable rings and respects undirected connections', () => {
    const snapshot = fixture(),
      layout = createRadialLayout({ rootId: 'c', traversal: 'outgoing' })
    layout.run(snapshot)
    expect(layout.getDiagnostics()!.unreachableNodeKeys).toEqual([
      'a',
      'b',
      'd'
    ])
    expect(layout.getDiagnostics()!.components[0].rings[1]).toMatchObject({
      distance: null,
      unreachable: true
    })
    const undirected = createRadialLayout({ rootId: 'c' })
    undirected.run(snapshot)
    expect(undirected.getDiagnostics()!.unreachableNodeKeys).toEqual([])
    const reversed = createRadialLayout({ rootId: 'a', traversal: 'incoming' })
    reversed.run(snapshot)
    expect(reversed.getDiagnostics()!.unreachableNodeKeys).toEqual(['c'])
    expect(positions(snapshot, undirected.run(snapshot)).get('c')).toEqual({
      x: 0,
      y: 0
    })
  })
  it('groups exact metric values and defaults to distinct weak neighbors, not parallel multiplicity', () => {
    const snapshot = fixture(),
      layout = createConcentricLayout()
    layout.run({
      ...snapshot,
      edges: [
        ...snapshot.edges,
        { ...snapshot.edges[0], id: 'duplicate', key: 'duplicate' }
      ]
    })
    expect(
      layout
        .getDiagnostics()!
        .components[0].rings.map((ring) => [ring.metric, ring.nodeKeys])
    ).toEqual([
      [3, ['a']],
      [2, ['b', 'd']],
      [1, ['c']]
    ])
    const metric = vi.fn((node) => (node.key === 'a' ? 10 : 0)),
      custom = createConcentricLayout({ metric, order: 'ascending' })
    const result = custom.run(snapshot, { geometry: measured(snapshot) })
    expect(metric).toHaveBeenCalledTimes(snapshot.nodes.length)
    expect(custom.getDiagnostics()!.components[0].rings[0].nodeKeys).toEqual([
      'b',
      'c',
      'd'
    ])
    expect(
      custom
        .getDiagnostics()!
        .components[0].rings.every((ring) => ring.distance === null)
    ).toBe(true)
    expectSeparated(snapshot, result, measured(snapshot))
  })
  it('is deterministic across source ordering and normalizes very large angles before angular slots', () => {
    const snapshot = fixture(),
      geometry = measured(snapshot),
      layout = createRadialLayout({ rootId: 'a', startAngle: 1e100 })
    const result = layout.run(snapshot, { geometry })
    const reversed = {
      ...snapshot,
      nodes: [...snapshot.nodes].reverse(),
      edges: [...snapshot.edges].reverse()
    }
    const again = layout.run(reversed, { geometry })
    expect(Object.fromEntries(positions(snapshot, result))).toEqual(
      Object.fromEntries(positions(reversed, again))
    )
    expect(again.positions.map((node) => node.key)).toEqual(
      reversed.nodes.map((node) => node.key)
    )
    expectSeparated(snapshot, result, geometry)
  })
  it('preserves exact component pins and omits controlled coordinates from patches', () => {
    const store = createGraphStore({
        nodes: [{ id: 'a', position: { x: 100, y: 200 } }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      }),
      snapshot = store.snapshot(),
      geometry = measured(snapshot)
    const pinned = ['a'],
      layout = createRadialLayout({
        rootId: 'a',
        controlledNodeKeys: pinned,
        fixedNodeKeys: ['missing']
      })
    pinned.push('b')
    const result = layout.run(snapshot, { geometry })
    expect(result.positions.map((node) => node.id)).toEqual(['b'])
    expect(layout.getDiagnostics()!.components[0].center).toEqual({
      x: 100,
      y: 200
    })
    expect(store.getNode('a')!.position).toEqual({ x: 100, y: 200 })
    expectSeparated(snapshot, result, geometry)
  })
  it('rejects contradictory/unpositioned pins and conflicting fixed components atomically', () => {
    const snapshot = createGraphStore({
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 1, y: 0 } }
        ],
        edges: [{ source: 'a', target: 'b' }]
      }).snapshot(),
      layout = createRadialLayout({ fixedNodeKeys: ['a', 'b'] })
    expect(() =>
      layout.run(snapshot, { geometry: measured(snapshot) })
    ).toThrow('component translation')
    expect(layout.getDiagnostics()).toBeNull()
    const disconnected = { ...snapshot, edges: [] }
    expect(() =>
      layout.run(disconnected, { geometry: measured(disconnected) })
    ).toThrow('fixed components')
    expect(() =>
      createRadialLayout({ fixedNodeKeys: ['a'] }).run(fixture())
    ).toThrow('requires an existing position')
  })
  it('starts each part at the node with the most neighbors', () => {
    const star = (middle: string, ends: readonly string[]) =>
      ends.map((end) => ({ id: end, source: end, target: middle }))
    const snapshot = createGraphStore({
      nodes: ['a', 'b', 'c', 'hub', 'x', 'y', 'z'].map((id) => ({ id })),
      edges: [...star('hub', ['a', 'b', 'c']), ...star('z', ['x', 'y'])]
    }).snapshot()
    const layout = createRadialLayout()
    layout.run(snapshot)
    expect(
      layout.getDiagnostics()!.components.map(({ rootId }) => rootId)
    ).toEqual(['hub', 'z'])
  })
  it('validates empty/unknown inputs, geometry provenance, unsupported outputs and bounded metrics', () => {
    const empty = createGraphStore().snapshot(),
      layout = createRadialLayout()
    expect(layout.run(empty)).toEqual({ positions: [], bounds: null })
    const snapshot = fixture(),
      geometry = measured(snapshot)
    expect(() =>
      createRadialLayout({ rootId: 'unknown' }).run(snapshot)
    ).toThrow('root ID')
    expect(() => createRadialLayout({ maxNodes: 2 }).run(snapshot)).toThrow(
      'Pass { maxNodes: '
    )
    expect(() => createRadialLayout({ maxEdges: 0 })).toThrow(
      'maxEdges must be a whole number from 1'
    )
    expect(() =>
      layout.run({ ...snapshot, nodes: [snapshot.nodes[0], snapshot.nodes[0]] })
    ).toThrow('unique')
    expect(() =>
      layout.run({
        ...snapshot,
        edges: [{ ...snapshot.edges[0], targetKey: 'missing' }]
      })
    ).toThrow('known endpoints')
    expect(() =>
      layout.run(snapshot, {
        geometry: {
          ...geometry,
          provenance: { ...geometry.provenance, graphVersion: 999 }
        }
      })
    ).toThrow('different graph')
    expect(() =>
      layout.run(
        { ...snapshot, view: { id: 'other', version: 1 } } as GraphSnapshot,
        { geometry }
      )
    ).toThrow('different graph or view')
    expect(() =>
      layout.run(snapshot, { geometry, output: { edgeRoutes: 'required' } })
    ).toThrow('do not provide')
    expect(() =>
      createConcentricLayout({ metric: () => Infinity }).run(snapshot)
    ).toThrow('must be finite')
    expect(() =>
      createConcentricLayout({ metric: () => undefined as never }).run(snapshot)
    ).toThrow('must be finite')
    expect(() => createRadialLayout({ origin: { x: Infinity, y: 0 } })).toThrow(
      'finite'
    )
    expect(() => createRadialLayout({ ringGap: 1e9 }).run(snapshot)).toThrow(
      'radius'
    )
  })
})
