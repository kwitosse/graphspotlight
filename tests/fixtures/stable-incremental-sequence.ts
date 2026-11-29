import {
  createGraphStore,
  type GraphId,
  type Point,
  type RawEdge,
  type RawNode
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createStableIncrementalLayout,
  type LayoutNodePosition
} from '@graphspotlight/layouts'

const initial: RawNode[] = [
  { id: 'anchor', position: { x: -0, y: 0 } },
  { id: 2, position: { x: 310, y: 90 } },
  { id: 'ten', position: { x: -120, y: 270 } },
  { id: '', position: { x: -250, y: -130 } }
]
const initialEdges: RawEdge[] = [
  { id: 'a2', source: 'anchor', target: 2 },
  { id: 'at', source: 'anchor', target: 'ten' },
  { id: 'ae', source: 'anchor', target: '' },
  { id: 'cycle0', source: 2, target: 'ten' },
  { id: 'cycle1', source: 'ten', target: '' },
  { id: 'cycle2', source: '', target: 2 }
]
const batches: { nodes: RawNode[]; edges: RawEdge[] }[] = [
  {
    nodes: [{ id: 'new-a' }, { id: 7 }, { id: 'new-c' }],
    edges: [
      { id: 'aa', source: 'anchor', target: 'new-a' },
      { id: 'a7', source: 'new-a', target: 7 },
      { id: '7c', source: 7, target: 'new-c' },
      { id: 'ca', source: 'new-c', target: 'new-a' }
    ]
  },
  {
    nodes: [{ id: 'new-d' }, { id: 9 }],
    edges: [
      { id: 'cd', source: 'new-c', target: 'new-d' },
      { id: 'd9', source: 'new-d', target: 9 },
      { id: '9c', source: 9, target: 'new-c' }
    ]
  },
  {
    nodes: [{ id: 'new-f' }],
    edges: [
      { id: '9f', source: 9, target: 'new-f' },
      { id: 'f7', source: 'new-f', target: 7 }
    ]
  }
]
const angularDelta = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const bearing = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
function cyclicOrder(points: Map<GraphId, Point>) {
  const center = points.get('anchor')!
  const ids: GraphId[] = [2, 'ten', '']
  ids.sort(
    (a, b) => bearing(center, points.get(a)!) - bearing(center, points.get(b)!)
  )
  const pivot = ids.indexOf(2)
  return [...ids.slice(pivot), ...ids.slice(0, pivot)]
}
export async function stableSequence(
  shuffle: boolean | number,
  retained: boolean
) {
  let random = typeof shuffle === 'number' ? shuffle : 1
  const permute = <T>(list: readonly T[]) => {
    const result = [...list]
    if (typeof shuffle !== 'number') return shuffle ? result.reverse() : result
    for (let i = result.length - 1; i > 0; i--) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      const j = random % (i + 1)
      ;[result[i], result[j]] = [result[j], result[i]]
    }
    return result
  }
  const engine = createGraphEngine({
    store: createGraphStore({
      nodes: permute(initial),
      edges: permute(initialEdges)
    })
  })
  const first = new Map(
    engine.snapshot().nodes.map((n) => [n.id, { ...n.position! }])
  )
  const baselines = new Map<string, LayoutNodePosition>(
    engine
      .snapshot()
      .nodes.map((n) => [
        n.key,
        { id: n.id, key: n.key, position: { ...n.position! } }
      ])
  )
  const evidence = []
  for (const batch of batches) {
    const before = engine.snapshot(),
      old = new Map(before.nodes.map((n) => [n.id, n.position!]))
    engine.store.applyBatch([
      ...permute(batch.nodes).map((node) => ({
        type: 'add-node' as const,
        node
      })),
      ...permute(batch.edges).map((edge) => ({
        type: 'add-edge' as const,
        edge
      }))
    ])
    const view = engine.viewSnapshot()
    const layout = createStableIncrementalLayout({
      iterations: 24,
      stabilityStrength: 0.5,
      movableNodeKeys: view.nodes.map((n) => n.key),
      fixedNodeKeys: ['anchor'],
      maxDisplacement: 12,
      ...(retained
        ? { baseline: { positions: [...baselines.values()], view: view.view } }
        : {})
    })
    await engine.startLayout(layout, { fitToView: false }).finished
    const after = engine.snapshot(),
      now = new Map(after.nodes.map((n) => [n.id, n.position!]))
    let maxBearingChange = 0
    for (const edge of before.edges)
      maxBearingChange = Math.max(
        maxBearingChange,
        angularDelta(
          bearing(old.get(edge.source)!, old.get(edge.target)!),
          bearing(now.get(edge.source)!, now.get(edge.target)!)
        )
      )
    const maxOriginalDisplacement = Math.max(
      ...initial
        .filter((n) => n.id !== 'anchor')
        .map((n) =>
          Math.hypot(
            now.get(n.id!)!.x - first.get(n.id!)!.x,
            now.get(n.id!)!.y - first.get(n.id!)!.y
          )
        )
    )
    evidence.push({
      displacement: layout.getReport().displacement,
      maxOriginalDisplacement,
      maxBearingChange,
      cyclicOrder: cyclicOrder(now),
      budgetEnded: layout.getReport().budgetEnded
    })
    for (const node of after.nodes)
      if (!baselines.has(node.key))
        baselines.set(node.key, {
          id: node.id,
          key: node.key,
          position: { ...node.position! }
        })
    layout.dispose()
  }
  const final = engine
    .snapshot()
    .nodes.map((n) => ({ id: n.id, position: n.position }))
    .sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))
  engine.destroy()
  return { final, evidence }
}

export function orientationAlternatives() {
  const source = [
    { x: 0, y: 0 },
    { x: 120, y: 0 },
    { x: 20, y: 90 }
  ]
  const candidate = source.map((p, i) =>
    i === 2 ? { x: p.x + 12, y: p.y + 3 } : { ...p }
  )
  const mean = (list: readonly Point[]) => ({
    x: list.reduce((sum, p) => sum + p.x / list.length, 0),
    y: list.reduce((sum, p) => sum + p.y / list.length, 0)
  })
  const a = mean(source),
    b = mean(candidate)
  const translated = candidate.map((p) => ({
    x: p.x + a.x - b.x,
    y: p.y + a.y - b.y
  }))
  let dot = 0,
    cross = 0
  for (let i = 0; i < source.length; i++) {
    const px = candidate[i].x - b.x,
      py = candidate[i].y - b.y,
      qx = source[i].x - a.x,
      qy = source[i].y - a.y
    dot += px * qx + py * qy
    cross += px * qy - py * qx
  }
  const angle = Math.atan2(cross, dot)
  const rigid = candidate.map((p) => ({
    x: a.x + Math.cos(angle) * (p.x - b.x) - Math.sin(angle) * (p.y - b.y),
    y: a.y + Math.sin(angle) * (p.x - b.x) + Math.cos(angle) * (p.y - b.y)
  }))
  const pinDrift = (list: Point[]) =>
    Math.max(
      ...list
        .slice(0, 2)
        .map((p, i) => Math.hypot(p.x - source[i].x, p.y - source[i].y))
    )
  return {
    none: pinDrift(candidate),
    translation: pinDrift(translated),
    rigid: pinDrift(rigid),
    rigidAngle: angle
  }
}
