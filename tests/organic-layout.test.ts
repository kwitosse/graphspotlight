import {
  createGraphStore,
  type GraphId,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createOrganicLayout,
  isSameLayoutConfiguration,
  type LayoutGeometrySnapshot,
  type LayoutResult,
  type OrganicLayoutOptions
} from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

interface Item {
  kind: string | null
}

function random(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

function network(count: number, links: number, seed = 1): RawGraph<Item> {
  const next = random(seed)
  const pick = (limit: number) => Math.floor(next() * limit)
  return {
    nodes: Array.from({ length: count }, (_, id) => ({
      id,
      data: { kind: 'kind ' + pick(4) }
    })),
    edges: Array.from({ length: links }, () => ({
      source: pick(count),
      target: pick(count)
    }))
  }
}

const snapshotOf = (graph: RawGraph<Item>) =>
  createGraphStore<Item>(graph).snapshot()
type Snapshot = ReturnType<typeof snapshotOf>

/** Cards of different sizes, with more padding on one side. */
function measure(snapshot: Snapshot, seed: number): LayoutGeometrySnapshot {
  const next = random(seed)
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 1
    },
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: { width: 20 + next() * 120, height: 20 + next() * 40 },
      padding: { top: 2, right: next() * 20, bottom: next() * 30, left: 0 }
    })),
    labels: []
  }
}

const pointsOf = (result: LayoutResult) => {
  const points = new Map(
    result.positions.map(({ id, position }) => [String(id), position])
  )
  return (id: GraphId): Point => points.get(String(id))!
}

/** The space between the closest two boxes, below 0 when they overlap. */
function leastGap(result: LayoutResult, geometry: LayoutGeometrySnapshot) {
  const boxes = geometry.nodes.map(({ size, padding }, index) => {
    const { x, y } = result.positions[index]!.position
    return {
      left: x - size.width / 2 - padding.left,
      right: x + size.width / 2 + padding.right,
      top: y - size.height / 2 - padding.top,
      bottom: y + size.height / 2 + padding.bottom
    }
  })
  let least = Infinity
  boxes.forEach((a, index) => {
    for (const b of boxes.slice(0, index))
      least = Math.min(
        least,
        Math.max(
          b.left - a.right,
          a.left - b.right,
          b.top - a.bottom,
          a.top - b.bottom
        )
      )
  })
  return least
}

const run = async (
  graph: RawGraph<Item>,
  options: OrganicLayoutOptions<Item>
) => pointsOf(await createOrganicLayout<Item>(options).run(snapshotOf(graph)))

describe('organic layout', () => {
  it('puts nodes on rows and columns', async () => {
    const at = await run(network(40, 60), {
      rows: [
        [0, 1, 2, 3],
        [3, 4]
      ],
      columns: [[4, 5, 6]]
    })
    // Lists that share a node share its line.
    for (const id of [1, 2, 3, 4]) expect(at(id).y).toBe(at(0).y)
    for (const id of [5, 6]) expect(at(id).x).toBe(at(4).x)
    expect(at(5).y).not.toBeCloseTo(at(4).y)
    expect(at(7).y).not.toBeCloseTo(at(0).y)
  })

  it('keeps nodes left of and above others, against the links', async () => {
    const chain: RawGraph<Item> = {
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
        { source: 'c', target: 'd' }
      ]
    }
    const at = await run(chain, {
      leftToRight: [['c', 'a', 'd', 'b']],
      topToBottom: [
        ['d', 'a'],
        ['b', 'a']
      ],
      nodeGap: 10
    })
    // A node without a size counts as 40 wide.
    expect(at('a').x - at('c').x).toBeGreaterThan(49.9)
    expect(at('d').x - at('a').x).toBeGreaterThan(49.9)
    expect(at('b').x - at('d').x).toBeGreaterThan(49.9)
    expect(at('a').y - at('d').y).toBeGreaterThan(49.9)
    expect(at('a').y - at('b').y).toBeGreaterThan(49.9)
  })

  it('keeps every rule and all cards apart in random graphs', async () => {
    for (let seed = 1; seed <= 25; seed++) {
      const next = random(seed * 7)
      const count = 12 + Math.floor(next() * 50)
      const snapshot = snapshotOf(network(count, Math.floor(count * 1.6), seed))
      const geometry = measure(snapshot, seed)
      // The numbers grow along every list, so no rule contradicts another.
      const list = () =>
        [
          ...new Set(
            Array.from({ length: 4 }, () => Math.floor(next() * count))
          )
        ].sort((a, b) => a - b)
      const rules = {
        rows: [list()],
        leftToRight: [list(), list()],
        topToBottom: [] as number[][]
      }
      const free = list().filter((id) => !rules.rows[0]!.includes(id))
      rules.topToBottom.push(free)
      const result = await createOrganicLayout<Item>({
        ...rules,
        nodeGap: 12,
        ...(seed % 2 === 0 && { together: 'kind' })
      }).run(snapshot, { geometry })
      const at = pointsOf(result)
      expect(leastGap(result, geometry)).toBeGreaterThan(11.99)
      for (const id of rules.rows[0]!)
        expect(at(id).y).toBeCloseTo(at(rules.rows[0]![0]!).y, 6)
      for (const ids of rules.leftToRight)
        ids
          .slice(1)
          .forEach((id, index) =>
            expect(at(id).x).toBeGreaterThan(at(ids[index]!).x)
          )
      free
        .slice(1)
        .forEach((id, index) =>
          expect(at(id).y).toBeGreaterThan(at(free[index]!).y)
        )
      expect(result.provenance).toEqual(geometry.provenance)
    }
  })

  it('keeps nodes of one kind together', async () => {
    for (const seed of [1, 2, 3]) {
      const graph = network(60, 80, seed)
      /** How many of the four nearest nodes have the same kind, on average. */
      const share = async (options: OrganicLayoutOptions<Item>) => {
        const at = await run(graph, options)
        const distance = (a: GraphId, b: GraphId) =>
          Math.hypot(at(a).x - at(b).x, at(a).y - at(b).y)
        let same = 0
        for (const node of graph.nodes)
          same += [...graph.nodes]
            .filter((other) => other !== node)
            .sort((a, b) => distance(node.id, a.id) - distance(node.id, b.id))
            .slice(0, 4)
            .filter((other) => other.data!.kind === node.data!.kind).length
        return same / graph.nodes.length / 4
      }
      expect(await share({})).toBeLessThan(0.5)
      expect(await share({ together: 'kind' })).toBeGreaterThan(0.9)
    }
  })

  it('leaves nodes without a kind free', async () => {
    const { nodes, edges } = network(30, 40)
    const some: RawGraph<Item> = {
      nodes: nodes.map((node, index) =>
        index % 3 === 0 ? { id: node.id, data: { kind: null } } : node
      ),
      edges
    }
    const at = await run(some, { together: 'kind' })
    for (const { id } of nodes)
      expect(Number.isFinite(at(id).x + at(id).y)).toBe(true)
  })

  it('names the nodes of rules that contradict each other', () => {
    const create = (options: OrganicLayoutOptions) => () =>
      createOrganicLayout(options)
    expect(
      create({
        leftToRight: [
          ['a', 'b', 'c'],
          ['c', 'a']
        ]
      })
    ).toThrow(
      /contradict each other: "." left of "." left of "." left of "."\.$/
    )
    expect(create({ rows: [['a', 'b']], topToBottom: [['a', 'b']] })).toThrow(
      '"a" in a row with "b" above "a" in a row with "b"'
    )
    expect(
      create({ columns: [['a', 'b']], leftToRight: [['b', 'x', 'a']] })
    ).toThrow('in a column with')
    expect(
      create({
        rows: [
          ['a', 'b'],
          ['b', 'c']
        ],
        columns: [['a', 'c']]
      })
    ).toThrow('"a" and "c" into the same row and the same column')
    expect(create({ leftToRight: [['a', 'a']] })).toThrow('"a" left of "a"')
    expect(create({ rows: ['a', 'b'] as unknown as string[][] })).toThrow(
      'rows must be a list of lists'
    )
    // The same nodes in both directions are no contradiction.
    expect(
      create({ leftToRight: [['a', 'b']], topToBottom: [['b', 'a']] })
    ).not.toThrow()
  })

  it('ignores IDs that are not in the graph', async () => {
    const at = await run(network(12, 14), {
      rows: [['gone', 1, 2]],
      leftToRight: [[3, 'lost', 4]],
      columns: [['nobody']]
    })
    expect(at(1).y).toBe(at(2).y)
    expect(at(3).x).toBeLessThan(at(4).x)
  })

  it('repeats its result, and copies the rules', async () => {
    const rows = [[1, 2, 3]]
    const snapshot = snapshotOf(network(30, 45))
    const layout = createOrganicLayout<Item>({ rows, together: 'kind' })
    const first = await layout.run(snapshot)
    rows[0]!.push(4)
    expect(await layout.run(snapshot)).toEqual(first)
    const create = (last: number) => createOrganicLayout({ rows: [[1, last]] })
    expect(isSameLayoutConfiguration(create(2), create(2))).toBe(true)
    expect(isSameLayoutConfiguration(create(2), create(3))).toBe(false)
  })

  it('uses the given link distance', async () => {
    const graph: RawGraph<Item> = {
      nodes: Array.from({ length: 10 }, (_, id) => ({ id })),
      edges: Array.from({ length: 9 }, (_, id) => ({
        source: id,
        target: id + 1
      }))
    }
    const at = await run(graph, { linkDistance: 200 })
    let sum = 0
    for (let id = 0; id < 9; id++)
      sum += Math.hypot(at(id).x - at(id + 1).x, at(id).y - at(id + 1).y) / 9
    expect(sum).toBeGreaterThan(190)
    expect(sum).toBeLessThan(210)
    expect(() => createOrganicLayout({ linkDistance: -1 })).toThrow(
      'linkDistance'
    )
  })

  it('stops when a newer layout starts', async () => {
    const controller = new AbortController()
    const running = createOrganicLayout<Item>({ rows: [[1, 2]] }).run(
      snapshotOf(network(1500, 2500)),
      { signal: controller.signal }
    )
    controller.abort()
    await expect(running).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('shapes in the organic layout', () => {
  const graphOf = (
    edges: readonly (readonly [string, string])[]
  ): RawGraph<Item> => ({
    nodes: [...new Set(edges.flat())].map((id) => ({ id })),
    edges: edges.map(([source, target]) => ({ source, target }))
  })
  const star = (hub: string, count: number) =>
    Array.from({ length: count }, (_, index) => [hub, hub + index] as const)
  const circle = (name: string, count: number) =>
    Array.from(
      { length: count },
      (_, index) => [name + index, name + ((index + 1) % count)] as const
    )
  const spread = (values: readonly number[]) =>
    Math.max(...values) - Math.min(...values)
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  /** Angles between neighboring leaves, all the way around. */
  const steps = (hub: Point, leaves: readonly Point[]) => {
    const angles = leaves
      .map(({ x, y }) => Math.atan2(y - hub.y, x - hub.x))
      .sort((a, b) => a - b)
    return angles.map((angle, index) =>
      index === 0
        ? angle + 2 * Math.PI - angles.at(-1)!
        : angle - angles[index - 1]!
    )
  }

  it('puts the leaves of a hub on an even circle', async () => {
    const at = await run(graphOf(star('hub', 12)), {})
    const leaves = Array.from({ length: 12 }, (_, index) => at('hub' + index))
    expect(
      spread(leaves.map((leaf) => distance(leaf, at('hub'))))
    ).toBeLessThan(1e-6)
    expect(spread(steps(at('hub'), leaves))).toBeLessThan(1e-6)
  })

  it('leaves room for the other links of a hub', async () => {
    const at = await run(
      graphOf([...star('a', 9), ...star('b', 6), ['a', 'b']]),
      {}
    )
    const leaves = Array.from({ length: 9 }, (_, index) => at('a' + index))
    const all = steps(at('a'), [...leaves, at('b')])
    // The hubs move apart sideways last, so the angle to the other one can change.
    expect(Math.min(...all)).toBeGreaterThan(0.3)
    expect(spread(leaves.map((leaf) => distance(leaf, at('a'))))).toBeLessThan(
      1e-6
    )
  })

  it('makes a ring round, with everything else outside', async () => {
    const at = await run(
      graphOf([
        ...circle('r', 10),
        ['r2', 'x'],
        ['x', 'y'],
        ['r7', 'z'],
        ...star('r5', 5).map(([hub, leaf]) => [hub, 'leaf ' + leaf] as const)
      ]),
      {}
    )
    const ring = Array.from({ length: 10 }, (_, index) => at('r' + index))
    const middle = {
      x: ring.reduce((sum, { x }) => sum + x / 10, 0),
      y: ring.reduce((sum, { y }) => sum + y / 10, 0)
    }
    const radius = distance(ring[0]!, middle)
    expect(spread(ring.map((node) => distance(node, middle)))).toBeLessThan(
      1e-6
    )
    for (const id of ['x', 'y', 'z', 'leaf r50', 'leaf r52', 'leaf r54'])
      expect(distance(at(id), middle)).toBeGreaterThan(radius)
  })

  it('draws a chain as an even curve', async () => {
    const at = await run(
      graphOf([
        ...circle('a', 3),
        ...circle('b', 3),
        ['a0', 'c1'],
        ['c1', 'c2'],
        ['c2', 'c3'],
        ['c3', 'c4'],
        ['c4', 'b0']
      ]),
      {}
    )
    const path = ['a0', 'c1', 'c2', 'c3', 'c4', 'b0'].map(at)
    const lengths = path
      .slice(1)
      .map((point, index) => distance(point, path[index]!))
    expect(spread(lengths)).toBeLessThan(0.01)
    // It turns by the same angle at every node.
    const turns = path.slice(2).map((point, index) => {
      const [a, b] = [path[index]!, path[index + 1]!]
      return Math.sin(
        Math.atan2(point.y - b.y, point.x - b.x) -
          Math.atan2(b.y - a.y, b.x - a.x)
      )
    })
    expect(spread(turns)).toBeLessThan(0.01)
  })

  it('sorts the leaves by a value', async () => {
    const kinds = ['b', 'a', 'c', 'a', 'b', 'c', 'a', 'b', 'c', 'b']
    const graph: RawGraph<Item> = {
      nodes: [
        { id: 'hub' },
        ...kinds.map((kind, index) => ({ id: 'hub' + index, data: { kind } }))
      ],
      edges: star('hub', kinds.length).map(([source, target]) => ({
        source,
        target
      }))
    }
    for (const options of [
      { leafOrder: 'kind' },
      { together: 'kind' }
    ] as const) {
      const at = await run(graph, options)
      // Clockwise from the top.
      const order = kinds
        .map((kind, index) => {
          const { x, y } = at('hub' + index)
          const angle = Math.atan2(x - at('hub').x, at('hub').y - y)
          return { kind, turn: angle < -1e-6 ? angle + 2 * Math.PI : angle }
        })
        .sort((a, b) => a.turn - b.turn)
      expect(order.map(({ kind }) => kind).join('')).toBe('aaabbbbccc')
    }
  })

  it('changes nothing without a shape, or when it is off', async () => {
    const grid: [string, string][] = []
    for (let row = 0; row < 5; row++)
      for (let column = 0; column < 5; column++) {
        if (column < 4) grid.push([`${row} ${column}`, `${row} ${column + 1}`])
        if (row < 4) grid.push([`${row} ${column}`, `${row + 1} ${column}`])
      }
    const positions = async (
      edges: readonly (readonly [string, string])[],
      options: OrganicLayoutOptions<Item>
    ) =>
      (await createOrganicLayout<Item>(options).run(snapshotOf(graphOf(edges))))
        .positions
    expect(await positions(grid, {})).toEqual(
      await positions(grid, { shapes: false })
    )
    const hub = star('hub', 7)
    expect(await positions(hub, { shapes: ['rings', 'chains'] })).toEqual(
      await positions(hub, { shapes: false })
    )
    expect(await positions(hub, { shapes: ['stars'] })).not.toEqual(
      await positions(hub, { shapes: false })
    )
    expect(() =>
      createOrganicLayout({ shapes: ['star'] as unknown as ['stars'] })
    ).toThrow('shapes must be one of: stars, chains, rings')
  })

  it('keeps cards apart and rules true around shapes', async () => {
    for (let seed = 1; seed <= 25; seed++) {
      const next = random(seed * 11)
      const count = 20 + Math.floor(next() * 60)
      const edges: [string, string][] = []
      // Few nodes get most links, so that there are hubs, chains and rings.
      for (let node = 1; node < count; node++)
        edges.push([`${Math.floor(next() ** 2.5 * node)}`, `${node}`])
      for (let link = 0; link < seed % 6; link++)
        edges.push([
          `${Math.floor(next() * count)}`,
          `${Math.floor(next() * count)}`
        ])
      const snapshot = snapshotOf(graphOf(edges))
      const geometry = measure(snapshot, seed)
      const rows = seed % 2 === 0 ? [['0', '1', '2', '3']] : []
      const result = await createOrganicLayout<Item>({ rows, nodeGap: 12 }).run(
        snapshot,
        { geometry }
      )
      expect(leastGap(result, geometry)).toBeGreaterThan(11.99)
      const at = pointsOf(result)
      for (const id of rows.flat()) expect(at(id).y).toBeCloseTo(at('0').y, 6)
    }
  })

  it('handles a graph without links, and only one chain or ring', async () => {
    for (const graph of [
      { nodes: [{ id: 1 }, { id: 2 }], edges: [] },
      graphOf(circle('r', 5)),
      graphOf(circle('r', 9).slice(1)),
      graphOf([...circle('r', 5), ...star('r0', 40)])
    ])
      for (const { position } of (
        await createOrganicLayout<Item>().run(snapshotOf(graph))
      ).positions)
        expect(Number.isFinite(position.x + position.y)).toBe(true)
  })
})
