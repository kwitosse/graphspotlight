import { describe, expect, it } from 'vitest'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import { createElkLayout } from '@graphspotlight/layout-elk'
import {
  createHierarchicalLayout,
  createTreeLayout,
  type LayoutGeometrySnapshot,
  type LayoutResult,
  type TreeLayoutDirection
} from '@graphspotlight/layouts'
import ELK from 'elkjs/lib/elk.bundled.js'
import {
  cardPadding,
  cards,
  connections,
  createPackingLayout
} from '../examples/vanilla/subtree-packing/src/recipe.js'

const padding = {
  top: cardPadding,
  right: cardPadding,
  bottom: cardPadding,
  left: cardPadding
}
const extraCards = [
  { id: 'aa', width: 72, height: 118 },
  { id: 'x', width: 85, height: 40 },
  { id: 'xa', width: 98, height: 46 }
]

function fixture(extended = false) {
  const bodies = extended ? [...cards, ...extraCards] : cards
  const graph = createGraphStore({
    nodes: bodies.map(({ id }) => ({ id })),
    edges: extended
      ? [
          ...connections,
          { id: 'aa', source: 'root', target: 'aa' },
          { id: 'xa', source: 'x', target: 'xa' }
        ]
      : connections
  }).snapshot()
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: graph.version,
      styleRevision: 0,
      metricsRevision: 1
    },
    nodes: graph.nodes.map(({ id, key }, index) => {
      const { width, height } = bodies[index]
      return {
        id,
        key,
        size: { width, height },
        padding:
          extended && index % 2 ? { ...padding, top: 8, right: 6 } : padding
      }
    }),
    labels: []
  }
  return { graph, geometry }
}

function narrowFixtures(rightPaddings: readonly number[]) {
  const graph = createGraphStore({
    nodes: rightPaddings.map((_, index) => ({ id: String(index) }))
  }).snapshot()
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: graph.version,
      styleRevision: 0,
      metricsRevision: 1
    },
    nodes: graph.nodes.map(({ id, key }, index) => ({
      id,
      key,
      size: { width: 0.25, height: 10 },
      padding: { left: 0, right: rightPaddings[index], top: 0, bottom: 0 }
    })),
    labels: []
  }
  return { graph, geometry }
}

function positions(result: LayoutResult) {
  return Object.fromEntries(
    result.positions.map(({ key, position }) => [key, position])
  )
}

function fractionalFootprints(widths: readonly number[]) {
  const { graph, geometry } = narrowFixtures(widths.map(() => 0.6))
  return {
    graph,
    geometry: {
      ...geometry,
      nodes: geometry.nodes.map((node, index) => ({
        ...node,
        size: { ...node.size, width: widths[index] },
        padding: { ...node.padding, left: 0.2 }
      }))
    }
  }
}

function paddedBoxes(result: LayoutResult, geometry: LayoutGeometrySnapshot) {
  const centers = positions(result)
  return Object.fromEntries(
    geometry.nodes.map(({ key, size, padding }) => {
      const { x, y } = centers[key]
      return [
        key,
        {
          left: x - size.width / 2 - padding.left,
          right: x + size.width / 2 + padding.right,
          top: y - size.height / 2 - padding.top,
          bottom: y + size.height / 2 + padding.bottom
        }
      ]
    })
  )
}

function expectGaps(result: LayoutResult, geometry: LayoutGeometrySnapshot) {
  const boxes = Object.values(paddedBoxes(result, geometry))
  for (const [index, a] of boxes.entries())
    for (const b of boxes.slice(index + 1))
      expect(
        Math.max(
          b.left - a.right,
          a.left - b.right,
          b.top - a.bottom,
          a.top - b.bottom
        )
      ).toBeGreaterThanOrEqual(24)
}

function expectClearEdges(
  graph: GraphSnapshot,
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot
) {
  const points = positions(result)
  const boxes = paddedBoxes(result, geometry)
  for (const { sourceKey, targetKey } of graph.edges) {
    const start = points[sourceKey]
    const end = points[targetKey]
    const dx = end.x - start.x
    const dy = end.y - start.y
    for (const [key, box] of Object.entries(boxes)) {
      if (key === sourceKey || key === targetKey) continue
      const entry = Math.max(0, (box.top - start.y) / dy)
      const exit = Math.min(1, (box.bottom - start.y) / dy)
      if (entry > exit) continue
      const x1 = start.x + entry * dx
      const x2 = start.x + exit * dx
      expect(
        Math.max(x1, x2) < box.left || Math.min(x1, x2) > box.right,
        `${sourceKey} → ${targetKey} through ${key}`
      ).toBe(true)
    }
  }
}

describe('compact subtree packing', () => {
  it('compares Hierarchical and ELK on the same padded card bounds', async () => {
    const { graph, geometry } = fixture()
    const spacing = {
      direction: 'TB',
      nodeSpacing: 24,
      rankSpacing: 54
    } as const
    const comparisons = [
      {
        layout: createHierarchicalLayout(spacing),
        width: 918.5,
        ordered: false
      },
      {
        layout: createElkLayout({
          ...spacing,
          elk: new ELK(),
          modelOrder: 'nodes-and-edges'
        }),
        width: 907.5,
        ordered: true
      }
    ]
    for (const { layout, width, ordered } of comparisons) {
      const result = await layout.run(graph, { geometry })
      const boxes = Object.values(paddedBoxes(result, geometry))
      expect(
        Math.max(...boxes.map(({ right }) => right)) -
          Math.min(...boxes.map(({ left }) => left))
      ).toBeCloseTo(width)
      expect(
        Math.max(...boxes.map(({ bottom }) => bottom)) -
          Math.min(...boxes.map(({ top }) => top))
      ).toBeCloseTo(410)
      const points = positions(result)
      expect(
        [
          ['a', 'b'],
          ['a1', 'a2', 'a3'],
          ['b1a', 'b1b', 'b1c']
        ].every((row) =>
          row
            .slice(1)
            .every((key, index) => points[row[index]].x < points[key].x)
        )
      ).toBe(ordered)
    }
  })

  it('reduces measured area on the story fixture with clear straight edges', () => {
    const { graph, geometry } = fixture()
    const before = createTreeLayout({ nodeGap: 24, levelGap: 54 }).run(graph, {
      geometry
    })
    expect(createPackingLayout().run(graph, { geometry })).toEqual(before)
    const after = createPackingLayout('compact').run(graph, { geometry })
    expect(before.bounds!.width).toBeCloseTo(1141)
    expect(after.bounds!.width).toBeCloseTo(916)
    expect(after.bounds!.height).toBe(before.bounds!.height)
    expect(after.bounds!.width * after.bounds!.height).toBeLessThan(
      0.81 * before.bounds!.width * before.bounds!.height
    )
    expect(after.provenance).toEqual(geometry.provenance)
    for (const result of [before, after]) {
      expectGaps(result, geometry)
      expectClearEdges(graph, result, geometry)
    }
  })

  it.each<TreeLayoutDirection>(['TB', 'BT', 'LR', 'RL'])(
    'preserves ordered ranks in %s after inserting a sibling and a separate tree',
    (direction) => {
      const { graph, geometry } = fixture(true)
      const layout = createTreeLayout({
        direction,
        subtreePacking: 'compact',
        nodeGap: 24,
        levelGap: 54,
        componentGap: 60
      })
      const result = layout.run(graph, { geometry })
      const reordered = layout.run(
        {
          ...graph,
          nodes: [...graph.nodes].reverse(),
          edges: [...graph.edges].reverse()
        },
        { geometry: { ...geometry, nodes: [...geometry.nodes].reverse() } }
      )
      expect(positions(reordered)).toEqual(positions(result))
      expect(reordered.bounds).toEqual(result.bounds)
      expect(layout.getDiagnostics()!.rootKeys).toEqual(['root', 'x'])
      const boxes = paddedBoxes(result, geometry)
      const horizontal = direction === 'LR' || direction === 'RL'
      const [leading, trailing] = horizontal
        ? (['top', 'bottom'] as const)
        : (['left', 'right'] as const)
      for (const row of [
        ['a', 'aa', 'b'],
        ['a1', 'a2', 'a3', 'b1'],
        ['a2-note', 'b1a', 'b1b', 'b1c']
      ])
        for (let index = 1; index < row.length; index++)
          expect(
            boxes[row[index]][leading] - boxes[row[index - 1]][trailing]
          ).toBeGreaterThanOrEqual(24)
      const forward = direction === 'TB' || direction === 'LR'
      const [start, end] = horizontal
        ? (['left', 'right'] as const)
        : (['top', 'bottom'] as const)
      for (const { sourceKey, targetKey } of graph.edges) {
        const parent = boxes[sourceKey]
        const child = boxes[targetKey]
        expect(
          forward ? child[start] - parent[end] : parent[start] - child[end]
        ).toBeGreaterThanOrEqual(54)
      }
      const [main, other] = [cards.map(({ id }) => id), ['x', 'xa']].map(
        (keys) => ({
          left: Math.min(...keys.map((key) => boxes[key].left)),
          right: Math.max(...keys.map((key) => boxes[key].right)),
          top: Math.min(...keys.map((key) => boxes[key].top)),
          bottom: Math.max(...keys.map((key) => boxes[key].bottom))
        })
      )
      expect(
        Math.max(
          other.left - main.right,
          main.left - other.right,
          other.top - main.bottom,
          main.top - other.bottom
        )
      ).toBeGreaterThanOrEqual(60)
      expectGaps(result, geometry)
    }
  )

  it('keeps nonempty bounds at least one world unit wide for degenerate bodies', () => {
    const graph = createGraphStore({ nodes: [{ id: 'root' }] }).snapshot()
    const { key, id } = graph.nodes[0]
    const layout = createTreeLayout({ subtreePacking: 'compact' })
    expect(layout.run(graph).bounds).toMatchObject({
      minX: -0.5,
      maxX: 0.5,
      width: 1
    })
    expect(layout.run(createGraphStore().snapshot()).bounds).toBeNull()
    const geometry = {
      ...fixture().geometry,
      provenance: {
        graphVersion: graph.version,
        styleRevision: 0,
        metricsRevision: 1
      },
      nodes: [
        {
          id,
          key,
          size: { width: 0.25, height: 8 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }
      ]
    }
    expect(layout.run(graph, { geometry }).bounds).toMatchObject({
      width: 1,
      height: 8
    })
    expect(createTreeLayout().run(graph, { geometry }).bounds!.width).toBe(0.25)
  })

  it.each([
    { originX: 0, rightPadding: 0.3 },
    { originX: 600_000_000, rightPadding: 0.1 }
  ])(
    'reserves exactly one unit with right padding $rightPadding at origin $originX',
    ({ originX, rightPadding }) => {
      const { graph, geometry } = narrowFixtures([rightPadding])
      const origin = { x: originX, y: 0 }
      const result = createTreeLayout({
        origin,
        subtreePacking: 'compact'
      }).run(graph, { geometry })
      expect(positions(result)['0']).toEqual(origin)
      const minX = origin.x - (1 - rightPadding) / 2
      expect(result.bounds).toEqual({
        minX,
        maxX: minX + 1,
        width: 1,
        minY: -5,
        maxY: 5,
        height: 10
      })
    }
  )

  it.each([
    { originX: 4.2, width: 0.2 },
    { originX: 600_000_000, width: 0.2 },
    { originX: 40_000.2, width: 0.20000000000000018 }
  ])(
    'retains the fractional footprint of $width at x = $originX',
    ({ originX, width }) => {
      const { graph, geometry } = fractionalFootprints([width])
      const result = createTreeLayout({
        origin: { x: originX, y: 0 },
        subtreePacking: 'compact'
      }).run(graph, { geometry })
      const { minX, maxX, width: worldWidth } = result.bounds!
      expect(worldWidth).toBeGreaterThanOrEqual(Math.max(1, width + 0.2 + 0.6))
      expect(worldWidth).toBe(maxX - minX)
    }
  )

  it.each<TreeLayoutDirection>(['TB', 'BT', 'LR', 'RL'])(
    'reserves widths just below, at and above one in %s',
    (direction) => {
      for (const x of [-600_000_000, -4.2, 4.2, 600_000_000]) {
        for (const width of [0.2 - Number.EPSILON, 0.2, 0.2 + Number.EPSILON]) {
          const { graph, geometry } = fractionalFootprints([width])
          const result = createTreeLayout({
            origin: { x, y: 0 },
            direction,
            subtreePacking: 'compact'
          }).run(graph, { geometry })
          const { minX, maxX, width: worldWidth } = result.bounds!
          expect(
            worldWidth,
            `x=${x}, body width=${width}`
          ).toBeGreaterThanOrEqual(Math.max(1, width + 0.2 + 0.6))
          expect(worldWidth).toBe(maxX - minX)
        }
      }
    }
  )

  it.each([0, 5])(
    'uses the same world footprints when packing with gap %s',
    (componentGap) => {
      const widths = [0.2, 0.20000000000000018]
      const { graph, geometry } = fractionalFootprints(widths)
      const origin = { x: 600_000_000, y: 0 }
      const forest = createTreeLayout({
        origin,
        subtreePacking: 'compact',
        componentGap
      }).run(graph, { geometry })
      const [first, second] = widths.map((width, index) => {
        const { graph, geometry } = fractionalFootprints([width])
        return createTreeLayout({
          origin: forest.positions[index].position,
          subtreePacking: 'compact'
        }).run(graph, { geometry }).bounds!
      })
      expect(second.minX - first.maxX).toBeGreaterThanOrEqual(componentGap)
      expect(second.minX - first.maxX).toBeCloseTo(componentGap)
      expect(forest.bounds).toMatchObject({
        minX: first.minX,
        maxX: second.maxX,
        width: second.maxX - first.minX
      })
    }
  )

  it('rejects a compact forest that needs a position beyond the supported coordinate boundary', () => {
    const { graph, geometry } = fractionalFootprints([0.2, 0.20000000000000018])
    const layout = createTreeLayout({
      origin: { x: 1_000_000_000, y: 0 },
      subtreePacking: 'compact',
      componentGap: 5
    })
    expect(() => layout.run(graph, { geometry })).toThrow(
      'within one billion world units'
    )
  })

  it.each([0, 5])(
    'packs fractional padding at a large origin with gap %s',
    (componentGap) => {
      const { graph, geometry } = narrowFixtures([0.1, 0.3])
      const result = createTreeLayout({
        origin: { x: 600_000_000, y: 0 },
        subtreePacking: 'compact',
        componentGap
      }).run(graph, { geometry })
      const [first, second] = result.positions
      const firstRight = first.position.x + 0.55
      const secondLeft = second.position.x - 0.35
      expect(secondLeft - firstRight).toBeGreaterThanOrEqual(componentGap)
      expect(secondLeft - firstRight).toBeCloseTo(componentGap)
      const minX = first.position.x - 0.45
      const maxX = second.position.x + 0.65
      expect(result.bounds).toMatchObject({ minX, maxX, width: maxX - minX })
    }
  )

  describe.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'compact forest in %s',
    (direction) => {
      it.each([0, 5])(
        'separates reserved widths with componentGap %s',
        (componentGap) => {
          const graph = createGraphStore({
            nodes: [{ id: 'a' }, { id: 'b' }]
          }).snapshot()
          const noPadding = { top: 0, right: 0, bottom: 0, left: 0 }
          const narrow = {
            size: { width: 0.25, height: 10 },
            padding: noPadding
          }
          const paddedNarrow = {
            ...narrow,
            padding: { ...noPadding, left: 0.125, right: 0.25 }
          }
          const wide = {
            size: { width: 3.5, height: 14 },
            padding: { top: 2, right: 1, bottom: 3, left: 0 }
          }
          const layout = createTreeLayout({
            direction,
            componentGap,
            subtreePacking: 'compact'
          })

          for (const [bodies, reservedWidths] of [
            [
              [narrow, narrow],
              [1, 1]
            ],
            [
              [paddedNarrow, wide],
              [0.625, 3.5]
            ]
          ] as const) {
            const geometry: LayoutGeometrySnapshot = {
              units: 'world',
              provenance: {
                graphVersion: graph.version,
                styleRevision: 0,
                metricsRevision: 1
              },
              nodes: graph.nodes.map(({ id, key }, index) => ({
                id,
                key,
                ...bodies[index]
              })),
              labels: []
            }
            const result = layout.run(graph, { geometry })
            const { a, b } = paddedBoxes(result, {
              ...geometry,
              nodes: geometry.nodes.map((node, index) => ({
                ...node,
                size: { ...node.size, width: reservedWidths[index] }
              }))
            })
            expect(b.left - a.right).toBeGreaterThanOrEqual(componentGap)
            expect(b.left - a.right).toBeCloseTo(componentGap)
            const minY = Math.min(a.top, b.top)
            const maxY = Math.max(a.bottom, b.bottom)
            expect(result.bounds).toEqual({
              minX: a.left,
              maxX: b.right,
              width: b.right - a.left,
              minY,
              maxY,
              height: maxY - minY
            })
            expect(result.provenance).toEqual(geometry.provenance)
          }
        }
      )
    }
  )

  it('rejects DAGs, cycles and unsupported options through the existing tree contract', () => {
    const { graph } = fixture()
    const layout = createPackingLayout('compact')
    const makeGraph = (source: string, target: string) =>
      createGraphStore({
        nodes: graph.nodes.map(({ id }) => ({ id })),
        edges: [...connections, { id: 'bad-edge', source, target }]
      }).snapshot()
    expect(() => layout.run(makeGraph('a', 'b1'))).toThrow('multiple parents')
    expect(() => layout.run(makeGraph('a1', 'root'))).toThrow('cycle')
    expect(layout.getDiagnostics()).toBeNull()
    expect(() =>
      createTreeLayout({ subtreePacking: 'compact', mode: 'spanning' })
    ).toThrow('strict tree mode')
    expect(() =>
      createTreeLayout({ subtreePacking: 'anything' as never })
    ).toThrow('subtreePacking')
  })
})
