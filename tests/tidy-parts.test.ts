import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  startInitialLayout,
  tidyWhenIdle
} from '@graphspotlight/engine'
import {
  createInitialLayout,
  createTidyPartsLayout,
  type LayoutResult,
  type LayoutRunContext,
  type TidyPartsLayout,
  type TidyPartsLayoutOptions,
  type TidyPartsReport
} from '@graphspotlight/layouts'

const ringSize = 24
const ring = Array.from({ length: ringSize }, (_, index) => `ring${index}`)
const small = ['small0', 'small1', 'small2']
const link = (source: string, target: string) => ({
  id: `${source} ${target}`,
  source,
  target
})
/** A ring, and three nodes in a row that nothing connects to it. */
const graph: RawGraph = {
  nodes: [...ring, ...small].map((id) => ({ id })),
  edges: [
    ...ring.map((id, index) => link(id, ring[(index + 1) % ringSize]!)),
    link('small0', 'small1'),
    link('small1', 'small2')
  ]
}

/** The ring lies flat like a folded rope, with the others beside it. */
function folded(): Map<string, Point> {
  const half = ringSize / 2
  return new Map([
    ...ring.map((id, index): [string, Point] => [
      id,
      {
        x: (index < half ? index : ringSize - 1 - index) * 100,
        y: index < half ? 0 : 80
      }
    ]),
    ...small.map((id, index): [string, Point] => [
      id,
      { x: 500 + index * 100, y: 200 }
    ])
  ])
}

async function run(
  layout: TidyPartsLayout,
  places: ReadonlyMap<string, Point>,
  context: LayoutRunContext = {}
): Promise<Map<string, Point>> {
  const snapshot = createGraphStore(graph).snapshot()
  const result: LayoutResult = await layout.run(snapshot, {
    previousPositions: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      position: places.get(String(id))!
    })),
    ...context
  })
  return new Map(
    result.positions.map(({ id, position }) => [String(id), position])
  )
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const middleOf = (ids: readonly string[], places: Map<string, Point>) => ({
  x: ids.reduce((sum, id) => sum + places.get(id)!.x, 0) / ids.length,
  y: ids.reduce((sum, id) => sum + places.get(id)!.y, 0) / ids.length
})

describe('createTidyPartsLayout', () => {
  it('arranges a poor part again at its place, until nothing helps', async () => {
    const options: TidyPartsLayoutOptions = { maxMove: 9 }
    const tidy = createTidyPartsLayout(createInitialLayout(), options)
    expect(tidy.report).toBeUndefined()
    const before = folded()
    const after = await run(tidy, before)
    const report: TidyPartsReport = tidy.report!
    expect(report.costAfter).toBeLessThan(report.costBefore * 0.8)
    // The ring is open, so opposite nodes are no longer side by side.
    expect(distance(after.get('ring0')!, after.get('ring12')!)).toBeGreaterThan(
      400
    )
    // The part moved as little as the row in its way allows.
    expect(
      distance(middleOf(ring, before), middleOf(ring, after))
    ).toBeLessThan(300)
    const all = [...after.values()]
    for (const [index, place] of all.entries())
      for (const other of all.slice(index + 1))
        expect(distance(place, other)).toBeGreaterThan(32)
    // The small part keeps its shape.
    expect(distance(after.get('small0')!, after.get('small2')!)).toBeCloseTo(
      200
    )
    expect(await run(tidy, after)).toEqual(after)
    expect(tidy.report!.costAfter).toBe(tidy.report!.costBefore)
  })

  it('leaves pinned parts, open groups and too long ways alone', async () => {
    const before = folded()
    const { nodes } = createGraphStore(graph).snapshot()
    const { id, key } = nodes[3]!
    const fixedNodes = [{ id, key, position: before.get(String(id))! }]
    expect(await run(createTidyPartsLayout(), before, { fixedNodes })).toEqual(
      before
    )
    const side = { top: 8, right: 8, bottom: 8, left: 8 }
    const groups = [{ id: 'team', nodeKeys: [key], padding: side }]
    expect(await run(createTidyPartsLayout(), before, { groups })).toEqual(
      before
    )
    const careful = createTidyPartsLayout(undefined, { maxMove: 0.01 })
    expect(await run(careful, before)).toEqual(before)
    expect(careful.report!.costAfter).toBe(careful.report!.costBefore)
  })

  it('needs a picture, a layout and a sensible limit', async () => {
    const snapshot = createGraphStore(graph).snapshot()
    let message = ''
    try {
      await createTidyPartsLayout().run(snapshot)
    } catch (error) {
      message = String(error)
    }
    expect(message).toContain('every node needs a position')
    expect(() => createTidyPartsLayout(null as never)).toThrow(TypeError)
    expect(() => createTidyPartsLayout(undefined, { maxMove: 0 })).toThrow(
      'maxMove'
    )
    expect(createTidyPartsLayout().name).toBe(createInitialLayout().name)
  })

  it('works in quiet moments, and new data still follows the picture', async () => {
    const pause = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms))
    const engine = createGraphEngine({
      graph,
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render() {}
      }
    })
    const placesNow = () =>
      new Map(
        engine
          .snapshot()
          .nodes.map(({ id, position }) => [String(id), position!])
      )
    await startInitialLayout(engine)!.finished
    for (const [id, place] of folded()) engine.updateNodePosition(id, place)
    const layout = createTidyPartsLayout()
    const stop = tidyWhenIdle(engine, { layout, idleMs: 5, animate: false })
    const isDone = () =>
      layout.report !== undefined &&
      layout.report.costAfter === layout.report.costBefore
    for (let waited = 0; waited < 20_000 && !isDone(); waited += 10)
      await pause(10)
    expect(isDone()).toBe(true)
    stop()
    const tidied = placesNow()
    expect(
      distance(tidied.get('ring0')!, tidied.get('ring12')!)
    ).toBeGreaterThan(400)

    engine.loadGraph({
      nodes: [...graph.nodes, { id: 'new' }],
      edges: [...(graph.edges ?? []), link('ring0', 'new')]
    })
    await startInitialLayout(engine)!.finished
    const updated = placesNow()
    const moved = [...tidied].map(([id, place]) =>
      distance(place, updated.get(id)!)
    )
    engine.destroy()
    expect(moved.filter((move) => move < 1).length).toBeGreaterThan(10)
  }, 30_000)
})
