import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type GraphId
} from '@graphspotlight/core'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  type GraphLayout
} from '@graphspotlight/layouts'

const engines: GraphEngine[] = []
afterEach(() => engines.splice(0).forEach((engine) => engine.destroy()))

const CLOSED = { width: 120, height: 24 }
const OPEN = { width: 120, height: 320 }
type Place = readonly [x: number, y: number]

/** Cards of the closed size at these places. */
async function start(
  places: Readonly<Record<string, Place>>,
  links: readonly (readonly [string, string])[] = [],
  options: Parameters<typeof createGraphEngine>[0] = {}
) {
  const engine = createGraphEngine({
    graph: {
      nodes: Object.entries(places).map(([id, [x, y]]) => ({
        id,
        position: { x, y }
      })),
      edges: links.map(([source, target]) => ({
        id: source + target,
        source,
        target
      }))
    },
    makeRoom: true,
    ...options
  })
  engines.push(engine)
  resize(engine, Object.keys(places), CLOSED)
  await ready()
  return engine
}
const ready = async () => {
  await vi.dynamicImportSettled()
  await Promise.resolve()
}
function resize(
  engine: GraphEngine,
  ids: readonly GraphId[],
  size: { width: number; height: number }
) {
  engine.updateNodeMeasurements(ids.map((id) => ({ id, ...size })))
}
const change = async (...args: Parameters<typeof resize>) => {
  resize(...args)
  await Promise.resolve()
}
const placesOf = (engine: GraphEngine): Record<string, Place> =>
  Object.fromEntries(
    engine
      .snapshot()
      .nodes.map(({ key, position }) => [key, [position!.x, position!.y]])
  )
function overlapsIn(engine: GraphEngine): string[] {
  const sizes = new Map(
    engine.getNodeMeasurements().map((size) => [String(size.id), size])
  )
  const boxes = engine.viewSnapshot().nodes.map(({ key, position }) => ({
    key,
    ...position!,
    ...sizes.get(key)!
  }))
  return boxes.flatMap((a, index) =>
    boxes
      .slice(index + 1)
      .filter(
        (b) =>
          Math.abs(a.x - b.x) * 2 < a.width + b.width &&
          Math.abs(a.y - b.y) * 2 < a.height + b.height
      )
      .map((b) => `${a.key}/${b.key}`)
  )
}

/** Three layers from top to bottom. */
const layers = {
  a: [0, 0],
  b: [-100, 100],
  c: [100, 100],
  d: [-100, 200],
  e: [100, 200]
} as const
const tree = [
  ['a', 'b'],
  ['a', 'c'],
  ['b', 'd'],
  ['c', 'e']
] as const
/** No layers and no edges. Only `near` is below `a`. */
const scattered = {
  a: [0, 0],
  near: [10, 60],
  left: [-190, 13],
  right: [170, -27],
  far: [330, 150],
  away: [-350, 170]
} as const

describe('makeRoom for nodes that grow', () => {
  it('moves the layers below down together and back', async () => {
    const engine = await start(layers, tree)
    await change(engine, ['b'], OPEN)
    expect(placesOf(engine)).toEqual({
      a: [0, 0],
      // The top edge stays under the pointer.
      b: [-100, 248],
      c: [100, 100],
      d: [-100, 496],
      e: [100, 496]
    })
    // A second card of the same layer has room already.
    await change(engine, ['c'], OPEN)
    expect(placesOf(engine).e).toEqual([100, 496])
    expect(overlapsIn(engine)).toEqual([])
    await change(engine, ['b'], CLOSED)
    expect(placesOf(engine).d).toEqual([-100, 496])
    await change(engine, ['c'], CLOSED)
    expect(placesOf(engine)).toEqual(layers)
  })

  it('moves the layers to the right in a graph from left to right', async () => {
    const turned = Object.fromEntries(
      Object.entries(layers).map(([id, [x, y]]) => [id, [y * 2, x]] as const)
    )
    const engine = await start(turned, tree)
    await change(engine, ['b'], { width: 300, height: 24 })
    expect(placesOf(engine)).toMatchObject({
      a: [0, 0],
      b: [290, -100],
      c: [200, 100],
      d: [580, -100],
      e: [580, 100]
    })
  })

  it('moves only what is in the way without layers', async () => {
    const engine = await start(scattered)
    await change(engine, ['a'], { width: 120, height: 90 })
    const { near, a, ...others } = placesOf(engine)
    expect(a).toEqual([0, 33])
    expect(near).not.toEqual(scattered.near)
    expect(overlapsIn(engine)).toEqual([])
    expect(scattered).toMatchObject(others)
    await change(engine, ['a'], CLOSED)
    expect(placesOf(engine)).toEqual(scattered)
  })

  it('does nothing for the first size of a card, or when it is off', async () => {
    const late = createGraphEngine({
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 0, y: 60 } }
        ]
      },
      makeRoom: true
    })
    engines.push(late)
    await ready()
    await change(late, ['a'], OPEN)
    expect(placesOf(late)).toEqual({ a: [0, 0], b: [0, 60] })

    const engine = await start(layers, tree, { makeRoom: false })
    await change(engine, ['b'], OPEN)
    expect(placesOf(engine)).toEqual(layers)
    engine.setMakeRoom(true)
    await ready()
    await change(engine, ['c'], OPEN)
    expect(placesOf(engine).c).toEqual([100, 248])
    engine.setMakeRoom(false)
    await change(engine, ['c'], CLOSED)
    expect(placesOf(engine).c).toEqual([100, 248])
    expect(() => engine.setMakeRoom('yes' as never)).toThrow(
      'makeRoom must be boolean.'
    )
  })

  it('moves once for several cards that grow together', async () => {
    const engine = await start(layers, tree)
    const moves = vi.fn()
    engine.on('graph:changed', moves)
    for (const id of ['a', 'b', 'c']) resize(engine, [id], OPEN)
    await Promise.resolve()
    expect(moves).toHaveBeenCalledOnce()
    expect(overlapsIn(engine)).toEqual([])
  })

  it('leaves pinned nodes in place', async () => {
    const engine = await start(layers, tree, { pinnedNodeIds: ['b', 'e'] })
    await change(engine, ['b'], OPEN)
    const places = placesOf(engine)
    expect(places.b).toEqual(layers.b)
    expect(places.e).toEqual(layers.e)
    // A pinned card grows to both sides.
    expect(places.a![1]).toBeLessThan(0)
    expect(overlapsIn(engine)).toEqual([])
    await change(engine, ['b'], CLOSED)
    expect(placesOf(engine)).toEqual(layers)
  })

  it('leaves a node where it is when someone pins it in between', async () => {
    const engine = await start(layers, tree)
    await change(engine, ['b'], OPEN)
    engine.pinNodes(['b', 'd'])
    await change(engine, ['b'], CLOSED)
    expect(placesOf(engine)).toEqual({
      ...layers,
      b: [-100, 248],
      d: [-100, 496]
    })
  })

  it('waits for the end of a drag', async () => {
    const engine = await start(layers, tree)
    engine.setInteractionState({ draggingNodeId: 'a' })
    await change(engine, ['b'], OPEN)
    expect(placesOf(engine)).toEqual(layers)
    engine.setInteractionState({ draggingNodeId: null })
    engine.reportMove([])
    await Promise.resolve()
    expect(placesOf(engine).d).toEqual([-100, 496])
  })

  it('keeps what a person moved in between, and frees it', async () => {
    const engine = await start(layers, tree)
    await change(engine, ['b'], OPEN)
    // Where `e` will want to go back to.
    engine.updateNodePosition('d', { x: 110, y: 210 })
    await change(engine, ['b'], CLOSED)
    const places = placesOf(engine)
    expect(places.d).toEqual([110, 210])
    expect(places.b).toEqual(layers.b)
    expect(overlapsIn(engine)).toEqual([])
  })

  it('follows a grown card that a person moved', async () => {
    const engine = await start(layers, tree)
    await change(engine, ['b'], OPEN)
    engine.updateNodePosition('b', { x: -400, y: 300 })
    await change(engine, ['b'], CLOSED)
    // Its top edge stays again, and the others go back.
    expect(placesOf(engine)).toEqual({ ...layers, b: [-400, 152] })
  })

  it('keeps new nodes clear when the others go back', async () => {
    const engine = await start(layers, tree)
    await change(engine, ['b'], OPEN)
    const { nodes, edges } = engine.snapshot()
    engine.loadGraph({
      nodes: [
        ...nodes.map(({ id, position }) => ({ id, position: position! })),
        { id: 'new', position: { x: 100, y: 205 } }
      ],
      edges: edges.map(({ id, source, target }) => ({ id, source, target }))
    })
    resize(engine, ['a', 'c', 'd', 'e', 'new'], CLOSED)
    resize(engine, ['b'], OPEN)
    await Promise.resolve()
    await change(engine, ['b'], CLOSED)
    expect(placesOf(engine).new).toEqual([100, 205])
    expect(placesOf(engine).d).toEqual(layers.d)
    expect(overlapsIn(engine)).toEqual([])
  })

  it('keeps nodes aside when the app loads its own places again', async () => {
    const engine = await start(layers, tree)
    await change(engine, ['b'], OPEN)
    const moved = placesOf(engine)
    engine.loadGraph({
      nodes: Object.entries(layers).map(([id, [x, y]]) => ({
        id,
        label: 'New name',
        position: { x, y }
      })),
      edges: []
    })
    expect(placesOf(engine)).toEqual(moved)
  })

  it('makes room when the data gives a node a larger size', async () => {
    const graph = (height: number) => ({
      nodes: Object.entries(layers).map(([id, [x, y]]) => ({
        id,
        position: { x, y },
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]: {
            width: 120,
            height: id === 'b' ? height : 24
          }
        }
      }))
    })
    const engine = createGraphEngine({ graph: graph(24), makeRoom: true })
    engines.push(engine)
    await ready()
    engine.loadGraph(graph(320))
    await Promise.resolve()
    expect(placesOf(engine).d).toEqual([-100, 496])
    engine.loadGraph(graph(24))
    await Promise.resolve()
    expect(placesOf(engine)).toEqual(layers)
  })

  it('starts over with the places of a new layout', async () => {
    const layout: GraphLayout = createHierarchicalLayout()
    const engine = await start(layers, tree, { layout })
    await change(engine, ['b'], OPEN)
    await engine.runLayout()
    const arranged = placesOf(engine)
    expect(overlapsIn(engine)).toEqual([])
    // The layout has room for the open card, so nothing has to move.
    await change(engine, ['b'], CLOSED)
    const { b, ...others } = placesOf(engine)
    expect(b).toBeDefined()
    expect(arranged).toMatchObject(others)
    await change(engine, ['b'], OPEN)
    expect(placesOf(engine)).toEqual(arranged)
  })

  it('keeps the bends of edges', async () => {
    const chain = {
      a: [0, 0],
      b: [0, 100],
      c: [0, 200],
      d: [150, 100]
    } as const
    const engine = await start(
      chain,
      [
        ['a', 'b'],
        ['b', 'c'],
        ['a', 'c']
      ],
      { layout: createHierarchicalLayout() }
    )
    await engine.runLayout()
    const routes = () =>
      new Map(
        engine
          .getLayoutArtifacts()
          .edgeRoutes!.map(({ key, points }) => [key, points])
      )
    const before = routes()
    expect(before.get('ac')!.length).toBeGreaterThan(2)
    await change(engine, ['b'], OPEN)
    const after = routes()
    expect(after.size).toBe(before.size)
    expect(after.get('ac')).toHaveLength(before.get('ac')!.length)
    const { a, c } = placesOf(engine)
    expect(after.get('ac')!.at(-1)).toEqual({ x: c![0], y: c![1] })
    expect(after.get('ac')![0]).toEqual({ x: a![0], y: a![1] })
    await change(engine, ['b'], CLOSED)
    expect(routes()).toEqual(before)
  })

  it('keeps open groups apart', async () => {
    const engine = await start(
      { a: [0, 0], b: [150, 0], c: [0, 110], d: [150, 110] },
      [],
      {
        viewGroups: {
          groups: [
            { id: 'top', nodeIds: ['a', 'b'] },
            { id: 'bottom', nodeIds: ['c', 'd'] }
          ]
        }
      }
    )
    await change(engine, ['a'], OPEN)
    const { a, b, c, d } = placesOf(engine)
    expect(b).toEqual([150, 0])
    expect(c![1]).toBe(d![1])
    expect(c![1] - 12).toBeGreaterThan(a![1] + 160 + 40)
    await change(engine, ['a'], CLOSED)
    expect(placesOf(engine).c).toEqual([0, 110])
  })
})
