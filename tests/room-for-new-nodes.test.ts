import type { Point, RawGraph, RawGraphInput } from '@graphspotlight/core'
import {
  createGraphEngine,
  createGraphPositionMemory,
  type GraphPositionGroups
} from '@graphspotlight/engine'
import { describe, expect, it } from 'vitest'

const place = (id: string, x: number, y: number) => ({
  id,
  position: { x, y }
})

/** Nodes on a grid without gaps for another one. */
const block = (columns: number, rows: number) =>
  Array.from({ length: columns * rows }, (_, index) =>
    place(
      `g${index % columns}-${Math.floor(index / columns)}`,
      (index % columns) * 70,
      Math.floor(index / columns) * 70
    )
  )

function update(
  known: RawGraphInput,
  added: RawGraphInput,
  options?: GraphPositionGroups
): RawGraph {
  const memory = createGraphPositionMemory()
  memory.prepare(known)
  return memory.prepare(
    {
      nodes: [...known.nodes.map(({ id }) => ({ id })), ...added.nodes],
      edges: [...(known.edges ?? []), ...(added.edges ?? [])]
    },
    options
  )
}

const placesOf = (graph: RawGraph) =>
  new Map(graph.nodes.map(({ id, position }) => [String(id), position!]))

/** How many nodes the edges of a node run through. */
function crossings(graph: RawGraph, id: string): number {
  const places = placesOf(graph)
  const isNear = (point: Point, from: Point, to: Point) => {
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    for (let step = 0; step <= length; step++) {
      const x = from.x + ((to.x - from.x) * step) / length
      const y = from.y + ((to.y - from.y) * step) / length
      if (Math.abs(x - point.x) < 15 && Math.abs(y - point.y) < 15) return true
    }
    return false
  }
  return (graph.edges ?? [])
    .filter(({ source, target }) => source === id || target === id)
    .flatMap(({ source, target }) =>
      [...places].filter(
        ([key, point]) =>
          key !== source &&
          key !== target &&
          isNear(
            point,
            places.get(String(source))!,
            places.get(String(target))!
          )
      )
    ).length
}

const moved = (graph: RawGraph, known: RawGraphInput) => {
  const places = placesOf(graph)
  return known.nodes.filter(({ id, position }) => {
    const now = places.get(String(id))!
    return now.x !== position!.x || now.y !== position!.y
  })
}

describe('room for new nodes', () => {
  it('prefers a free place whose edges cross no other node', () => {
    // Another node on every side but one, close enough to block the way.
    const known = {
      nodes: [
        place('hub', 0, 0),
        ...Array.from({ length: 9 }, (_, index) =>
          place(
            `n${index}`,
            Math.cos((index * Math.PI) / 5) * 70,
            Math.sin((index * Math.PI) / 5) * 70
          )
        )
      ]
    }
    for (const id of ['new', 'other', 'third', 'x', 'y']) {
      const graph = update(known, {
        nodes: [{ id }],
        edges: [{ id: 'e', source: 'hub', target: id }]
      })
      expect(crossings(graph, id)).toBe(0)
      expect(moved(graph, known)).toEqual([])
    }
  })

  it('leaves known nodes in place unless it may make room', () => {
    const known = { nodes: block(9, 9) }
    const graph = update(known, {
      nodes: [{ id: 'new' }],
      edges: [{ id: 'e', source: 'g4-4', target: 'new' }]
    })
    expect(moved(graph, known)).toEqual([])
  })

  it('moves nearby nodes aside when every free place is behind others', () => {
    const known = { nodes: block(9, 9) }
    const graph = update(
      known,
      {
        nodes: [{ id: 'new' }],
        edges: [{ id: 'e', source: 'g4-4', target: 'new' }]
      },
      { makeRoom: true, fixedNodeIds: [] }
    )
    expect(crossings(graph, 'new')).toBe(0)
    const pushed = moved(graph, known)
    expect(pushed.length).toBeGreaterThan(0)
    expect(pushed.length).toBeLessThan(12)
    const places = placesOf(graph)
    const own = places.get('new')!
    const hub = places.get('g4-4')!
    expect(Math.hypot(own.x - hub.x, own.y - hub.y)).toBeLessThan(120)
    const all = [...places.values()]
    for (const [index, a] of all.entries())
      for (const b of all.slice(index + 1))
        expect(
          Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
        ).toBeGreaterThan(32)
  })

  it('makes room rather than follow a gap out of the crowd', () => {
    // The labels fill the rows, but a steep line fits between the columns.
    const known = {
      nodes: Array.from({ length: 45 }, (_, index) => ({
        ...place(
          `bed-${index + 1}`,
          (index % 9) * 74,
          Math.floor(index / 9) * 74
        ),
        label: `Bed ${index + 1}`
      }))
    }
    for (const id of ['Well', 'Shed', 'Compost']) {
      const added = {
        nodes: [{ id, label: id }],
        edges: [{ id: 'e', source: 'bed-22', target: id }]
      }
      const memory = createGraphPositionMemory()
      memory.prepare(known)
      const graph = memory.prepare(
        {
          nodes: [
            ...known.nodes.map(({ id, label }) => ({ id, label })),
            ...added.nodes
          ],
          edges: added.edges
        },
        { makeRoom: true }
      )
      const own = placesOf(graph).get(id)!
      const bed = placesOf(graph).get('bed-22')!
      expect(Math.hypot(own.x - bed.x, own.y - bed.y)).toBeLessThan(120)
      expect(crossings(graph, id)).toBe(0)
      expect(moved(graph, known).length).toBeGreaterThan(0)
    }
  })

  it('never moves a fixed node or one with a position in the data', () => {
    const known = { nodes: block(9, 9) }
    const added = {
      nodes: [{ id: 'new' }],
      edges: [{ id: 'e', source: 'g4-4', target: 'new' }]
    }
    const row = known.nodes.filter(({ id }) => id.endsWith('-5'))
    const graph = update(known, added, {
      makeRoom: true,
      fixedNodeIds: row.map(({ id }) => id)
    })
    expect(moved(graph, { nodes: row })).toEqual([])
    const controlled = createGraphPositionMemory().prepare(
      {
        nodes: [...known.nodes, ...added.nodes],
        edges: added.edges
      },
      { makeRoom: true }
    )
    expect(moved(controlled, known)).toEqual([])
  })

  it('moves an open group as a whole', () => {
    const known = { nodes: block(9, 9) }
    const members = ['g4-5', 'g5-5', 'g4-6', 'g5-6']
    const graph = update(
      known,
      {
        nodes: [{ id: 'new' }],
        edges: [{ id: 'e', source: 'g4-3', target: 'new' }]
      },
      {
        makeRoom: true,
        fixedNodeIds: [],
        groups: { groups: [{ id: 'team', nodeIds: members }] }
      }
    )
    const places = placesOf(graph)
    const start = new Map(known.nodes.map(({ id, position }) => [id, position]))
    const shifts = members.map((id) => ({
      x: places.get(id)!.x - start.get(id)!.x,
      y: places.get(id)!.y - start.get(id)!.y
    }))
    for (const shift of shifts) {
      expect(shift.x).toBeCloseTo(shifts[0]!.x)
      expect(shift.y).toBeCloseTo(shifts[0]!.y)
    }
  })

  it('gives the same picture for data in any order', () => {
    const known = { nodes: block(7, 7) }
    const added = {
      nodes: [{ id: 'new' }],
      edges: [{ id: 'e', source: 'g3-3', target: 'new' }]
    }
    const options = { makeRoom: true, fixedNodeIds: [] }
    const first = placesOf(update(known, added, options))
    const second = placesOf(
      update({ nodes: [...known.nodes].reverse() }, added, options)
    )
    for (const [id, point] of first) {
      expect(second.get(id)!.x).toBeCloseTo(point.x)
      expect(second.get(id)!.y).toBeCloseTo(point.y)
    }
  })

  it('keeps pins and data intact when the engine loads the result', () => {
    const known = { nodes: block(9, 9) }
    const engine = createGraphEngine({ graph: known, pinnedNodeIds: ['g4-5'] })
    const memory = createGraphPositionMemory()
    memory.capture(engine.snapshot())
    engine.loadGraph(
      memory.prepare(
        {
          nodes: [...known.nodes.map(({ id }) => ({ id })), { id: 'new' }],
          edges: [{ id: 'e', source: 'g4-4', target: 'new' }]
        },
        { makeRoom: true, fixedNodeIds: engine.getPinnedNodeIds() }
      )
    )
    expect(engine.store.getNode('g4-5')!.position).toEqual({ x: 280, y: 350 })
    expect(engine.store.getNode('new')!.position).not.toBeNull()
    engine.destroy()
  })
})
