import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  GraphError,
  type RawGraph
} from '@graphspotlight/core'
import {
  createCollapsedGraph,
  createCollapseState,
  createGraphPositionMemory
} from '@graphspotlight/engine'

describe('graph position memory', () => {
  it('restores hidden nodes and leaves surrounding nodes fixed', () => {
    const memory = createGraphPositionMemory()
    memory.capture(
      createGraphStore({
        nodes: [
          { id: 'a', position: { x: 10, y: 20 } },
          { id: 'b', position: { x: 80, y: 40 } },
          { id: 'c', position: { x: 160, y: 60 } }
        ]
      }).snapshot()
    )

    expect(
      memory.prepare({ nodes: [{ id: 'a' }, { id: 'c' }] }).nodes
    ).toMatchObject([
      { id: 'a', position: { x: 10, y: 20 } },
      { id: 'c', position: { x: 160, y: 60 } }
    ])
    expect(
      memory.prepare({ nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }).nodes
    ).toMatchObject([
      { id: 'a', position: { x: 10, y: 20 } },
      { id: 'b', position: { x: 80, y: 40 } },
      { id: 'c', position: { x: 160, y: 60 } }
    ])
  })

  it('places new nodes deterministically near positioned neighbors', () => {
    const graph: RawGraph = {
      nodes: [{ id: 'anchor' }, { id: 'new' }],
      edges: [{ source: 'anchor', target: 'new' }]
    }
    const first = createGraphPositionMemory({ newNodeDistance: 40 })
    const second = createGraphPositionMemory({ newNodeDistance: 40 })
    const seed = createGraphStore({
      nodes: [{ id: 'anchor', position: { x: 100, y: 100 } }]
    }).snapshot()
    first.capture(seed)
    second.capture(seed)

    const firstPosition = first.prepare(graph).nodes[1].position!
    const secondPosition = second.prepare(graph).nodes[1].position!

    expect(firstPosition).toEqual(secondPosition)
    expect(
      Math.hypot(firstPosition.x - 100, firstPosition.y - 100)
    ).toBeCloseTo(40)
  })

  it('keeps new nodes apart from each other and from existing nodes', () => {
    const memory = createGraphPositionMemory()
    memory.capture(
      createGraphStore({
        nodes: [
          { id: 'hub', position: { x: 0, y: 0 } },
          { id: 'near', position: { x: 72, y: 0 } }
        ]
      }).snapshot()
    )
    const ids = Array.from({ length: 30 }, (_, index) => `device-${index}`)
    const { nodes } = memory.prepare({
      nodes: [
        { id: 'hub' },
        { id: 'near' },
        ...ids.map((id) => ({ id })),
        { id: 'alone' }
      ],
      edges: ids.map((id) => ({ id, source: 'hub', target: id }))
    })
    const points = nodes.map(({ position }) => position!)
    points.forEach((point, index) => {
      for (const other of points.slice(index + 1))
        expect(
          Math.hypot(point.x - other.x, point.y - other.y)
        ).toBeGreaterThanOrEqual(64)
    })
    expect(points.slice(0, 2)).toEqual([
      { x: 0, y: 0 },
      { x: 72, y: 0 }
    ])
  })

  describe('with nodes that have their own size', () => {
    const card = (id: string, width = 160, height = 40) => ({
      id,
      attributes: { 'graphora:nodeSize': { width, height } }
    })
    const overlapping = (graph: RawGraph) => {
      const found: string[] = []
      const boxes = graph.nodes.map(({ id, position, attributes }) => ({
        id,
        ...position!,
        ...(attributes!['graphora:nodeSize'] as {
          width: number
          height: number
        })
      }))
      boxes.forEach((a, index) => {
        for (const b of boxes.slice(index + 1))
          if (
            Math.abs(a.x - b.x) < (a.width + b.width) / 2 &&
            Math.abs(a.y - b.y) < (a.height + b.height) / 2
          )
            found.push(`${a.id} on ${b.id}`)
      })
      return found
    }
    const grid = Array.from({ length: 25 }, (_, index) => ({
      ...card(`card-${index}`),
      position: { x: (index % 5) * 200, y: Math.floor(index / 5) * 90 }
    }))
    const remembering = () => {
      const memory = createGraphPositionMemory()
      memory.capture(createGraphStore({ nodes: grid }).snapshot())
      return memory
    }
    const withNew = (count: number, anchor: (index: number) => number) => {
      const added = Array.from({ length: count }, (_, index) => ({
        node: card(`new-${index}`, 160, index % 3 === 2 ? 120 : 40),
        source: `card-${anchor(index)}`
      }))
      return {
        nodes: [
          ...grid.map(({ id, attributes }) => ({ id, attributes })),
          ...added.map(({ node }) => node)
        ],
        edges: added.map(({ node, source }) => ({ source, target: node.id }))
      }
    }

    it('puts one new card on a free spot beside its neighbor', () => {
      for (let anchor = 0; anchor < grid.length; anchor += 1) {
        const { nodes } = remembering().prepare(withNew(1, () => anchor))
        expect(overlapping({ nodes })).toEqual([])
        const from = grid[anchor]!.position
        const { x, y } = nodes.at(-1)!.position!
        expect(Math.hypot(x - from.x, y - from.y)).toBeLessThan(600)
      }
    })

    it('puts many new cards beside each other and moves no other', () => {
      const graph = withNew(60, (index) => (index % 2 ? 12 : index % 25))
      const { nodes } = remembering().prepare(graph)
      expect(overlapping({ nodes })).toEqual([])
      expect(nodes.slice(0, 25)).toEqual(grid)
      expect(remembering().prepare(graph).nodes).toEqual(nodes)
    })

    it('finds room outside a node that covers everything', () => {
      const memory = createGraphPositionMemory()
      const huge = { ...card('huge', 1e6, 1e6), position: { x: 0, y: 0 } }
      const { nodes } = memory.prepare({
        nodes: [huge, card('linked'), card('alone')],
        edges: [{ source: 'huge', target: 'linked' }]
      })
      expect(overlapping({ nodes })).toEqual([])
    })
  })

  it('uses normalized IDs, controlled positions, clear, and immutable input', () => {
    const memory = createGraphPositionMemory()
    memory.capture(
      createGraphStore({
        nodes: [{ id: 7, position: { x: 1, y: 2 } }]
      }).snapshot()
    )
    const source: RawGraph = {
      nodes: [{ id: '7' }, { id: 'fixed', position: { x: 9, y: 8 } }]
    }
    const before = structuredClone(source)
    const prepared = memory.prepare(source)

    expect(prepared.nodes).toMatchObject([
      { id: '7', position: { x: 1, y: 2 } },
      { id: 'fixed', position: { x: 9, y: 8 } }
    ])
    expect(source).toEqual(before)
    memory.clear()
    expect(memory.size).toBe(0)
    expect(
      memory.prepare({ nodes: [{ id: '7' }] }).nodes[0].position
    ).not.toEqual({
      x: 1,
      y: 2
    })
  })

  it('does not hide invalid controlled coordinates from core validation', () => {
    const invalid = {
      nodes: [{ id: 'bad', position: { x: Number.NaN, y: 0 } }]
    } as RawGraph
    expect(() => createGraphPositionMemory().prepare(invalid)).toThrow(
      GraphError
    )
  })

  it('does not publish positions from a graph that fails edge validation', () => {
    const memory = createGraphPositionMemory()
    expect(() =>
      memory.prepare({
        nodes: [{ id: 'a', position: { x: 900, y: 800 } }],
        edges: [{ source: 'a', target: 'missing' }]
      })
    ).toThrow(GraphError)

    expect(
      memory.prepare({ nodes: [{ id: 'a' }] }).nodes[0].position
    ).not.toEqual({ x: 900, y: 800 })
  })

  it('restores member positions after collapse and expand', () => {
    const source = createGraphStore({
      nodes: [
        { id: 'api', data: { area: 'backend' }, position: { x: 10, y: 20 } },
        { id: 'jobs', data: { area: 'backend' }, position: { x: 50, y: 40 } },
        { id: 'ui', position: { x: 180, y: 30 } }
      ],
      edges: [{ source: 'api', target: 'ui' }]
    })
    const memory = createGraphPositionMemory()
    memory.capture(source.snapshot())
    const preparedCollapsed = memory.prepare(
      createCollapsedGraph(source.snapshot(), {
        state: createCollapseState({ collapsedGroupIds: ['backend'] }),
        getGroupId: (node) => node.data?.area
      })
    )
    const preparedExpanded = memory.prepare(
      createCollapsedGraph(source.snapshot(), {
        state: createCollapseState(),
        getGroupId: (node) => node.data?.area
      })
    )

    expect(preparedCollapsed.nodes[0]).toMatchObject({
      id: 'collapsed:backend',
      position: { x: 30, y: 30 }
    })
    expect(preparedExpanded.nodes).toMatchObject([
      { id: 'api', position: { x: 10, y: 20 } },
      { id: 'jobs', position: { x: 50, y: 40 } },
      { id: 'ui', position: { x: 180, y: 30 } }
    ])
  })
})
