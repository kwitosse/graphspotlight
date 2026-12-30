import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  tidyWhenIdle,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  createGridLayout,
  createHierarchicalLayout,
  createTidyLayout,
  type GraphLayout,
  type LayoutResult,
  type TidyLayout,
  type TidyLayoutOptions,
  type TidyLayoutReport
} from '@graphspotlight/layouts'

/** Three rows in which every node leads to the one below it. */
const ids = Array.from({ length: 30 }, (_, index) => `n${index}`)
const graph: RawGraph = {
  nodes: ids.map((id) => ({ id })),
  edges: ids.slice(10).map((id, index) => ({
    id: `e${index}`,
    source: `n${index}`,
    target: id,
    directed: true
  }))
}
const keep = createHierarchicalLayout({
  keepOrder: true,
  packComponents: false
})

/** The same rows, with the second one in a random order. */
function tangled(): Map<string, Point> {
  const order = [3, 8, 1, 6, 0, 9, 4, 2, 7, 5]
  return new Map(
    ids.map((id, index) => {
      const column = index % 10
      const row = Math.floor(index / 10)
      return [
        id,
        { x: (row === 1 ? order[column]! : column) * 60, y: row * 100 }
      ]
    })
  )
}

async function run(
  layout: TidyLayout,
  places: ReadonlyMap<string, Point>
): Promise<LayoutResult> {
  const snapshot = createGraphStore(graph).snapshot()
  return layout.run(snapshot, {
    previousPositions: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      position: places.get(String(id))!
    }))
  })
}
const placesOf = ({ positions }: LayoutResult) =>
  new Map(positions.map(({ id, position }) => [String(id), position]))

describe('createTidyLayout', () => {
  it('removes crossings step by step until none helps any more', async () => {
    const options: TidyLayoutOptions = { maxMove: 2 }
    const tidy = createTidyLayout(keep, options)
    expect(tidy.report).toBeUndefined()
    let places: ReadonlyMap<string, Point> = tangled()
    const reports: TidyLayoutReport[] = []
    for (let step = 0; step < 40; step++) {
      places = placesOf(await run(tidy, places))
      const report = tidy.report!
      const last = reports.at(-1)
      if (last) expect(report.crossingsBefore).toBe(last.crossingsAfter)
      reports.push(report)
      if (report.crossingsAfter === report.crossingsBefore) break
    }
    expect(reports[0]!.crossingsBefore).toBeGreaterThan(20)
    expect(reports.at(-1)!.crossingsAfter).toBeLessThan(
      reports[0]!.crossingsBefore / 4
    )
    expect(reports.at(-1)!.crossingsAfter).toBe(reports.at(-1)!.crossingsBefore)
  })

  it('stays where the picture was, so a camera still shows all of it', async () => {
    const tidy = createTidyLayout(keep, { maxMove: 2 })
    // Places that the layout itself gave, so the plain picture is the same.
    const before = await run(
      createTidyLayout(keep, { maxMove: 1e-9, maxTrials: 1 }),
      tangled()
    )
    const after = await run(tidy, placesOf(before))
    expect(tidy.report!.crossingsAfter).toBeLessThan(
      tidy.report!.crossingsBefore
    )
    for (const [start, end] of [
      ['minX', 'maxX'],
      ['minY', 'maxY']
    ] as const) {
      const [old, now] = [before.bounds!, after.bounds!]
      const spare = old[end] - old[start] - (now[end] - now[start])
      const [left, right] = [now[start] - old[start], old[end] - now[end]]
      if (spare < 0) expect(left).toBeCloseTo(right)
      else expect(Math.min(left, right)).toBeGreaterThan(-1e-6)
    }
    // The engine refuses bounds that do not agree with their size.
    expect(after.bounds!.width).toBe(after.bounds!.maxX - after.bounds!.minX)
    expect(after.bounds!.height).toBe(after.bounds!.maxY - after.bounds!.minY)
    const ys = after.positions.map(({ position }) => position.y)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(after.bounds!.minY)
    expect(Math.max(...ys)).toBeLessThanOrEqual(after.bounds!.maxY)
  })

  it('gives the plain picture when no step is small enough', async () => {
    const tidy = createTidyLayout(keep, { maxMove: 1e-9, maxTrials: 5 })
    const result = await run(tidy, tangled())
    const snapshot = createGraphStore(graph).snapshot()
    const plain = keep.run(snapshot, {
      previousPositions: snapshot.nodes.map(({ id, key }) => ({
        id,
        key,
        position: tangled().get(String(id))!
      }))
    })
    expect(result).toEqual(plain)
    expect(tidy.report!.crossingsAfter).toBe(tidy.report!.crossingsBefore)
  })

  it('ends when the layout undoes every gain in the next step', async () => {
    const snapshot = createGraphStore({
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      edges: [
        { id: 'ad', source: 'a', target: 'd' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    }).snapshot()
    // It only avoids the crossing while a node has no place yet.
    const forgetful: GraphLayout = {
      name: 'forgetful',
      capabilities: { previousPositions: true },
      run: ({ nodes }, context) => {
        const isKnown = context?.previousPositions?.length === nodes.length
        const xs = isKnown ? [0, 100, 0, 100] : [0, 100, 100, 0]
        return {
          positions: nodes.map(({ id, key }, index) => ({
            id,
            key,
            position: { x: xs[index]!, y: index < 2 ? 0 : 100 }
          })),
          bounds: {
            minX: 0,
            minY: 0,
            maxX: 100,
            maxY: 100,
            width: 100,
            height: 100
          }
        }
      }
    }
    const tidy = createTidyLayout(forgetful, { maxMove: 2 })
    await tidy.run(snapshot, {
      previousPositions: snapshot.nodes.map(({ id, key }) => ({
        id,
        key,
        position: { x: 0, y: 0 }
      }))
    })
    expect(tidy.report).toEqual({ crossingsBefore: 1, crossingsAfter: 1 })
  })

  it('needs a layout that follows the picture before, and sensible limits', () => {
    expect(createTidyLayout(keep).name).toBe(keep.name)
    expect(() => createTidyLayout(createHierarchicalLayout())).toThrow(
      'keepOrder: true'
    )
    expect(() => createTidyLayout(createGridLayout())).toThrow(TypeError)
    expect(() => createTidyLayout(keep, { maxMove: 0 })).toThrow('maxMove')
    expect(() => createTidyLayout(keep, { maxTrials: 0.5 })).toThrow(
      'maxTrials'
    )
  })
})

describe('tidyWhenIdle', () => {
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms))

  /** Storybook runs these tests too, and its `expect` cannot wait. */
  async function until(isTrue: () => boolean) {
    for (let waited = 0; waited < 20_000 && !isTrue(); waited += 10)
      await pause(10)
    expect(isTrue()).toBe(true)
  }

  /** An engine whose picture people have tangled by hand. */
  async function withTangledEngine(
    check: (engine: GraphEngine, runs: string[]) => Promise<void>
  ) {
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
    await engine.startLayout(keep).finished
    const rows = [0, 1, 2].map(
      (row) =>
        engine.snapshot().nodes.find(({ id }) => id === `n${row * 10}`)!
          .position!.y
    )
    for (const [id, { x }] of tangled())
      engine.updateNodePosition(id, {
        x,
        y: rows[Math.floor(Number(id.slice(1)) / 10)]!
      })
    const runs: string[] = []
    engine.onAnyLifecycle(({ type }) => {
      if (type.startsWith('layout:')) runs.push(type)
    })
    try {
      await check(engine, runs)
    } finally {
      engine.destroy()
    }
  }

  it(
    'runs in quiet moments and pauses once nothing helps',
    () =>
      withTangledEngine(async (engine, runs) => {
        const layout = createTidyLayout(keep, { maxMove: 2 })
        tidyWhenIdle(engine, { layout, idleMs: 5, animate: false })
        await until(
          () =>
            layout.report !== undefined &&
            layout.report.crossingsAfter === layout.report.crossingsBefore
        )
        expect(layout.report!.crossingsAfter).toBeLessThan(8)
        await pause(60)
        const count = runs.length
        await pause(60)
        expect(runs).toHaveLength(count)
        // A new edge is a new reason to look.
        engine.store.addEdge({ id: 'new', source: 'n0', target: 'n19' })
        await until(() => runs.length > count)
      }),
    30_000
  )

  it('waits while the graph is in use, and ends for good', () =>
    withTangledEngine(async (engine, runs) => {
      const layout = createTidyLayout(keep)
      const stop = tidyWhenIdle(engine, { layout, idleMs: 60, animate: false })
      const release = engine.acquireMotion('pan')
      await pause(150)
      expect(runs).toEqual([])
      stop()
      release()
      await pause(150)
      expect(runs).toEqual([])
    }))

  it('leaves a picture of another layout alone', () =>
    withTangledEngine(async (engine, runs) => {
      await engine.startLayout(createGridLayout()).finished
      runs.length = 0
      tidyWhenIdle(engine, { layout: createTidyLayout(keep), idleMs: 5 })
      await pause(60)
      expect(runs).toEqual([])
    }))

  it('hands over errors and ends', () =>
    withTangledEngine(async (engine) => {
      const errors: unknown[] = []
      const layout: TidyLayout = {
        ...createTidyLayout(keep),
        run() {
          throw new Error('broken')
        }
      }
      tidyWhenIdle(engine, {
        layout,
        idleMs: 5,
        onError: (error) => errors.push(error)
      })
      await until(() => errors.length === 1)
      await pause(40)
      expect(errors).toEqual([new Error('broken')])
      expect(() => tidyWhenIdle(engine, { layout, idleMs: -1 })).toThrow(
        'idleMs'
      )
      expect(() =>
        tidyWhenIdle(engine, { layout: keep as unknown as TidyLayout })
      ).toThrow('createTidyLayout')
    }))
})
