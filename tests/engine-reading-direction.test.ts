import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  type Point,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import {
  createCollapsedGraph,
  createCollapseState,
  createGraphPositionMemory
} from '@graphspotlight/engine'
import {
  createCircularLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'

const services: RawGraph = {
  nodes: ['web', 'api', 'jobs', 'orders', 'users', 'store'].map((id) => ({
    id,
    label: id
  })),
  edges: [
    { source: 'web', target: 'api' },
    { source: 'web', target: 'jobs' },
    { source: 'api', target: 'orders' },
    { source: 'api', target: 'users' },
    { source: 'jobs', target: 'orders' },
    { source: 'orders', target: 'store' }
  ]
}

async function arranged(
  layout: Pick<ReturnType<typeof createHierarchicalLayout>, 'run'>,
  graph = services
): Promise<RawGraph> {
  const result = await layout.run(createGraphStore(graph).snapshot(), {})
  const places = new Map(result.positions.map((p) => [p.id, p.position]))
  return {
    ...graph,
    nodes: graph.nodes.map((node) => ({
      ...node,
      position: places.get(node.id)!
    }))
  }
}

/** Adds nodes to a picture and returns all places. */
function add(
  picture: RawGraph,
  nodes: readonly RawNode[],
  edges: readonly RawEdge[],
  arrange = <T>(items: readonly T[]) => [...items]
): Map<string, Point> {
  const memory = createGraphPositionMemory()
  memory.capture(createGraphStore(picture).snapshot())
  const known = picture.nodes.map(({ id, label, attributes }) => ({
    id,
    label,
    attributes
  }))
  const prepared = memory.prepare({
    nodes: arrange([...known, ...nodes]),
    edges: arrange([...picture.edges!, ...edges])
  })
  const places = new Map(
    prepared.nodes.map(({ id, position }) => [String(id), position!])
  )
  for (const { id, position } of picture.nodes)
    expect(places.get(String(id))).toEqual(position)
  return places
}

const node = (id: string): RawNode => ({ id, label: id })

/** The body and the label of a default node, with usual letter widths. */
function boxes({ id, position }: RawNode, label = String(id)) {
  const { x, y } = position!
  const half = (label.length * 6.6) / 2
  return [
    [x - 16, y - 16, x + 16, y + 16],
    [x - half, y + 24, x + half, y + 39]
  ] as const
}

function covered(nodes: readonly RawNode[], isNew: (id: string) => boolean) {
  const found: string[] = []
  nodes.forEach((a, index) => {
    for (const b of nodes.slice(index + 1)) {
      if (!isNew(String(a.id)) && !isNew(String(b.id))) continue
      if (
        boxes(a, a.label).some((one) =>
          boxes(b, b.label).some(
            (two) =>
              one[0] < two[2] &&
              two[0] < one[2] &&
              one[1] < two[3] &&
              two[1] < one[3]
          )
        )
      )
        found.push(`${a.id} on ${b.id}`)
    }
  })
  return found
}

describe('new nodes in a picture with a reading direction', () => {
  it.each([
    ['LR', 'x', 1],
    ['RL', 'x', -1],
    ['TB', 'y', 1],
    ['BT', 'y', -1]
  ] as const)(
    'puts callers before and dependencies after, %s',
    async (direction, axis, sign) => {
      const picture = await arranged(createHierarchicalLayout({ direction }))
      const places = add(
        picture,
        ['mobile', 'partner', 'mail', 'search', 'index', 'crawler'].map(node),
        [
          { source: 'mobile', target: 'api' },
          { source: 'partner', target: 'api' },
          { source: 'api', target: 'mail' },
          { source: 'web', target: 'search' },
          // A chain of new nodes continues.
          { source: 'search', target: 'index' },
          { source: 'index', target: 'crawler' }
        ]
      )
      const along = (id: string) => places.get(id)![axis] * sign
      const step = along('api') - along('web')
      for (const [before, after] of [
        ['mobile', 'api'],
        ['partner', 'api'],
        ['api', 'mail'],
        ['web', 'search'],
        ['search', 'index'],
        ['index', 'crawler']
      ]) {
        const distance = along(after!) - along(before!)
        expect(distance).toBeGreaterThan(step / 2)
        expect(distance).toBeLessThan(step * 2.5)
      }
      // New nodes stand in the same column as their siblings.
      expect(along('mail')).toBeCloseTo(along('users'))
      expect(along('mobile')).toBeCloseTo(along('web'))
    }
  )

  it('puts a node between its source and its target', async () => {
    const picture = await arranged(
      createHierarchicalLayout({ direction: 'LR' })
    )
    const places = add(
      picture,
      [node('cache')],
      [
        { source: 'orders', target: 'cache' },
        { source: 'cache', target: 'store' }
      ]
    )
    const [start, middle, end] = ['orders', 'cache', 'store'].map(
      (id) => places.get(id)!.x
    )
    expect(middle).toBeGreaterThan(start!)
    expect(middle).toBeLessThan(end!)
  })

  it('does not depend on the order of nodes and edges', async () => {
    const picture = await arranged(createHierarchicalLayout())
    const nodes = Array.from({ length: 12 }, (_, i) => node(`new-${i}`))
    const edges = nodes.map(({ id }, i) =>
      i % 3 === 0
        ? { source: id, target: 'api' }
        : { source: i % 3 === 1 ? 'web' : `new-${i - 1}`, target: id }
    )
    const places = add(picture, nodes, edges)
    const reversed = add(picture, nodes, edges, (items) => [...items].reverse())
    for (const [id, point] of places) expect(reversed.get(id)).toEqual(point)
  })

  it('keeps labels free, also when nodes arrive one by one', async () => {
    for (const direction of ['LR', 'TB'] as const) {
      const picture = await arranged(createHierarchicalLayout({ direction }))
      const memory = createGraphPositionMemory()
      memory.capture(createGraphStore(picture).snapshot())
      let graph: RawGraph = picture
      for (let index = 0; index < 20; index += 1) {
        const id = `new-${index}`
        const known = picture.nodes[index % 6]!.id
        graph = memory.prepare({
          nodes: [
            ...graph.nodes,
            { id, label: `Payment service ${index}`.slice(0, 8 + index) }
          ],
          edges: [
            ...graph.edges!,
            index % 2
              ? { id, source: known, target: id }
              : { id, source: id, target: known }
          ]
        })
      }
      expect(covered(graph.nodes, (id) => id.startsWith('new'))).toEqual([])
    }
  })

  it('places a thousand nodes at one hub without a tower', () => {
    const picture: RawGraph = {
      nodes: Array.from({ length: 5 }, (_, i) => ({
        id: `s${i}`,
        position: { x: i * 150, y: 0 }
      })),
      edges: Array.from({ length: 4 }, (_, i) => ({
        source: `s${i}`,
        target: `s${i + 1}`
      }))
    }
    const nodes = Array.from({ length: 1000 }, (_, i) => node(`new-${i}`))
    const places = add(
      picture,
      nodes,
      nodes.map(({ id }) => ({ source: 's4', target: id }))
    )
    const added = nodes.map(({ id }) => places.get(String(id))!)
    expect(Math.min(...added.map(({ x }) => x))).toBeCloseTo(750)
    // One column would be more than 60,000 high.
    expect(Math.max(...added.map(({ y }) => Math.abs(y)))).toBeLessThan(5000)
  })
})

describe('new nodes in other pictures', () => {
  it('surround their neighbor when edges point everywhere', async () => {
    const hub: RawGraph = {
      nodes: Array.from({ length: 13 }, (_, i) => ({ id: `n${i}` })),
      edges: Array.from({ length: 13 }, (_, i) => ({
        source: `n${i}`,
        target: `n${(i + 1) % 13}`
      }))
    }
    const picture = await arranged(createCircularLayout({ radius: 900 }), hub)
    const nodes = Array.from({ length: 12 }, (_, i) => ({ id: `new-${i}` }))
    const places = add(
      picture,
      nodes,
      nodes.map(({ id }) => ({ source: 'n0', target: id }))
    )
    const from = places.get('n0')!
    const added = nodes.map(({ id }) => places.get(id)!)
    expect(added.some(({ x }) => x < from.x - 30)).toBe(true)
    expect(added.some(({ x }) => x > from.x + 30)).toBe(true)
    expect(added.some(({ y }) => y < from.y - 30)).toBe(true)
    expect(added.some(({ y }) => y > from.y + 30)).toBe(true)
  })

  it('ignore the direction of undirected edges', () => {
    const picture: RawGraph = {
      nodes: Array.from({ length: 5 }, (_, i) => ({
        id: `s${i}`,
        position: { x: i * 300, y: 0 }
      })),
      edges: Array.from({ length: 4 }, (_, i) => ({
        source: `s${i}`,
        target: `s${i + 1}`,
        directed: false
      }))
    }
    const place = add(
      picture,
      [{ id: 'new' }],
      [{ source: 's2', target: 'new', directed: false }]
    ).get('new')!
    expect(Math.hypot(place.x - 600, place.y)).toBeCloseTo(72)
  })

  it('leave room for labels but not for a whole sentence', () => {
    const picture: RawGraph = {
      nodes: [
        { id: 'hub', label: 'Living room', position: { x: 0, y: 0 } },
        { id: 'tv', label: 'Television', position: { x: 72, y: 0 } }
      ],
      edges: [{ source: 'hub', target: 'tv', directed: false }]
    }
    const added = (label: string) =>
      Array.from({ length: 12 }, (_, i) => ({ id: `new-${i}`, label }))
    const edges = added('').map(({ id }) => ({ source: 'hub', target: id }))
    const short = added('Reading lamp')
    const places = add(picture, short, edges)
    expect(
      covered(
        [...picture.nodes, ...short].map((item) => ({
          ...item,
          position: places.get(String(item.id))!
        })),
        (id) => id.startsWith('new')
      )
    ).toEqual([])
    const long = add(picture, added('A very long note. '.repeat(50)), edges)
    for (const { x, y } of long.values())
      expect(Math.hypot(x, y)).toBeLessThan(700)
  })

  it('leave room for nodes that were measured in the page', () => {
    const memory = createGraphPositionMemory()
    const nodes = [0, 1, 2].map((i) => ({
      id: `card-${i}`,
      position: { x: i * 260, y: 0 }
    }))
    memory.capture(
      createGraphStore({ nodes }).snapshot(),
      nodes.map(({ id }) => ({ id, width: 200, height: 90 }))
    )
    const ids = Array.from({ length: 8 }, (_, i) => `new-${i}`)
    const prepared = memory.prepare({
      nodes: [...nodes.map(({ id }) => ({ id })), ...ids.map((id) => ({ id }))],
      edges: ids.map((id) => ({ source: 'card-1', target: id }))
    }).nodes
    prepared.forEach((a, index) => {
      for (const b of prepared.slice(index + 1))
        expect(
          Math.abs(a.position!.x - b.position!.x) >= 200 ||
            Math.abs(a.position!.y - b.position!.y) >= 90
        ).toBe(true)
    })
  })

  it('open a group around its own place, whatever the arrows say', () => {
    const chain = Array.from({ length: 5 }, (_, i) => ({
      id: `s${i}`,
      position: { x: i * 150, y: 0 }
    }))
    const members = ['a', 'b'].map((id) => ({ id, data: { group: 'team' } }))
    const store = createGraphStore<{ group: string }>({
      nodes: [...chain, ...members],
      edges: chain
        .slice(1)
        .map(({ id }, i) => ({ source: chain[i]!.id, target: id }))
    }).snapshot()
    const view = (collapsedGroupIds: string[]) =>
      createCollapsedGraph(store, {
        state: createCollapseState({ collapsedGroupIds }),
        getGroupId: ({ data }) => data?.group
      })
    const memory = createGraphPositionMemory()
    const closed = view(['team'])
    memory.capture(
      createGraphStore({
        ...closed,
        nodes: closed.nodes.map((item) => ({
          ...item,
          position: item.position ?? { x: 300, y: 500 }
        }))
      }).snapshot()
    )
    const opened = memory.prepare(view([])).nodes
    for (const { position } of opened.slice(-2))
      expect(Math.hypot(position!.x - 300, position!.y - 500)).toBeLessThan(150)
  })
})
