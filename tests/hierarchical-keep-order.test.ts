import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type GraphSnapshot,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGridLayout,
  createHierarchicalLayout,
  createLayoutPipeline,
  createLayoutWorkerInput,
  type HierarchicalLayoutDirection,
  type HierarchicalLayoutOptions,
  type LayoutCapabilities,
  type LayoutGeometrySnapshot,
  type LayoutGroup,
  type LayoutResult
} from '@graphspotlight/layouts'

function random(seed: number): () => number {
  let state = seed * 7919 + 1
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

const graphOf = (
  ids: readonly string[],
  links: readonly string[]
): RawGraph => ({
  nodes: ids.map((id) => ({ id })),
  edges: links.map((id) => {
    const [source, target] = id.split('>')
    return { id, source: source!, target: target!, directed: true }
  })
})
const snapshotOf = (graph: RawGraph) => createGraphStore(graph).snapshot()

/** Dependencies between 40 nodes, on request with some edges that lead back. */
function randomGraph(seed: number, cycles: boolean) {
  const next = random(seed)
  const pick = (count: number) => Math.floor(next() * count)
  const ids = Array.from({ length: 40 }, (_, index) => `n${index}`)
  const links = new Set<string>()
  while (links.size < 52) {
    const a = pick(40)
    const b = pick(40)
    if (a === b) continue
    const [from, to] =
      cycles && next() < 0.15 ? [a, b] : [a, b].sort((x, y) => x - y)
    links.add(`n${from}>n${to}`)
  }
  return { ids, links: [...links], pick }
}

const across = (point: Point, direction: HierarchicalLayoutDirection) =>
  direction === 'TB' || direction === 'BT' ? point.x : point.y
const along = (point: Point, direction: HierarchicalLayoutDirection) =>
  direction === 'TB' || direction === 'BT' ? point.y : point.x

/** Pairs that shared a layer before and after, and those that changed places. */
function comparePairs(
  before: LayoutResult,
  after: LayoutResult,
  direction: HierarchicalLayoutDirection = 'TB'
) {
  const old = new Map(
    before.positions.map(({ key, position }) => [key, position])
  )
  const nodes = after.positions.flatMap(({ key, position }) => {
    const was = old.get(key)
    return was ? [{ was, is: position }] : []
  })
  let pairs = 0
  let swapped = 0
  for (const [index, a] of nodes.entries())
    for (const b of nodes.slice(0, index)) {
      if (Math.abs(along(a.was, direction) - along(b.was, direction)) > 1e-6)
        continue
      if (Math.abs(along(a.is, direction) - along(b.is, direction)) > 1e-6)
        continue
      pairs++
      const was = across(a.was, direction) - across(b.was, direction)
      const is = across(a.is, direction) - across(b.is, direction)
      if (was * is < 0) swapped++
    }
  return { pairs, swapped }
}

const cardSize = { width: 90, height: 36 }
function cards(snapshot: GraphSnapshot): LayoutGeometrySnapshot {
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
      size: cardSize,
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    })),
    labels: []
  }
}
interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}
const overlap = (a: Box, b: Box) =>
  a.left < b.right - 1e-6 &&
  b.left < a.right - 1e-6 &&
  a.top < b.bottom - 1e-6 &&
  b.top < a.bottom - 1e-6
const cardAt = ({ x, y }: Point): Box => ({
  left: x - cardSize.width / 2,
  top: y - cardSize.height / 2,
  right: x + cardSize.width / 2,
  bottom: y + cardSize.height / 2
})
function overlaps(boxes: readonly Box[]): number {
  return boxes.reduce(
    (sum, box, index) =>
      sum + boxes.slice(0, index).filter((other) => overlap(box, other)).length,
    0
  )
}

const routesOf = ({ edgeRoutes }: LayoutResult) =>
  edgeRoutes?.mode === 'replace' ? edgeRoutes.items : []

describe('hierarchical layout with keepOrder', () => {
  it.each([
    ['without cycles', false],
    ['with cycles', true]
  ])(
    'keeps the places of pairs after a node is added or removed, %s',
    (_, cycles) => {
      const total = {
        added: { pairs: 0, swapped: 0, swappedAnew: 0 },
        removed: { pairs: 0, swapped: 0, swappedAnew: 0 }
      }
      for (let seed = 1; seed <= 12; seed++) {
        const { ids, links, pick } = randomGraph(seed, cycles)
        const first = createHierarchicalLayout().run(
          snapshotOf(graphOf(ids, links))
        )
        const gone = `n${pick(40)}`
        const changes = {
          added: graphOf(
            ['new', ...ids],
            [`n${pick(20)}>new`, `new>n${20 + pick(20)}`, ...links]
          ),
          removed: graphOf(
            ids.filter((id) => id !== gone),
            links.filter((link) => !link.split('>').includes(gone))
          )
        }
        for (const change of ['added', 'removed'] as const) {
          const snapshot = snapshotOf(changes[change])
          const kept = createHierarchicalLayout({ keepOrder: true }).run(
            snapshot,
            {
              previousPositions: first.positions
            }
          )
          const { pairs, swapped } = comparePairs(first, kept)
          total[change].pairs += pairs
          total[change].swapped += swapped
          total[change].swappedAnew += comparePairs(
            first,
            createHierarchicalLayout().run(snapshot)
          ).swapped
        }
      }
      for (const { pairs, swapped, swappedAnew } of Object.values(total)) {
        expect(pairs).toBeGreaterThan(1000)
        expect(swapped / pairs).toBeLessThan(0.005)
        expect(swappedAnew / pairs).toBeGreaterThan(0.1)
      }
    }
  )

  it.each<HierarchicalLayoutDirection>(['TB', 'BT', 'LR', 'RL'])(
    'keeps the order of siblings in %s, whatever the order of the input',
    (direction) => {
      const layout = createHierarchicalLayout({ direction, keepOrder: true })
      const first = layout.run(
        snapshotOf(
          graphOf(['root', 'a', 'b', 'c'], ['root>a', 'root>b', 'root>c'])
        )
      )
      const second = layout.run(
        snapshotOf(
          graphOf(
            ['d', 'c', 'b', 'a', 'root'],
            ['root>d', 'root>c', 'root>b', 'root>a']
          )
        ),
        { previousPositions: first.positions }
      )
      expect(comparePairs(first, second, direction)).toEqual({
        pairs: 3,
        swapped: 0
      })
    }
  )

  it('keeps the direction of a cycle when a new edge enters it elsewhere', () => {
    const layout = createHierarchicalLayout({ keepOrder: true })
    const y = (result: LayoutResult, id: string) =>
      result.positions.find((node) => node.id === id)!.position.y
    const first = layout.run(
      snapshotOf(graphOf(['a', 'b', 'c'], ['a>b', 'b>c', 'c>a']))
    )
    const second = layout.run(
      snapshotOf(
        graphOf(['new', 'c', 'b', 'a'], ['new>c', 'c>a', 'b>c', 'a>b'])
      ),
      { previousPositions: first.positions }
    )
    for (const result of [first, second]) {
      expect(y(result, 'a')).toBeLessThan(y(result, 'b'))
      expect(y(result, 'b')).toBeLessThan(y(result, 'c'))
    }
  })

  it('leaves separate parts where they were', () => {
    const layout = createHierarchicalLayout({ keepOrder: true })
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const links = ['a>b', 'c>d', 'e>f']
    const first = layout.run(snapshotOf(graphOf(ids, links)))
    const second = layout.run(
      snapshotOf(graphOf(['x', 'y', ...[...ids].reverse()], ['x>y', ...links])),
      { previousPositions: first.positions }
    )
    const places = new Map(
      second.positions.map(({ id, position }) => [id, position])
    )
    for (const { id, position } of first.positions)
      expect(places.get(id)).toEqual(position)
  })

  it('keeps every place in the order when nothing changed', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { ids, links } = randomGraph(seed, seed % 2 === 0)
      const snapshot = snapshotOf(graphOf(ids, links))
      const layout = createHierarchicalLayout({ keepOrder: true })
      const first = layout.run(snapshot)
      const second = layout.run(snapshot, {
        previousPositions: first.positions
      })
      expect(comparePairs(first, second).swapped).toBe(0)
    }
  })

  it.each(['direct', 'orthogonal'] as const)(
    'keeps the order with open groups, cycles and %s edges, and nothing overlaps',
    (edgeRouting) => {
      const padding = { top: 24, right: 12, bottom: 12, left: 12 }
      const total = { pairs: 0, swapped: 0 }
      for (let seed = 1; seed <= 12; seed++) {
        const { ids, links, pick } = randomGraph(seed, true)
        const options: HierarchicalLayoutOptions = {
          edgeRouting,
          keepOrder: true
        }
        const run = (
          graph: RawGraph,
          previousPositions?: LayoutResult['positions']
        ) => {
          const snapshot = snapshotOf(graph)
          const members = (from: number) =>
            snapshot.nodes
              .filter(({ id }) => {
                const index = Number(String(id).slice(1))
                return index >= from && index < from + 8
              })
              .map(({ key }) => key)
          const groups: LayoutGroup[] = [4, 20].map((from) => ({
            id: `group ${from}`,
            nodeKeys: members(from),
            padding
          }))
          const result = createHierarchicalLayout(options).run(snapshot, {
            geometry: cards(snapshot),
            groups,
            output: { edgeRoutes: 'required' },
            ...(previousPositions && { previousPositions })
          })
          return { result, groups }
        }
        const first = run(graphOf(ids, links))
        const second = run(
          graphOf(
            ['x', ...ids],
            [`n${pick(20)}>x`, `x>n${pick(20)}`, ...links]
          ),
          first.result.positions
        )
        const { pairs, swapped } = comparePairs(first.result, second.result)
        total.pairs += pairs
        total.swapped += swapped

        const { result, groups } = second
        const places = new Map(
          result.positions.map(({ id, position }) => [id, position])
        )
        expect(routesOf(result).length).toBeGreaterThan(0)
        for (const { id, points } of routesOf(result)) {
          const [source, target] = String(id).split('>')
          expect(points[0]).toEqual(places.get(source!))
          expect(points.at(-1)).toEqual(places.get(target!))
        }
        const boxes = new Map(
          result.positions.map(({ key, position }) => [key, cardAt(position)])
        )
        expect(overlaps([...boxes.values()])).toBe(0)
        const frames = groups.map(({ nodeKeys }) => {
          const own = nodeKeys.map((key) => boxes.get(key)!)
          return {
            left: Math.min(...own.map((box) => box.left)) - padding.left,
            top: Math.min(...own.map((box) => box.top)) - padding.top,
            right: Math.max(...own.map((box) => box.right)) + padding.right,
            bottom: Math.max(...own.map((box) => box.bottom)) + padding.bottom
          }
        })
        const loose = [...boxes].flatMap(([key, box]) =>
          groups.some(({ nodeKeys }) => nodeKeys.includes(key)) ? [] : [box]
        )
        expect(overlaps([...frames, ...loose])).toBe(0)
      }
      expect(total.pairs).toBeGreaterThan(500)
      expect(total.swapped / total.pairs).toBeLessThan(0.005)
    }
  )

  it('joins every route to its nodes when an edge of a pair leads back', () => {
    const layout = createHierarchicalLayout({ keepOrder: true })
    const first = layout.run(snapshotOf(graphOf(['a', 'b'], ['a>b'])))
    const second = layout.run(
      snapshotOf(graphOf(['b', 'a', 'c'], ['b>a', 'a>b', 'b>c', 'c>a', 'a>a'])),
      {
        previousPositions: first.positions,
        output: { edgeRoutes: 'required' }
      }
    )
    const places = new Map(
      second.positions.map(({ id, position }) => [id, position])
    )
    // The other edges are straight, so they need no route.
    expect(routesOf(second).length).toBeGreaterThan(0)
    for (const { id, points } of routesOf(second)) {
      const [source, target] = String(id).split('>')
      expect(points[0]).toEqual(places.get(source!))
      expect(points.at(-1)).toEqual(places.get(target!))
    }
  })

  it('ignores the previous picture without the option and when no node is in it', () => {
    const { ids, links } = randomGraph(3, false)
    const snapshot = snapshotOf(graphOf(ids, links))
    const plain = createHierarchicalLayout()
    const previousPositions = plain
      .run(snapshot)
      .positions.map((node, index) => ({
        ...node,
        position: { x: -index * 100, y: 0 }
      }))
    expect(plain.run(snapshot, { previousPositions }).positions).toEqual(
      plain.run(snapshot).positions
    )
    const others = createHierarchicalLayout().run(
      snapshotOf(graphOf(['x', 'y'], ['x>y']))
    )
    expect(
      createHierarchicalLayout({ keepOrder: true }).run(snapshot, {
        previousPositions: others.positions
      }).positions
    ).toEqual(plain.run(snapshot).positions)
  })

  it('says whether it reads the previous picture', () => {
    for (const keepOrder of [true, false]) {
      const layout = createHierarchicalLayout({ keepOrder })
      expect(layout.options.keepOrder).toBe(keepOrder)
      expect(layout.capabilities.previousPositions).toBe(keepOrder)
    }
    const capabilities: LayoutCapabilities = createHierarchicalLayout({
      keepOrder: true
    }).capabilities
    expect(capabilities.previousPositions).toBe(true)
  })

  it('copies the previous picture into the input of a Worker', () => {
    const snapshot = snapshotOf(graphOf(['a', 'b'], ['a>b']))
    const previousPositions = createHierarchicalLayout().run(snapshot).positions
    const input = createLayoutWorkerInput(snapshot, { previousPositions })
    expect(input.previousPositions).toEqual(previousPositions)
    expect(input.previousPositions).not.toBe(previousPositions)
    expect(createLayoutWorkerInput(snapshot, {})).not.toHaveProperty(
      'previousPositions'
    )
  })

  it('rejects a value that is not a boolean', () => {
    expect(() =>
      createHierarchicalLayout({ keepOrder: 'yes' as unknown as boolean })
    ).toThrow(/keepOrder/)
  })
})

describe('the previous picture in the engine', () => {
  const before = graphOf(
    ['root', 'a', 'b', 'c'],
    ['root>a', 'root>b', 'root>c']
  )
  const after = graphOf(
    ['c', 'new', 'b', 'a', 'root'],
    ['root>c', 'root>new', 'root>b', 'root>a']
  )
  const order = (snapshot: GraphSnapshot, ids = ['a', 'b', 'c']) =>
    snapshot.nodes
      .filter(({ id }) => ids.includes(String(id)))
      .sort((a, b) => a.position!.x - b.position!.x)
      .map(({ id }) => id)

  it('follows a replaced graph, and a second one that never got a layout', async () => {
    const engine = createGraphEngine({ graph: before })
    const layout = createHierarchicalLayout({ keepOrder: true })
    await engine.startLayout(layout).finished
    const first = order(engine.snapshot())
    engine.loadGraph(after)
    engine.loadGraph(after)
    expect(engine.snapshot().nodes[0]!.position).toBeNull()
    await engine.startLayout(layout).finished
    expect(order(engine.snapshot())).toEqual(first)
    engine.destroy()
  })

  it('follows nodes that the reader moved', async () => {
    const engine = createGraphEngine({ graph: before })
    const layout = createHierarchicalLayout({ keepOrder: true })
    await engine.startLayout(layout).finished
    const [left, middle, right] = order(engine.snapshot())
    const place = engine
      .snapshot()
      .nodes.find(({ id }) => id === right)!.position!
    engine.updateNodePosition(left!, { x: place.x + 200, y: place.y })
    engine.loadGraph(after)
    await engine.startLayout(layout).finished
    expect(order(engine.snapshot())).toEqual([middle, right, left])
    engine.destroy()
  })

  it('starts anew after another layout', async () => {
    const seen: unknown[] = []
    const hierarchy = createHierarchicalLayout({ keepOrder: true })
    const layout = {
      name: hierarchy.name,
      capabilities: hierarchy.capabilities,
      run: (...[graph, context]: Parameters<typeof hierarchy.run>) => {
        seen.push(context?.previousPositions?.length)
        return hierarchy.run(graph, context)
      }
    }
    const engine = createGraphEngine({ graph: before })
    await engine.startLayout(layout).finished
    await engine.startLayout(layout).finished
    await engine.startLayout(createGridLayout()).finished
    await engine.startLayout(layout).finished
    expect(seen).toEqual([undefined, 4, undefined])
    engine.destroy()
  })

  it('reaches the hierarchical layout inside a pipeline', async () => {
    const engine = createGraphEngine({ graph: before })
    const layout = createLayoutPipeline({
      positions: { layout: createHierarchicalLayout({ keepOrder: true }) }
    })
    expect(layout.capabilities.previousPositions).toBe(true)
    await engine.startLayout(layout).finished
    const first = order(engine.snapshot())
    engine.loadGraph(after)
    await engine.startLayout(layout).finished
    expect(order(engine.snapshot())).toEqual(first)
    engine.destroy()
  })
})
