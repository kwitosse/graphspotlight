import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createOrthogonalLayout,
  isLayoutAbortError,
  isSameLayoutConfiguration,
  type LayoutGeometrySnapshot,
  type LayoutGroup,
  type OrthogonalLayoutOptions
} from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}
type Size = { width: number; height: number }

function random(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}
/** A connected network with a few more edges than a tree. */
function network(count: number, seed = 1): [number, number][] {
  const next = random(seed)
  const pairs = Array.from(
    { length: count - 1 },
    (_, index): [number, number] => [
      Math.floor(next() * (index + 1)),
      index + 1
    ]
  )
  for (let index = 0; index < count / 3; index++)
    pairs.push([Math.floor(next() * count), Math.floor(next() * count)])
  return pairs.filter(([a, b]) => a !== b)
}

interface Settings extends OrthogonalLayoutOptions {
  sizeOf?: (node: number) => Size
  /** Members and parent of each open group. */
  groups?: Record<string, { nodes: number[]; parent?: string }>
}
const padding = { top: 30, right: 12, bottom: 12, left: 12 }

async function arrange(
  count: number,
  pairs: readonly (readonly [number, number])[],
  {
    sizeOf = () => ({ width: 100, height: 40 }),
    groups,
    ...options
  }: Settings = {}
) {
  const snapshot = createGraphStore({
    nodes: Array.from({ length: count }, (_, id) => ({ id })),
    edges: pairs.map(([source, target], id) => ({ id, source, target }))
  }).snapshot()
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 1
    },
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: sizeOf(Number(id)),
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    })),
    labels: []
  }
  const open = Object.entries(groups ?? {}).map(
    ([id, { nodes, parent }]): LayoutGroup => ({
      id,
      ...(parent ? { parentId: parent } : {}),
      nodeKeys: nodes.map((node) => snapshot.nodes[node]!.key),
      padding
    })
  )
  const result = await createOrthogonalLayout(options).run(snapshot, {
    geometry,
    ...(open.length > 0 ? { groups: open } : {}),
    output: { edgeRoutes: 'required' }
  })
  const at = result.positions.map(({ position }) => position)
  const boxes = at.map(({ x, y }, node): Box => {
    const { width, height } = sizeOf(node)
    return {
      left: x - width / 2,
      right: x + width / 2,
      top: y - height / 2,
      bottom: y + height / 2
    }
  })
  const update = result.edgeRoutes!
  if (update.mode !== 'replace') throw new Error('Expected routes.')
  const lines = pairs.map(
    (_, id) => update.items.find((route) => route.id === id)!.points
  )
  const frames = Object.fromEntries(
    Object.entries(groups ?? {}).map(([id, { nodes }]) => {
      const inside = nodes.map((node) => boxes[node]!)
      return [
        id,
        {
          left: Math.min(...inside.map(({ left }) => left)) - padding.left,
          right: Math.max(...inside.map(({ right }) => right)) + padding.right,
          top: Math.min(...inside.map(({ top }) => top)) - padding.top,
          bottom:
            Math.max(...inside.map(({ bottom }) => bottom)) + padding.bottom
        }
      ]
    })
  )
  return { result, at, boxes, lines, frames }
}

const meet = (a: Box, b: Box, room = 0.001) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > room &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > room
const boxOfLine = (a: Point, b: Point): Box => ({
  left: Math.min(a.x, b.x) - 0.01,
  right: Math.max(a.x, b.x) + 0.01,
  top: Math.min(a.y, b.y) - 0.01,
  bottom: Math.max(a.y, b.y) + 0.01
})
/** Boxes that a line runs through. */
const hits = (line: readonly Point[], boxes: readonly Box[]) =>
  boxes.filter((box) =>
    line.slice(1).some((b, index) => meet(boxOfLine(line[index]!, b), box))
  )

function expectCleanPicture(
  pairs: readonly (readonly [number, number])[],
  { at, boxes, lines }: Awaited<ReturnType<typeof arrange>>
) {
  boxes.forEach((box, index) =>
    expect(boxes.slice(0, index).filter((other) => meet(box, other))).toEqual(
      []
    )
  )
  lines.forEach((line, index) => {
    const [source, target] = pairs[index]!
    expect(line[0]).toEqual(at[source])
    expect(line.at(-1)).toEqual(at[target])
    for (const [step, b] of line.slice(1).entries()) {
      const a = line[step]!
      expect(Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeLessThan(
        1e-6
      )
    }
    const others = boxes.filter((_, node) => node !== source && node !== target)
    expect(hits(line, others)).toEqual([])
  })
}

describe('createOrthogonalLayout', () => {
  it.each([
    ['a small network', 12, 1],
    ['a network', 40, 2],
    ['a larger network', 90, 3]
  ])('draws %s with right angles around all nodes', async (_, count, seed) => {
    const pairs = network(count, seed)
    expectCleanPicture(pairs, await arrange(count, pairs))
  })

  it('draws cards of different sizes', async () => {
    const pairs = network(40, 4)
    const sizeOf = (node: number) => ({
      width: 80 + (node % 5) * 60,
      height: 30 + (node % 7) * 40
    })
    expectCleanPicture(pairs, await arrange(40, pairs, { sizeOf }))
  })

  it('puts linked nodes in one row or column', async () => {
    const chain = [0, 1, 2, 3].map((node) => [node, node + 1] as const)
    const { lines } = await arrange(5, chain)
    expect(lines.filter((line) => line.length === 2).length).toBeGreaterThan(2)
    // A square needs no bend at all.
    const square = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0]
    ] as const
    for (const line of (await arrange(4, square)).lines)
      expect(line).toHaveLength(2)
  })

  it('gives every edge a line of its own', async () => {
    const pairs = [
      [0, 1],
      [1, 0],
      [0, 1],
      [0, 2],
      [1, 2]
    ] as const
    const { lines } = await arrange(3, pairs, { edgeGap: 10 })
    const keys = lines.map((line) => JSON.stringify([...line.slice(1, -1)]))
    expect(new Set(keys.slice(0, 3)).size).toBe(3)
  })

  const star = (hub: number, first: number, count: number) =>
    Array.from({ length: count }, (_, index) => [hub, first + index] as const)
  const crossings = (lines: readonly (readonly Point[])[]) => {
    const pieces = lines.flatMap((line, edge) =>
      line.slice(1).map((b, index) => ({ edge, a: line[index]!, b }))
    )
    const isBetween = (value: number, a: number, b: number) =>
      value > Math.min(a, b) + 0.01 && value < Math.max(a, b) - 0.01
    let count = 0
    for (const flat of pieces)
      for (const upright of pieces)
        if (
          flat.edge !== upright.edge &&
          Math.abs(flat.a.y - flat.b.y) < 0.01 &&
          Math.abs(upright.a.x - upright.b.x) < 0.01 &&
          isBetween(upright.a.x, flat.a.x, flat.b.x) &&
          isBetween(flat.a.y, upright.a.y, upright.b.y)
        )
          count++
    return count
  }

  it.each([7, 12, 24, 40])(
    'puts %i leaves of a node in rows at a shared line',
    async (count) => {
      const pairs = star(0, 1, count)
      const picture = await arrange(count + 1, pairs)
      expectCleanPicture(pairs, picture)
      expect(crossings(picture.lines)).toBe(0)
      for (const line of picture.lines) expect(line.length).toBeLessThan(4)
      const { width, height } = picture.result.bounds!
      expect(width / height).toBeLessThan(4)
      expect(height / width).toBeLessThan(2)
    }
  )

  it.each([3, 5, 8])(
    'draws %i ways between two nodes side by side without a crossing',
    async (count) => {
      // Every second way has two nodes. The two ends are linked as well.
      const pairs: [number, number][] = [[0, 1]]
      let next = 2
      for (let way = 0; way < count; way++) {
        pairs.push([0, next])
        if (way % 2) pairs.push([next, ++next])
        pairs.push([next++, 1])
      }
      const picture = await arrange(next, pairs)
      expectCleanPicture(pairs, picture)
      expect(crossings(picture.lines)).toBe(0)
      for (const line of picture.lines) expect(line.length).toBeLessThan(4)
    }
  )

  it('leads other edges around leaves and ways, also in open groups', async () => {
    const hubs = 6
    const pairs: (readonly [number, number])[] = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [0, 3]
    ]
    let next = hubs
    const members: number[][] = []
    for (let hub = 0; hub < hubs - 2; hub++) {
      const count = 5 + hub * 4
      pairs.push(...star(hub, next, count))
      members.push([hub, ...star(hub, next, count).map(([, leaf]) => leaf)])
      next += count
    }
    for (let way = 0; way < 4; way++) {
      pairs.push([next, 4], [5, next])
      next++
    }
    const sizeOf = (node: number) => ({
      width: 60 + (node % 5) * 30,
      height: 30 + (node % 3) * 25
    })
    for (const groups of [
      undefined,
      { a: { nodes: members[1]! }, b: { nodes: members[3]!.slice(0, 12) } }
    ])
      expectCleanPicture(
        pairs,
        await arrange(next, pairs, { sizeOf, ...(groups ? { groups } : {}) })
      )
  })

  it('makes room where many edges run side by side', async () => {
    // The gap also decides which of several arrangements is best, so one graph
    // alone may come out smaller.
    const area = async (edgeGap: number) => {
      let sum = 0
      for (const count of [10, 12, 14, 16]) {
        // So many nodes that all know the first three.
        const pairs = Array.from(
          { length: count },
          (_, index) => index + 3
        ).flatMap((node) => [0, 1, 2].map((hub) => [hub, node] as const))
        const picture = await arrange(count + 3, pairs, { edgeGap })
        expectCleanPicture(pairs, picture)
        const { width, height } = picture.result.bounds!
        sum += width * height
      }
      return sum
    }
    expect(await area(24)).toBeGreaterThan(1.05 * (await area(4)))
  })

  it('keeps open groups apart and leads other edges around them', async () => {
    const pairs = [...network(36, 5), [0, 35], [3, 30], [7, 20]] as [
      number,
      number
    ][]
    const members = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, index) => from + index)
    const groups = {
      a: { nodes: members(0, 14) },
      inner: { nodes: members(8, 14), parent: 'a' },
      b: { nodes: members(14, 24) },
      c: { nodes: members(24, 32) }
    }
    const picture = await arrange(36, pairs, { groups })
    expectCleanPicture(pairs, picture)
    const { frames, boxes, lines } = picture
    for (const [one, other] of [
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'c']
    ])
      expect(meet(frames[one!]!, frames[other!]!)).toBe(false)
    for (const [id, { nodes }] of Object.entries(groups)) {
      const frame = frames[id]!
      boxes.forEach((box, node) => {
        if (!nodes.includes(node)) expect(meet(frame, box)).toBe(false)
      })
      lines.forEach((line, index) => {
        if (!pairs[index]!.some((node) => nodes.includes(node)))
          expect(hits(line, [frame])).toEqual([])
      })
    }
    const [outer, inner] = [frames.a!, frames.inner!]
    expect(inner.left).toBeGreaterThanOrEqual(outer.left)
    expect(inner.right).toBeLessThanOrEqual(outer.right)
    expect(inner.top).toBeGreaterThanOrEqual(outer.top)
    expect(inner.bottom).toBeLessThanOrEqual(outer.bottom)
  })

  it('returns the same picture for the same graph', async () => {
    const pairs = network(30, 6)
    const [first, second] = [await arrange(30, pairs), await arrange(30, pairs)]
    expect(second.result).toEqual(first.result)
  })

  it('centers the picture and accepts a graph without edges or nodes', async () => {
    const { result } = await arrange(5, [], { center: { x: 500, y: -20 } })
    const { minX, maxX, minY, maxY } = result.bounds!
    expect((minX + maxX) / 2).toBeCloseTo(500)
    expect((minY + maxY) / 2).toBeCloseTo(-20)
    expect((await arrange(0, [])).result.positions).toEqual([])
  })

  it('works without space between nodes', async () => {
    const pairs = network(12, 7)
    const { boxes, lines } = await arrange(12, pairs, {
      nodeGap: 0,
      edgeGap: 0
    })
    boxes.forEach((box, index) =>
      expect(boxes.slice(0, index).some((other) => meet(box, other))).toBe(
        false
      )
    )
    expect(lines.every((line) => line.length >= 2)).toBe(true)
  })

  it('rejects unusable options and compares usable ones', () => {
    expect(() => createOrthogonalLayout({ nodeGap: -1 })).toThrow('nodeGap')
    expect(() => createOrthogonalLayout({ edgeGap: Number.NaN })).toThrow(
      'edgeGap'
    )
    expect(
      isSameLayoutConfiguration(
        createOrthogonalLayout({ edgeGap: 8 }),
        createOrthogonalLayout({ edgeGap: 8 })
      )
    ).toBe(true)
    expect(
      isSameLayoutConfiguration(
        createOrthogonalLayout({ edgeGap: 8 }),
        createOrthogonalLayout()
      )
    ).toBe(false)
  })

  it('stops when nobody needs the result any more', async () => {
    const pairs = network(300, 8)
    const snapshot = createGraphStore({
      nodes: Array.from({ length: 300 }, (_, id) => ({ id })),
      edges: pairs.map(([source, target], id) => ({ id, source, target }))
    }).snapshot()
    const controller = new AbortController()
    const run = createOrthogonalLayout().run(snapshot, {
      output: { edgeRoutes: 'required' },
      signal: controller.signal
    })
    controller.abort()
    const error: unknown = await run.catch((reason: unknown) => reason)
    expect(isLayoutAbortError(error)).toBe(true)
  })

  it('draws its routes in the engine, with the sizes of the nodes', async () => {
    const graph: RawGraph = {
      nodes: Array.from({ length: 20 }, (_, id) => ({
        id,
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 120, height: 50 }
        }
      })),
      edges: network(20, 9).map(([source, target], id) => ({
        id,
        source,
        target
      }))
    }
    const engine = createGraphEngine({
      graph,
      layout: createOrthogonalLayout()
    })
    await engine.runLayout()
    expect(engine.getLayoutArtifacts().edgeRoutes!.length).toBeGreaterThan(0)
    const { nodes } = engine.snapshot()
    for (const [index, { position: a }] of nodes.entries())
      for (const { position: b } of nodes.slice(0, index))
        expect(
          Math.abs(a!.x - b!.x) >= 120 || Math.abs(a!.y - b!.y) >= 50
        ).toBe(true)
    engine.destroy()
  })
})
