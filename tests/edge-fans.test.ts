import { describe, expect, it } from 'vitest'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type RenderEdge,
  type RenderNode
} from '@graphspotlight/renderer'
import {
  createEdgeShaper,
  edgeFansOf
} from '../packages/renderer/src/edge-geometry.js'
import {
  growIndexes,
  recordGrowth
} from '../packages/renderer/src/grown-records.js'
import { prepareRecords } from '../packages/renderer/src/immutable-snapshot.js'
import { replaceRecords } from '../packages/renderer/src/record-changes.js'

const COUNT = 60
const viewport = {
  center: { x: 0, y: 0 },
  zoom: 1,
  width: 800,
  height: 600,
  minZoom: 0.1,
  maxZoom: 10
}

function nodeAt(id: number): RenderNode {
  return {
    id,
    key: `n${id}`,
    position: { x: (id % 10) * 50, y: Math.floor(id / 10) * 50 },
    radius: 6,
    size: { width: 12, height: 12 },
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, visible: true }
  }
}

function edgeAt(
  id: number,
  [from, to]: readonly [number, number],
  route?: RenderEdge['route']
): RenderEdge {
  return {
    id,
    key: `e${id}`,
    source: from,
    target: to,
    sourceKey: `n${from}`,
    targetKey: `n${to}`,
    sourcePoint: nodeAt(from).position,
    targetPoint: nodeAt(to).position,
    directed: true,
    attributes: {},
    ...(route && { route }),
    style: { ...DEFAULT_RENDER_THEME.edge, visible: true }
  }
}

function frozen<T extends object>(records: readonly T[]): readonly T[] {
  prepareRecords(records)
  return records
}

const snapshotOf = (
  nodes: readonly RenderNode[],
  edges: readonly RenderEdge[]
) => ({
  nodes,
  edges,
  labels: [],
  theme: DEFAULT_RENDER_THEME,
  interaction: DEFAULT_INTERACTION_RENDER_STATE,
  viewport
})

function shapesOf(nodes: readonly RenderNode[], edges: readonly RenderEdge[]) {
  const { shapeAt } = createEdgeShaper(snapshotOf(nodes, edges))
  return edges.map((_, place) => shapeAt(place))
}

function start(ends: readonly (readonly [number, number])[]) {
  const nodes = frozen(Array.from({ length: COUNT }, (_, id) => nodeAt(id)))
  const edges = frozen(ends.map((both, id) => edgeAt(id, both)))
  shapesOf(nodes, edges)
  return { nodes, edges }
}

function grow(
  { nodes, edges }: ReturnType<typeof start>,
  ends: readonly (readonly [number, number])[],
  newNodes = 0
) {
  const after = {
    nodes: frozen([
      ...nodes,
      ...Array.from({ length: newNodes }, (_, i) => nodeAt(nodes.length + i))
    ]),
    edges: frozen([
      ...edges,
      ...ends.map((both, i) => edgeAt(edges.length + i, both))
    ])
  }
  recordGrowth(nodes, after.nodes)
  recordGrowth(edges, after.edges)
  growIndexes({ nodes, edges }, after)
  return after
}

describe('parallel edges in a growing graph', () => {
  it.each([
    ['beside no other', [[5, 6]], 0],
    ['beside an old one', [[0, 1]], 0],
    ['beside an old one, the other way', [[2, 1]], 0],
    [
      'beside another new one',
      [
        [60, 3],
        [3, 60]
      ],
      1
    ],
    ['at a pair that has two', [[7, 8]], 0],
    ['from a node to itself', [[4, 4]], 0]
  ] as const)('places new edges %s', (_, ends, newNodes) => {
    const before = start([
      [0, 1],
      [1, 2],
      [7, 8],
      [8, 7],
      [4, 4]
    ])
    const { nodes, edges } = grow(before, ends, newNodes)
    expect(shapesOf(nodes, edges)).toEqual(shapesOf([...nodes], [...edges]))
  })

  it('keeps what it knows while no new edge has a neighbor', () => {
    let graph = start([
      [0, 1],
      [1, 0]
    ])
    const known = edgeFansOf(graph)
    expect(known).not.toBeNull()
    graph = grow(graph, [[60, 1]], 1)
    graph = grow(graph, [[61, 60]], 1)
    expect(edgeFansOf(graph)).toBe(known)
  })

  it('looks again after an edge between others got a route', () => {
    const { nodes, edges } = start([
      [0, 1],
      [0, 1],
      [1, 0],
      [2, 3]
    ])
    const routed = replaceRecords(
      edges,
      new Map([
        [
          1,
          edgeAt(
            1,
            [0, 1],
            [
              { x: 0, y: 0 },
              { x: 20, y: 40 },
              { x: 50, y: 0 }
            ]
          )
        ]
      ])
    )
    const after = grow({ nodes, edges: routed }, [[5, 6]])
    expect(shapesOf(after.nodes, after.edges)).toEqual(
      shapesOf([...after.nodes], [...after.edges])
    )
  })

  it('finds the same as a new graph after many steps', () => {
    let seed = 7
    const random = (limit: number) =>
      (seed = (seed * 16_807) % 2_147_483_647) % limit
    let graph = start(
      Array.from({ length: 80 }, () => [random(COUNT), random(COUNT)] as const)
    )
    for (let step = 0; step < 60; step++) {
      const count = graph.nodes.length + 1
      graph = grow(
        graph,
        Array.from(
          { length: random(4) },
          () => [random(count), random(count)] as const
        ),
        1
      )
      expect(shapesOf(graph.nodes, graph.edges)).toEqual(
        shapesOf([...graph.nodes], [...graph.edges])
      )
    }
  })
})

describe('a fan of many edges', () => {
  const fan = (count: number) =>
    shapesOf(
      Array.from({ length: 6 }, (_, id) => nodeAt(id)),
      Array.from({ length: count }, (_, id) => edgeAt(id, [0, 5]))
    )
  /** How far the middle of the outermost edge is from the straight line. */
  const reach = (count: number) =>
    Math.max(
      ...fan(count).map((shape) =>
        shape.kind === 'quadratic' ? Math.abs(shape.control.y - 300) / 2 : 0
      )
    )

  it('gets no wider than half its length', () => {
    const length = 250
    for (const count of [6, 12, 40, 200])
      expect(2 * reach(count)).toBeLessThanOrEqual(length / 2)
    expect(reach(200)).toBeCloseTo(length / 4)
  })

  it('keeps the full room for up to five edges', () => {
    // 44 px from one control point to the next, and the curve reaches half.
    for (const count of [2, 3, 4, 5])
      expect(reach(count)).toBeCloseTo((44 * (count - 1)) / 4)
  })
})
