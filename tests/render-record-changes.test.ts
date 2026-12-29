import { describe, expect, it } from 'vitest'
import {
  createViewport,
  DEFAULT_RENDER_THEME,
  freezeRenderSnapshot,
  mergeInteractionRenderState,
  resolveEdgeGeometries,
  resolveLabelStyle,
  type RenderEdge,
  type RenderLabel,
  type RenderNode
} from '@graphspotlight/renderer'
import {
  addEdgesOf,
  areFewChanges,
  createEdgeShaper,
  createRecordFilter,
  edgeEndPlaces,
  isZoomDependentEdge,
  prepareEdge,
  prepareLabel,
  prepareNode,
  raiseRecords,
  recordChanges,
  type RecordChanges,
  recordPlaces,
  rememberLabelTokens,
  replaceRecords,
  sameNodeBody
} from '@graphspotlight/renderer/internal'

const node = (key: string, x: number, radius = 10): RenderNode => ({
  id: key,
  key,
  position: { x, y: 0 },
  radius,
  size: { width: radius * 2, height: radius * 2 },
  label: undefined,
  data: undefined,
  attributes: {},
  needsLayout: false,
  style: { ...DEFAULT_RENDER_THEME.node, radius }
})
const edge = (key: string, source: RenderNode, target: RenderNode) =>
  ({
    id: key,
    key,
    sourceId: source.id,
    targetId: target.id,
    sourceKey: source.key,
    targetKey: target.key,
    sourcePoint: source.position,
    targetPoint: target.position,
    label: undefined,
    data: undefined,
    attributes: {},
    directed: true,
    style: DEFAULT_RENDER_THEME.edge
  }) satisfies RenderEdge
const label = (owner: RenderNode): RenderLabel => ({
  id: `node:${owner.key}:label`,
  ownerType: 'node',
  ownerId: owner.id,
  ownerKey: owner.key,
  text: owner.key,
  position: owner.position,
  style: DEFAULT_RENDER_THEME.label
})

function drawing() {
  const nodes = [node('a', 0), node('b', 100), node('c', 200)]
  const [a, b, c] = nodes
  return freezeRenderSnapshot({
    nodes,
    edges: [edge('ab', a, b), edge('bc', b, c), edge('bc2', b, c)],
    labels: nodes.map(label),
    theme: DEFAULT_RENDER_THEME,
    interaction: mergeInteractionRenderState(),
    viewport: createViewport({ width: 400, height: 300 })
  })
}

describe('render record changes', () => {
  it('replaces a few records and remembers which ones', () => {
    const { nodes, labels } = drawing()
    const moved = prepareNode(node('b', 150))
    const next = replaceRecords(nodes, new Map([[1, moved]]))
    const changes: RecordChanges<RenderNode> = recordChanges(next)
    expect(next.map(({ position }) => position.x)).toEqual([0, 150, 200])
    expect(changes.base).toBe(nodes)
    expect([...changes.changed]).toEqual([[1, moved]])
    expect(recordChanges(nodes)).toMatchObject({ base: nodes, raised: [] })
    // Undoing the only change gives the first array back.
    expect(replaceRecords(next, new Map([[1, nodes[1]]]))).toBe(nodes)

    const renamed = prepareLabel({ ...labels[2], text: 'C' })
    expect(Object.isFrozen(renamed)).toBe(true)
    expect(replaceRecords(labels, new Map([[2, renamed]]))[2].text).toBe('C')
    expect(recordPlaces(recordChanges(labels)).get('node:c:label')).toBe(2)
    expect(areFewChanges(256, 300)).toBe(true)
    expect(areFewChanges(257, 300)).toBe(false)
  })

  it('moves raised records to the end', () => {
    const { nodes } = drawing()
    const raised = raiseRecords(nodes, [2, 0])
    expect(raised.map(({ key }) => key)).toEqual(['b', 'c', 'a'])
    expect(recordChanges(raised)).toMatchObject({ base: nodes, raised: [2, 0] })
    expect(recordPlaces(recordChanges(raised)).get('c')).toBe(2)
    expect(() => replaceRecords(raised, new Map([[0, nodes[0]]]))).toThrow(
      /original order/
    )
  })

  it('finds the edges at a node', () => {
    const { nodes, edges } = drawing()
    const ends = edgeEndPlaces(recordChanges(edges), recordChanges(nodes))
    expect([...ends]).toEqual([0, 1, 1, 2, 1, 2])
    const found = new Set<number>()
    addEdgesOf([2], ends, nodes.length, found)
    expect([...found].sort()).toEqual([1, 2])
  })

  it('shapes single edges like all edges together', () => {
    const before = drawing()
    const [, b, c] = before.nodes
    const larger = prepareNode(node('c', 220, 30))
    expect(sameNodeBody(c, prepareNode(node('c', 220)))).toBe(true)
    expect(sameNodeBody(c, larger)).toBe(false)
    const snapshot = freezeRenderSnapshot({
      ...before,
      nodes: replaceRecords(before.nodes, new Map([[2, larger]])),
      edges: replaceRecords(
        before.edges,
        new Map([[1, prepareEdge(edge('bc', b, larger))]])
      )
    })
    const { edgeAt, endsAt, fans, shapeAt } = createEdgeShaper(snapshot)
    const all = resolveEdgeGeometries(snapshot)
    snapshot.edges.forEach((item, place) => {
      expect(edgeAt(place)).toBe(item)
      expect(shapeAt(place)).toEqual(all.get(item.key))
    })
    expect(endsAt(2).map((end) => end?.radius)).toEqual([10, 30])
    // Edges between the same two nodes share a fan.
    expect([0, 1, 2].map((place) => fans!.at(place))).toEqual([
      { index: 0, count: 1, centerable: false },
      { index: 0, count: 2, centerable: false },
      { index: 1, count: 2, centerable: false }
    ])
    expect([...fans!.order]).toEqual([1, 2])
    // Parallel edges bend by a fixed number of pixels.
    expect(isZoomDependentEdge(edgeAt(0), shapeAt(0).kind)).toBe(false)
    expect(isZoomDependentEdge(edgeAt(1), shapeAt(1).kind)).toBe(true)
  })

  it('reuses merged label styles of remembered tokens', () => {
    const baseStyle = rememberLabelTokens({ fontSize: 18 })
    const resolve = () =>
      resolveLabelStyle({ ownerType: 'node', ownerId: 'a', baseStyle })
    expect(resolve().fontSize).toBe(18)
    expect(resolve()).toBe(resolve())
  })
})

describe('createRecordFilter', () => {
  const prepared = (keys: string) =>
    freezeRenderSnapshot({
      nodes: [...keys].map((key, index) => node(key, index)),
      edges: [],
      labels: [],
      viewport: createViewport({ width: 100, height: 100 }),
      theme: DEFAULT_RENDER_THEME,
      interaction: mergeInteractionRenderState({})
    }).nodes
  const setup = () => {
    const tested: string[] = []
    const large = createRecordFilter<RenderNode>(({ key, radius }) => {
      tested.push(key)
      return radius > 10
    })
    return { tested, large }
  }

  it('matches a plain filter after random changes', () => {
    const { large } = setup()
    const base = prepared('abcdefghijklmnop')
    let seed = 7
    const random = (limit: number) =>
      (seed = (seed * 16_807) % 2_147_483_647) % limit
    let records = base
    for (let step = 0; step < 200; step++) {
      const place = random(base.length)
      const record = random(4)
        ? prepareNode(node(base[place].key, step, 5 + random(10)))
        : base[place]
      records = replaceRecords(records, new Map([[place, record]]))
      const first = random(base.length)
      const shown = random(2)
        ? raiseRecords(records, [...new Set([first, random(base.length)])])
        : records
      expect(large(shown)).toEqual(shown.filter(({ radius }) => radius > 10))
    }
  })

  it('tests only changed records again', () => {
    const { tested, large } = setup()
    const base = prepared('abcdefgh')
    large(base)
    expect(tested).toHaveLength(8)
    tested.length = 0
    const next = replaceRecords(
      base,
      new Map([[2, prepareNode(node('c', 2, 20))]])
    )
    expect(large(next)).toEqual([next[2]])
    expect(large(next)).toBe(large(next))
    expect(tested).toEqual(['c'])
  })

  it('searches arrays that can still change every time', () => {
    const { large } = setup()
    const nodes = [node('a', 0, 20)]
    expect(large(nodes)).toHaveLength(1)
    nodes.push(node('b', 1, 20))
    expect(large(nodes)).toHaveLength(2)
  })
})
