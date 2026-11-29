import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  captureHierarchyBaseline,
  createConstrainedDagLayout,
  createStableHierarchyLayout,
  DagConstraintError,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'
const input = (ids: string[], links: [string, string][] = []) =>
  createGraphStore({
    nodes: ids.map((id) => ({ id })),
    edges: links.map(([source, target], i) => ({
      id: `e${i}`,
      source,
      target,
      directed: true
    }))
  }).snapshot()
function initial() {
  const snapshot = input(
    ['root', 'z', 'b', 'leaf', 'other'],
    [
      ['root', 'z'],
      ['root', 'b'],
      ['b', 'leaf']
    ]
  )
  const layout = createConstrainedDagLayout({
    constraints: {
      layers: [
        { nodeId: 'z', layer: 1 },
        { nodeId: 'b', layer: 1 }
      ],
      order: [{ before: 'z', after: 'b' }]
    }
  })
  layout.run(snapshot)
  return {
    snapshot,
    baseline: captureHierarchyBaseline(snapshot, layout.getDiagnostics()!)
  }
}
const ranks = (layout: ReturnType<typeof createStableHierarchyLayout>) =>
  new Map(
    layout
      .getDiagnostics()!
      .ranks.flatMap((row) => row.nodeKeys.map((key) => [key, row.layer]))
  )
describe('stable hierarchy insertion', () => {
  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'retains sibling order and direction in %s',
    (direction) => {
      const { baseline } = initial()
      const snapshot = input(
        ['a', 'leaf', 'b', 'root', 'other', 'z'],
        [
          ['root', 'a'],
          ['root', 'b'],
          ['root', 'z'],
          ['b', 'leaf']
        ]
      )
      const layout = createStableHierarchyLayout({ baseline, direction })
      const result = layout.run(snapshot)
      const keys = new Map(snapshot.nodes.map((n) => [n.id, n.key]))
      expect(
        layout.getDiagnostics()!.ranks.find((r) => r.layer === 1)!.nodeKeys
      ).toEqual(['z', 'b', 'a'].map((id) => keys.get(id)))
      for (const old of baseline.nodes)
        expect(ranks(layout).get(old.key)).toBe(old.layer)
      const points = new Map(result.positions.map((n) => [n.id, n.position]))
      const cross = direction === 'LR' || direction === 'RL' ? 'y' : 'x'
      expect(points.get('z')![cross]).toBeLessThan(points.get('b')![cross])
      expect(points.get('b')![cross]).toBeLessThan(points.get('a')![cross])
      const flow = cross === 'x' ? 'y' : 'x'
      expect(
        Math.sign(points.get('b')![flow] - points.get('root')![flow])
      ).toBe(direction === 'BT' || direction === 'RL' ? -1 : 1)
    }
  )
  it('raises only dependency descendants and exact insertion conflicts without output', () => {
    const { baseline, snapshot: before } = initial()
    const snapshot = input(
      ['root', 'z', 'b', 'leaf', 'other', 'stage'],
      [
        ['root', 'z'],
        ['root', 'stage'],
        ['stage', 'b'],
        ['b', 'leaf']
      ]
    )
    const layout = createStableHierarchyLayout({ baseline })
    layout.run(snapshot)
    for (const node of baseline.nodes)
      expect(ranks(layout).get(node.key)).toBe(
        node.id === 'b' || node.id === 'leaf' ? node.layer + 1 : node.layer
      )
    const exact = createStableHierarchyLayout({ baseline, rankPolicy: 'exact' })
    exact.run(before)
    expect(() => exact.run(snapshot)).toThrow(DagConstraintError)
    expect(exact.getDiagnostics()).toBeNull()
    expect(snapshot.nodes.every((n) => n.position === null)).toBe(true)
  })
  it('relaxes only required soft ancestors for exact downstream anchors', () => {
    const snapshot = input(['a', 'b', 'c'])
    const base = createConstrainedDagLayout({
      constraints: {
        layers: [
          { nodeId: 'a', layer: 5 },
          { nodeId: 'b', layer: 6 },
          { nodeId: 'c', layer: 8 }
        ]
      }
    })
    base.run(snapshot)
    const baseline = captureHierarchyBaseline(snapshot, base.getDiagnostics()!)
    const after = input(['a', 'b', 'c'], [['a', 'b']])
    const constraints = { layers: [{ nodeId: 'b', layer: 3 }] }
    const layout = createStableHierarchyLayout({ baseline, constraints })
    layout.run(after)
    expect([...ranks(layout).values()].sort((a, b) => a - b)).toEqual([2, 3, 8])
    expect(() =>
      createStableHierarchyLayout({
        baseline,
        rankPolicy: 'exact',
        constraints
      }).run(after)
    ).toThrow(/Incompatible exact/)
  })
  it('rejects impossible fixed stages through Engine without a partial commit', async () => {
    const { baseline } = initial()
    const source = input(
      ['root', 'z', 'b', 'leaf', 'other', 'stage'],
      [
        ['root', 'z'],
        ['root', 'stage'],
        ['stage', 'b'],
        ['b', 'leaf']
      ]
    )
    const engine = createGraphEngine({
      store: createGraphStore({
        nodes: source.nodes.map((n, i) => ({
          id: n.id,
          position: { x: i * 17, y: 41 }
        })),
        edges: source.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          directed: true
        }))
      })
    })
    const before = engine.snapshot()
    try {
      await expect(
        engine.startLayout(
          createStableHierarchyLayout({ baseline, rankPolicy: 'exact' }),
          { fitToView: false }
        ).finished
      ).rejects.toMatchObject({ kind: 'conflict' })
      expect(engine.snapshot()).toEqual(before)
    } finally {
      engine.destroy()
    }
  })
  it('gives explicit hard order precedence and rejects cyclic hard order', () => {
    const { baseline, snapshot } = initial()
    const layout = createStableHierarchyLayout({
      baseline,
      rankPolicy: 'exact',
      constraints: { order: [{ before: 'b', after: 'z' }] }
    })
    layout.run(snapshot)
    const keys = new Map(snapshot.nodes.map((n) => [n.id, n.key]))
    expect(
      layout.getDiagnostics()!.ranks.find((r) => r.layer === 1)!.nodeKeys
    ).toEqual([keys.get('b'), keys.get('z')])
    expect(() =>
      createStableHierarchyLayout({
        baseline,
        rankPolicy: 'exact',
        constraints: {
          order: [
            { before: 'b', after: 'z' },
            { before: 'z', after: 'b' }
          ]
        }
      }).run(snapshot)
    ).toThrow(/Cyclic/)
  })
  it('supports cross-component merges, multiple parents and independent parallel spans', () => {
    const before = input(['a', 'b', 'c'])
    const base = createStableHierarchyLayout()
    base.run(before)
    const baseline = captureHierarchyBaseline(before, base.getDiagnostics()!)
    const after = input(
      ['a', 'b', 'c'],
      [
        ['a', 'c'],
        ['b', 'c'],
        ['a', 'c']
      ]
    )
    const layout = createStableHierarchyLayout({
      baseline,
      constraints: { edgeSpans: [{ edgeId: 'e2', minLayers: 3 }] }
    })
    layout.run(after)
    expect([...ranks(layout).values()].sort()).toEqual([0, 0, 3])
    expect(after.edges).toHaveLength(3)
    expect(() =>
      createStableHierarchyLayout({ baseline, rankPolicy: 'exact' }).run(after)
    ).toThrow(DagConstraintError)
  })
  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'packs variable measured padded bodies in %s',
    (direction) => {
      const { baseline } = initial()
      const snapshot = input(
        ['root', 'z', 'b', 'leaf', 'other', 'new'],
        [
          ['root', 'z'],
          ['root', 'b'],
          ['b', 'leaf'],
          ['b', 'new']
        ]
      )
      const geometry: LayoutGeometrySnapshot = {
        units: 'world',
        labels: [],
        provenance: {
          graphVersion: snapshot.version,
          styleRevision: 4,
          metricsRevision: 5
        },
        nodes: snapshot.nodes.map((n, i) => ({
          id: n.id,
          key: n.key,
          size: { width: 40 + i * 33, height: 25 + i * 27 },
          padding: { left: 3, right: 17, top: 5, bottom: 21 }
        }))
      }
      const result = createStableHierarchyLayout({
        baseline,
        direction,
        nodeSpacing: 19
      }).run(snapshot, { geometry })
      expect(result.provenance).toEqual(geometry.provenance)
      const positions = new Map(
        result.positions.map((n) => [n.key, n.position])
      )
      for (let i = 0; i < geometry.nodes.length; i++)
        for (let j = i + 1; j < geometry.nodes.length; j++) {
          const a = geometry.nodes[i],
            b = geometry.nodes[j],
            pa = positions.get(a.key)!,
            pb = positions.get(b.key)!
          expect(
            pa.x + a.size.width / 2 + a.padding.right <=
              pb.x - b.size.width / 2 - b.padding.left ||
              pb.x + b.size.width / 2 + b.padding.right <=
                pa.x - a.size.width / 2 - a.padding.left ||
              pa.y + a.size.height / 2 + a.padding.bottom <=
                pb.y - b.size.height / 2 - b.padding.top ||
              pb.y + b.size.height / 2 + b.padding.bottom <=
                pa.y - a.size.height / 2 - a.padding.top
          ).toBe(true)
        }
    }
  )
  it('rejects cycles/back edges/self-loops and unsupported physical pins', () => {
    const { baseline } = initial()
    for (const links of [
      [
        ['root', 'z'],
        ['z', 'root']
      ],
      [['root', 'root']]
    ] as [string, string][][])
      expect(() =>
        createStableHierarchyLayout({ baseline }).run(
          input(['root', 'z', 'b', 'leaf', 'other'], links)
        )
      ).toThrow(DagConstraintError)
    expect(() =>
      createStableHierarchyLayout({
        baseline,
        fixedNodeKeys: [baseline.nodes[0].key]
      })
    ).toThrow(/coordinate pins/)
    expect(() =>
      createStableHierarchyLayout({
        baseline,
        controlledNodeKeys: [baseline.nodes[0].key]
      })
    ).toThrow(/coordinate pins/)
  })
  it('copies and caps baseline input, rejects stale identity and view', () => {
    const { baseline, snapshot } = initial()
    expect(Object.isFrozen(baseline.nodes[0])).toBe(true)
    const mutable = { nodes: baseline.nodes.map((n) => ({ ...n })) }
    const layout = createStableHierarchyLayout({ baseline: mutable })
    mutable.nodes[0].layer = 99
    layout.run(snapshot)
    expect(Math.max(...ranks(layout).values())).toBe(2)
    expect(() =>
      createStableHierarchyLayout({ baseline, maxNodes: 1 })
    ).toThrow(/budget/)
    expect(() =>
      createStableHierarchyLayout({ baseline, maxConstraints: 1 })
    ).toThrow(/budget/)
    expect(() =>
      createStableHierarchyLayout({
        baseline: { nodes: [{ ...baseline.nodes[0], id: 'missing' }] }
      }).run(snapshot)
    ).toThrow(/identity/)
    expect(() =>
      createStableHierarchyLayout({
        baseline: { ...baseline, view: { id: 'v', version: 1 } }
      }).run(snapshot)
    ).toThrow(/view/)
    expect(() =>
      createStableHierarchyLayout({
        baseline: { nodes: [baseline.nodes[0], baseline.nodes[0]] }
      })
    ).toThrow(/duplicate/)
    expect(() =>
      captureHierarchyBaseline(snapshot, {
        ranks: [],
        rootKeys: [],
        sinkKeys: [],
        pointNodeKeys: []
      })
    ).toThrow(/omit/)
  })
  it('keeps old defaults and remains deterministic under shuffled snapshot arrays', () => {
    const { snapshot, baseline } = initial()
    expect(createStableHierarchyLayout().run(snapshot)).toEqual(
      createConstrainedDagLayout().run(snapshot)
    )
    expect(createStableHierarchyLayout({ baseline }).run(snapshot)).toEqual(
      createStableHierarchyLayout({ baseline }).run({
        ...snapshot,
        nodes: [...snapshot.nodes].reverse(),
        edges: [...snapshot.edges].reverse()
      })
    )
  })
})
