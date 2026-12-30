import { describe, expect, it } from 'vitest'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import {
  createTreeLayout,
  createRadialLayout,
  createConcentricLayout,
  type LayoutGeometrySnapshot,
  type LayoutResult
} from '@graphspotlight/layouts'

function fixture(): GraphSnapshot {
  return createGraphStore({
    nodes: ['a', 'b', 'c', 'd', 'e', 'x', 'y', 'z'].map((id) => ({ id })),
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'ac', source: 'a', target: 'c' },
      { id: 'bd', source: 'b', target: 'd' },
      { id: 'be', source: 'b', target: 'e' },
      { id: 'xy', source: 'x', target: 'y' }
    ]
  }).snapshot()
}
function measured(snapshot: GraphSnapshot): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 2,
      metricsRevision: 4
    },
    nodes: snapshot.nodes.map((node, index) => ({
      id: node.id,
      key: node.key,
      size: { width: 30 + index * 29, height: 35 + (index % 3) * 37 },
      padding: {
        left: (index % 3) * 7,
        right: 2,
        top: 3,
        bottom: (index % 2) * 9
      }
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
function separated(
  snapshot: GraphSnapshot,
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot
): void {
  const placed = positions(snapshot, result),
    boxes = geometry.nodes.map((node) => {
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
}
describe('measured tree and forest layout', () => {
  it('keeps core-valid empty IDs/keys and controlled point positions usable', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: '', position: { x: 10, y: 10 } }, { id: 'child' }],
      edges: [{ id: '', source: '', target: 'child' }]
    }).snapshot()
    for (const layout of [
      createTreeLayout({ rootIds: [''], controlledNodeKeys: [''] }),
      createRadialLayout({ rootId: '', controlledNodeKeys: [''] }),
      createConcentricLayout({ controlledNodeKeys: [''] })
    ]) {
      const result = layout.run(snapshot)
      expect(result.positions.map((node) => node.id)).toEqual(['child'])
      expect(snapshot.nodes[0].position).toEqual({ x: 10, y: 10 })
    }
  })
  it('positions padded forest bodies in all directions with deterministic subtree intervals', () => {
    const snapshot = fixture(),
      geometry = measured(snapshot),
      before = JSON.stringify(snapshot)
    for (const direction of ['TB', 'BT', 'LR', 'RL'] as const) {
      const layout = createTreeLayout({ direction }),
        result = layout.run(snapshot, { geometry }),
        p = positions(snapshot, result)
      expect(layout.getDiagnostics()!.rootKeys).toEqual(['a', 'x', 'z'])
      expect(layout.getDiagnostics()!.treeEdgeKeys).toEqual([
        'ab',
        'ac',
        'bd',
        'be',
        'xy'
      ])
      expect(layout.getDiagnostics()!.referenceEdgeKeys).toEqual([])
      expect(p.get('a')).toEqual({ x: 0, y: 0 })
      expect(
        direction === 'TB'
          ? p.get('b')!.y > p.get('a')!.y
          : direction === 'BT'
            ? p.get('b')!.y < p.get('a')!.y
            : direction === 'LR'
              ? p.get('b')!.x > p.get('a')!.x
              : p.get('b')!.x < p.get('a')!.x
      ).toBe(true)
      expect(result.provenance).toEqual(geometry.provenance)
      expect(result.edgeRoutes).toBeUndefined()
      expect(result.labelPlacements).toBeUndefined()
      separated(snapshot, result, geometry)
    }
    expect(JSON.stringify(snapshot)).toBe(before)
  })
  it('supports undirected rerooting and stable input permutation', () => {
    const snapshot = fixture(),
      geometry = measured(snapshot),
      layout = createTreeLayout({ traversal: 'undirected', rootIds: ['d'] })
    const result = layout.run(snapshot, { geometry })
    expect(layout.getDiagnostics()!.rootKeys[0]).toBe('d')
    expect(positions(snapshot, result).get('d')).toEqual({ x: 0, y: 0 })
    expect(
      layout.getDiagnostics()!.components[0].levels.map((level) => ({
        depth: level.depth,
        nodeKeys: level.nodeKeys
      }))
    ).toEqual([
      { depth: 0, nodeKeys: ['d'] },
      { depth: 1, nodeKeys: ['b'] },
      { depth: 2, nodeKeys: ['a', 'e'] },
      { depth: 3, nodeKeys: ['c'] }
    ])
    const reversed = {
      ...snapshot,
      nodes: [...snapshot.nodes].reverse(),
      edges: [...snapshot.edges].reverse()
    }
    const second = layout.run(reversed, { geometry })
    expect(Object.fromEntries(positions(snapshot, result))).toEqual(
      Object.fromEntries(positions(reversed, second))
    )
    separated(snapshot, result, geometry)
  })
  it('validates directed roots with parents and rejects strict multigraph/cycle/DAG inputs', () => {
    const graph = (
      edges: Array<{
        id: string
        source: string
        target: string
        directed?: boolean
      }>
    ) =>
      createGraphStore({
        nodes: ['a', 'b', 'c'].map((id) => ({ id })),
        edges
      }).snapshot()
    expect(() =>
      createTreeLayout({ rootIds: ['b'] }).run(
        graph([{ id: 'ab', source: 'a', target: 'b' }])
      )
    ).toThrow('existing parent')
    for (const [edges, error] of [
      [[{ id: 'loop', source: 'a', target: 'a' }], 'self-loop'],
      [
        [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'parallel', source: 'a', target: 'b' }
        ],
        'parallel'
      ],
      [
        [
          { id: 'ac', source: 'a', target: 'c' },
          { id: 'bc', source: 'b', target: 'c' }
        ],
        'multiple parents'
      ],
      [
        [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'ba', source: 'b', target: 'a' }
        ],
        'cycle'
      ]
    ] as const)
      expect(() => createTreeLayout().run(graph([...edges]))).toThrow(error)
    const parallel = graph([
      { id: 'ab', source: 'a', target: 'b', directed: false },
      { id: 'parallel', source: 'a', target: 'b', directed: false }
    ])
    expect(() =>
      createTreeLayout({ traversal: 'undirected' }).run(parallel)
    ).toThrow('parallel edge')
    expect(() => createTreeLayout().run(parallel)).toThrow(
      'undirected or mixed'
    )
    expect(() =>
      createTreeLayout({ traversal: 'undirected', rootIds: ['a', 'b'] }).run(
        parallel
      )
    ).toThrow('at most one')
  })
  it('names the mode that draws a graph a strict tree rejects', () => {
    const snapshot = createGraphStore({
      nodes: ['a', 'b', 'c'].map((id) => ({ id })),
      edges: [
        { id: 'ac', source: 'a', target: 'c' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    }).snapshot()
    expect(() => createTreeLayout().run(snapshot)).toThrow(
      "Pass mode: 'spanning'"
    )
    const result = createTreeLayout({ mode: 'spanning' }).run(snapshot)
    const places = result.positions.map(({ position: { x, y } }) => `${x} ${y}`)
    expect(new Set(places).size).toBe(3)
  })
  it('keeps exact non-tree edge keys in spanning mode without dropping original graph edges', () => {
    const snapshot = createGraphStore({
        nodes: ['a', 'b', 'c'].map((id) => ({ id })),
        edges: [
          { id: 'ab1', source: 'a', target: 'b' },
          { id: 'ab2', source: 'a', target: 'b' },
          { id: 'bc', source: 'b', target: 'c' },
          { id: 'ca', source: 'c', target: 'a' },
          { id: 'loop', source: 'b', target: 'b' }
        ]
      }).snapshot(),
      layout = createTreeLayout({ mode: 'spanning', rootIds: ['a'] })
    const result = layout.run(snapshot, { geometry: measured(snapshot) }),
      report = layout.getDiagnostics()!
    expect(result.positions).toHaveLength(3)
    expect(report.treeEdgeKeys).toEqual(['ab1', 'bc'])
    expect(report.referenceEdgeKeys).toEqual(['ab2', 'ca', 'loop'])
    expect(snapshot.edges).toHaveLength(5)
    separated(snapshot, result, measured(snapshot))
    expect(Object.isFrozen(report.referenceEdgeKeys)).toBe(true)
  })
  it('honors explicit spanning roots and incoming direction without silently reinterpreting strict roots', () => {
    const snapshot = createGraphStore({
        nodes: ['a', 'b', 'c'].map((id) => ({ id })),
        edges: [
          { id: 'ac', source: 'a', target: 'c' },
          { id: 'bc', source: 'b', target: 'c' }
        ]
      }).snapshot(),
      layout = createTreeLayout({ mode: 'spanning', rootIds: ['b'] })
    layout.run(snapshot)
    expect(layout.getDiagnostics()!.rootKeys).toEqual(['b', 'a'])
    expect(layout.getDiagnostics()!.treeEdgeKeys).toEqual(['bc'])
    expect(layout.getDiagnostics()!.referenceEdgeKeys).toEqual(['ac'])
    const incoming = createTreeLayout({ traversal: 'incoming', rootIds: ['c'] })
    incoming.run(snapshot)
    expect(incoming.getDiagnostics()!.rootKeys).toEqual(['c'])
    expect(() =>
      createTreeLayout({ traversal: 'incoming', rootIds: ['a'] }).run(snapshot)
    ).toThrow('existing parent')
  })
  it('preserves component pins, rejects incompatible pins and copies root configuration', () => {
    const snapshot = createGraphStore({
        nodes: [{ id: 'a', position: { x: 100, y: 200 } }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      }).snapshot(),
      roots = ['a'],
      layout = createTreeLayout({
        rootIds: roots,
        controlledNodeKeys: ['a', 'hidden']
      })
    roots.push('unknown')
    const result = layout.run(snapshot, { geometry: measured(snapshot) })
    expect(result.positions.map((node) => node.id)).toEqual(['b'])
    expect(snapshot.nodes[0].position).toEqual({ x: 100, y: 200 })
    separated(snapshot, result, measured(snapshot))
    const conflict = {
      ...snapshot,
      nodes: snapshot.nodes.map((node) => ({
        ...node,
        position: { x: 0, y: 0 }
      }))
    }
    expect(() =>
      createTreeLayout({ fixedNodeKeys: ['a', 'b'] }).run(conflict)
    ).toThrow('component translation')
  })
  it('handles deep chains iteratively and validates empty, bounded and malformed requests', () => {
    const count = 12000,
      snapshot = createGraphStore({
        nodes: Array.from({ length: count }, (_, i) => ({ id: `n${i}` })),
        edges: Array.from({ length: count - 1 }, (_, i) => ({
          id: `e${i}`,
          source: `n${i}`,
          target: `n${i + 1}`
        }))
      }).snapshot()
    for (const subtreePacking of ['interval', 'compact'] as const) {
      const result = createTreeLayout({ maxNodes: 20000, subtreePacking }).run(
        snapshot
      )
      expect(result.positions).toHaveLength(count)
      expect(result.bounds!.height).toBeGreaterThan(750000)
    }
    const empty = createGraphStore().snapshot()
    expect(createTreeLayout().run(empty)).toEqual({
      positions: [],
      bounds: null
    })
    expect(() => createTreeLayout({ rootIds: ['missing'] }).run(empty)).toThrow(
      'active graph'
    )
    expect(() => createTreeLayout({ maxNodes: 1 }).run(fixture())).toThrow(
      /^The graph has \d+ nodes and \d+ edges, but this layout takes up to 1 nodes/
    )
    const large = createGraphStore({
      nodes: Array.from({ length: 20_001 }, (_, id) => ({ id })),
      edges: Array.from({ length: 20_000 }, (_, i) => ({
        id: i,
        source: i >> 1,
        target: i + 1
      }))
    }).snapshot()
    expect(
      createTreeLayout({ maxNodes: 20_001 }).run(large).positions
    ).toHaveLength(20_001)
    expect(() => createTreeLayout({ levelGap: Infinity })).toThrow('finite')
    expect(() => createTreeLayout({ direction: 'diagonal' as never })).toThrow(
      'direction'
    )
    expect(() =>
      createTreeLayout().run(fixture(), {
        output: { labelPlacements: 'required' }
      })
    ).toThrow('do not provide')
    expect(() => createTreeLayout({ levelGap: 1e9 }).run(fixture())).toThrow(
      'representable'
    )
  })
})
