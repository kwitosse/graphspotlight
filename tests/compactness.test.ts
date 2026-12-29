import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'
import {
  createInitialLayout,
  type InitialLayoutOptions
} from '@graphspotlight/layouts'

const size = { width: 80, height: 36 }

/** Teams of eight that work together, each with a link to the next team. */
function teams(count: number, extra = 0): RawGraph {
  const ids = Array.from({ length: count * 8 + extra }, (_, index) => index)
  return {
    nodes: ids.map((id) => ({
      id: `n${id}`,
      attributes: { 'graphora:nodeSize': size }
    })),
    edges: ids.slice(1).flatMap((id) => {
      const first = id - (id % 8)
      const targets = id === first ? [id - 8] : [first, id - 1]
      return [...new Set(targets)].map((target) => ({
        id: `${id}-${target}`,
        source: `n${id}`,
        target: `n${target}`
      }))
    })
  }
}

type Places = ReadonlyMap<string, Point>

async function arrange(
  graph: RawGraph,
  options: InitialLayoutOptions,
  pins: Places = new Map()
): Promise<Places> {
  const snapshot = createGraphStore(graph).snapshot()
  const fixedNodes = snapshot.nodes.flatMap(({ id, key }) => {
    const position = pins.get(String(id))
    return position ? [{ id, key, position }] : []
  })
  const { positions } = await createInitialLayout(options).run(
    snapshot,
    pins.size > 0 ? { fixedNodes } : {}
  )
  return new Map(positions.map(({ id, position }) => [String(id), position]))
}

function areaOf(places: Places): number {
  const span = (axis: 'x' | 'y') => {
    const values = [...places.values()].map((place) => place[axis])
    return Math.max(...values) - Math.min(...values)
  }
  return (span('x') + size.width) * (span('y') + size.height)
}

/** The smallest room between any two nodes, sideways or up and down. */
function leastRoom(places: Places): number {
  const all = [...places.values()]
  return Math.min(
    ...all.flatMap((a, index) =>
      all
        .slice(index + 1)
        .map((b) =>
          Math.max(
            Math.abs(a.x - b.x) - size.width,
            Math.abs(a.y - b.y) - size.height
          )
        )
    )
  )
}

describe('compactness of the automatic layout', () => {
  it('needs less room step by step, and nodes never touch', async () => {
    const graph = teams(15)
    const airy = await arrange(graph, {})
    expect(await arrange(graph, { compactness: 0 })).toEqual(airy)
    let last = areaOf(airy)
    for (const compactness of [0.25, 0.5, 1]) {
      const places = await arrange(graph, { compactness })
      expect(areaOf(places)).toBeLessThan(0.75 * last)
      expect(leastRoom(places)).toBeGreaterThan(11)
      last = areaOf(places)
    }
    expect(last).toBeLessThan(areaOf(airy) / 5)
  })

  it('stays calm when the graph changes', async () => {
    const before = await arrange(teams(15), { compactness: 0.5 })
    const after = await arrange(teams(15, 1), {
      compactness: 0.5,
      previousPositions: new Map(
        createGraphStore(teams(15))
          .snapshot()
          .nodes.map(({ id, key }) => [key, before.get(String(id))!])
      )
    })
    const resting = [...before].filter(([id, { x, y }]) => {
      const now = after.get(id)!
      return now.x === x && now.y === y
    })
    expect(resting.length).toBeGreaterThan(before.size / 3)
    expect(leastRoom(after)).toBeGreaterThan(11)
    expect(areaOf(after)).toBeLessThan(1.2 * areaOf(before))
  })

  it('leaves pinned nodes where they are', async () => {
    const pins = new Map([
      ['n0', { x: 0, y: 0 }],
      ['n40', { x: 500, y: 100 }]
    ])
    const places = await arrange(teams(10), { compactness: 1 }, pins)
    for (const [id, pin] of pins) expect(places.get(id)).toEqual(pin)
    expect(leastRoom(places)).toBeGreaterThan(0)
  })

  it('accepts only numbers from 0 to 1', () => {
    for (const compactness of [-0.1, 1.1, Number.NaN])
      expect(() => createInitialLayout({ compactness })).toThrow('compactness')
  })

  it('works through the layout options of an engine, also for a second run', async () => {
    const engine = createGraphEngine({ graph: teams(15) })
    const places = (): Places =>
      new Map(
        engine
          .snapshot()
          .nodes.map(({ id, position }) => [String(id), position!])
      )
    await startInitialLayout(engine)!.finished
    const airy = areaOf(places())
    await startInitialLayout(engine, { rearrange: true, compactness: 1 })!
      .finished
    const compact = areaOf(places())
    expect(compact).toBeLessThan(airy / 4)
    expect(leastRoom(places())).toBeGreaterThan(11)
    await startInitialLayout(engine, { rearrange: true, compactness: 0 })!
      .finished
    expect(areaOf(places())).toBeGreaterThan(2.5 * compact)
    engine.destroy()
  })
})
