import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  createGraphPositionMemory,
  type GraphPositionGroups,
  type GraphViewGrouping
} from '@graphspotlight/engine'

type Positions = Readonly<Record<string, readonly [number, number]>>

const nodesAt = (positions: Positions) =>
  Object.entries(positions).map(([id, [x, y]]) => ({ id, position: { x, y } }))
const link = (...pairs: (readonly [string, string])[]) =>
  pairs.map(([source, target]) => ({
    id: `${source}-${target}`,
    source,
    target
  }))

/** Places the ids of `added` into a picture with these positions. */
function grow(
  known: Positions,
  added: readonly string[],
  edges: RawGraph['edges'],
  groups?: GraphViewGrouping
): ReadonlyMap<string, Point> {
  const options: GraphPositionGroups = { groups }
  const memory = createGraphPositionMemory()
  memory.capture(createGraphStore({ nodes: nodesAt(known) }).snapshot())
  const { nodes } = memory.prepare(
    {
      nodes: [...Object.keys(known), ...added].map((id) => ({ id })),
      edges
    },
    options
  )
  return new Map(nodes.map(({ id, position }) => [String(id), position!]))
}

/** The box that the bindings draw: 16 around each center, then the padding. */
function boxAround(
  places: ReadonlyMap<string, Point>,
  ids: readonly string[],
  padding = 28
) {
  const points = ids.map((id) => places.get(id)!)
  const room = 16 + padding
  return {
    left: Math.min(...points.map(({ x }) => x)) - room,
    right: Math.max(...points.map(({ x }) => x)) + room,
    top: Math.min(...points.map(({ y }) => y)) - room,
    bottom: Math.max(...points.map(({ y }) => y)) + room
  }
}
const touches = (box: ReturnType<typeof boxAround>, { x, y }: Point) =>
  x + 16 > box.left &&
  x - 16 < box.right &&
  y + 16 > box.top &&
  y - 16 < box.bottom

const wide: Positions = { a: [0, 0], b: [400, 0], c: [0, 400], d: [400, 400] }
const team = { groups: [{ id: 'team', nodeIds: ['a', 'b', 'c', 'd'] }] }

describe('new nodes and open groups', () => {
  it('keeps a new outside node out of the box', () => {
    const edges = link(['a', 'new'], ['b', 'new'], ['c', 'new'], ['d', 'new'])
    const before = grow(wide, ['new'], edges)
    expect(
      touches(boxAround(before, ['a', 'b', 'c', 'd']), before.get('new')!)
    ).toBe(true)
    const after = grow(wide, ['new'], edges, team)
    expect(
      touches(boxAround(after, ['a', 'b', 'c', 'd']), after.get('new')!)
    ).toBe(false)
  })

  it('keeps unconnected new nodes out of the box', () => {
    const added = Array.from({ length: 12 }, (_, index) => `new-${index}`)
    const places = grow(wide, added, [], team)
    const box = boxAround(places, ['a', 'b', 'c', 'd'])
    expect(added.filter((id) => touches(box, places.get(id)!))).toEqual([])
  })

  it('places a new member inside its group', () => {
    const edges = link(['far', 'new'])
    const places = grow({ ...wide, far: [3000, 0] }, ['new'], edges, {
      groups: [{ id: 'team', nodeIds: ['a', 'b', 'c', 'd', 'new'] }]
    })
    const { x, y } = places.get('new')!
    expect(x).toBeGreaterThan(0)
    expect(x).toBeLessThan(400)
    expect(y).toBeGreaterThan(0)
    expect(y).toBeLessThan(400)
  })

  it('does not stretch a box over a node next to it', () => {
    const known: Positions = {
      a: [0, 0],
      b: [72, 0],
      right: [250, 0],
      below: [36, 200]
    }
    const members = ['a', 'b', 'new-1', 'new-2']
    const places = grow(
      known,
      ['new-1', 'new-2'],
      link(['b', 'new-1'], ['b', 'new-2']),
      { groups: [{ id: 'team', nodeIds: members }] }
    )
    const box = boxAround(places, members)
    expect(touches(box, places.get('right')!)).toBe(false)
    expect(touches(box, places.get('below')!)).toBe(false)
  })

  it('stays out in a picture that reads from left to right', () => {
    const known: Positions = {
      start: [0, 0],
      a: [200, 0],
      b: [400, -100],
      c: [400, 100],
      d: [600, 0]
    }
    const edges = link(
      ['start', 'a'],
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'd'],
      ['c', 'd'],
      ['a', 'new']
    )
    const groups = { groups: [{ id: 'team', nodeIds: ['a', 'b', 'c', 'd'] }] }
    const places = grow(known, ['new'], edges, groups)
    expect(
      touches(boxAround(places, ['a', 'b', 'c', 'd']), places.get('new')!)
    ).toBe(false)
  })

  it('respects nested groups on every level', () => {
    const groups = {
      groups: [
        { id: 'outer', nodeIds: ['c', 'd'] },
        { id: 'inner', parentId: 'outer', nodeIds: ['a', 'b'] }
      ]
    }
    const places = grow(
      { a: [0, 0], b: [300, 0], c: [0, 300], d: [300, 300] },
      ['outside', 'inside'],
      link(['a', 'outside'], ['a', 'inside'], ['b', 'inside']),
      {
        groups: [
          { ...groups.groups[0]!, nodeIds: ['c', 'd', 'inside'] },
          groups.groups[1]!
        ]
      }
    )
    expect(touches(boxAround(places, ['a', 'b']), places.get('inside')!)).toBe(
      false
    )
    expect(
      touches(
        boxAround(places, ['a', 'b', 'c', 'd', 'inside'], 52),
        places.get('outside')!
      )
    ).toBe(false)
  })

  it('ignores the box of a closed group but not its node', () => {
    const engine = createGraphEngine({
      graph: { nodes: nodesAt({ ...wide, x: [1000, 0] }) },
      viewGroups: { ...team, collapsedGroupIds: ['team'] }
    })
    const memory = createGraphPositionMemory()
    memory.capture(engine.snapshot())
    const { nodes } = memory.prepare(
      { nodes: [...'abcdx', 'new'].map((id) => ({ id })), edges: [] },
      {
        groups: { ...team, collapsedGroupIds: ['team'] },
        view: engine.viewSnapshot()
      }
    )
    const { x, y } = nodes.at(-1)!.position!
    expect(Math.hypot(x - 200, y - 200)).toBeGreaterThanOrEqual(64)
    engine.destroy()
  })

  it('keeps a new node clear of a node that only the picture has', () => {
    const graph = {
      nodes: ['a', 'new'].map((id) => ({ id })),
      edges: link(['a', 'new'])
    }
    const place = (options?: GraphPositionGroups) => {
      const memory = createGraphPositionMemory()
      memory.capture(
        createGraphStore({ nodes: nodesAt({ a: [0, 0] }) }).snapshot()
      )
      return memory.prepare(graph, options).nodes.at(-1)!.position!
    }
    const free = place()
    const other = createGraphStore({
      nodes: nodesAt({ other: [free.x, free.y] })
    }).snapshot().nodes
    const { x, y } = place({ otherNodes: other })
    expect(Math.hypot(x - free.x, y - free.y)).toBeGreaterThanOrEqual(48)
  })

  it('does not count members that a filter hides', () => {
    const groups = { groups: [{ id: 'team', nodeIds: [...'abcde'] }] }
    const engine = createGraphEngine({
      graph: { nodes: nodesAt({ ...wide, e: [200, 200] }) },
      viewGroups: groups,
      viewFilters: [
        { id: 'only-e', kind: 'node-filter', predicate: ({ id }) => id === 'e' }
      ]
    })
    const distance = (view?: ReturnType<typeof engine.viewSnapshot>) => {
      const memory = createGraphPositionMemory()
      memory.capture(engine.snapshot())
      const { nodes } = memory.prepare(
        {
          nodes: [...'abcde', 'new'].map((id) => ({ id })),
          edges: link(['e', 'new'])
        },
        { groups, view } satisfies GraphPositionGroups
      )
      const { x, y } = nodes.at(-1)!.position!
      return Math.hypot(x - 200, y - 200)
    }
    expect(distance()).toBeGreaterThan(240)
    expect(distance(engine.viewSnapshot())).toBeLessThan(160)
    engine.destroy()
  })

  it('finishes when a group is closed in on all sides', () => {
    const ring = Object.fromEntries(
      Array.from({ length: 24 }, (_, index) => {
        const angle = (index / 24) * Math.PI * 2
        return [
          `ring-${index}`,
          [Math.cos(angle) * 130, Math.sin(angle) * 130] as const
        ]
      })
    )
    const added = Array.from({ length: 40 }, (_, index) => `new-${index}`)
    const places = grow({ a: [0, 0], ...ring }, added, [], {
      groups: [{ id: 'team', nodeIds: ['a', ...added] }]
    })
    const points = added.map((id) => places.get(id)!)
    for (const [index, point] of points.entries())
      for (const other of points.slice(index + 1))
        expect(
          Math.hypot(point.x - other.x, point.y - other.y)
        ).toBeGreaterThan(60)
  })

  it('keeps many new nodes out of many boxes', () => {
    const known: Record<string, [number, number]> = {}
    const groups = Array.from({ length: 60 }, (_, group) => {
      const nodeIds = Array.from({ length: 30 }, (_, index) => {
        const id = `${group}-${index}`
        if (index < 20)
          known[id] = [
            (group % 10) * 700 + (index % 5) * 80,
            Math.floor(group / 10) * 700 + Math.floor(index / 5) * 80
          ]
        return id
      })
      return { id: `group-${group}`, nodeIds }
    })
    const added = groups.flatMap(({ nodeIds }) => nodeIds.slice(20))
    const outside = Array.from({ length: 300 }, (_, index) => `new-${index}`)
    const places = grow(
      known,
      [...added, ...outside],
      outside.map((id, index) => ({
        id,
        source: `${index % 60}-0`,
        target: id
      })),
      { groups }
    )
    const boxes = groups.map(({ nodeIds }) => boxAround(places, nodeIds))
    expect(
      outside.filter((id) => boxes.some((box) => touches(box, places.get(id)!)))
    ).toEqual([])
  })
})
