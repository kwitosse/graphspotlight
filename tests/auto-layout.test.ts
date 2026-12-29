import { describe, expect, it } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createAutoLayout,
  type AutoLayoutOptions,
  type AutoLayoutReason,
  type AutoLayoutReport,
  type LayoutRunContext
} from '@graphspotlight/layouts'

type Link = readonly [source: string, target: string]

function graphOf(links: readonly Link[], directed = true): RawGraph {
  return {
    nodes: [...new Set(links.flat())].map((id) => ({ id, label: id })),
    edges: links.map(([source, target]) => ({
      id: `${source} to ${target}`,
      source,
      target,
      directed
    }))
  }
}

const steps: readonly Link[] = [
  ['Orders', 'Clean orders'],
  ['Customers', 'Clean customers'],
  ['Clean orders', 'Sales'],
  ['Clean customers', 'Sales'],
  ['Sales', 'Report'],
  ['Sales', 'Forecast'],
  ['Clean customers', 'Mailing list']
]
const lineage = graphOf(steps)
const cycle = graphOf(
  Array.from({ length: 8 }, (_, id) => [`Step ${id}`, `Step ${(id + 1) % 8}`])
)
const folder = graphOf(
  Array.from({ length: 40 }, (_, id) => ['Folder', `Long file name ${id}`])
)
const renderer = () => ({
  mount() {},
  unmount() {},
  resize() {},
  pick: () => null,
  render() {}
})

function show(graph: RawGraph, options?: AutoLayoutOptions, width = 1200) {
  const layout = createAutoLayout(options)
  const engine = createGraphEngine({
    graph,
    renderer: renderer(),
    layout,
    resizeObserverFactory: null
  })
  engine.mount({
    clientWidth: width,
    clientHeight: 700,
    children: []
  } as unknown as HTMLElement)
  const places = () =>
    new Map(engine.snapshot().nodes.map(({ id, position }) => [id, position!]))
  return { engine, layout, places }
}

async function choose(
  graph: RawGraph,
  options?: AutoLayoutOptions,
  width?: number
): Promise<AutoLayoutReport | undefined> {
  const { engine, layout } = show(graph, options, width)
  await engine.runLayout()
  engine.destroy()
  return layout.report
}

describe('the automatic choice of an arrangement', () => {
  it('shows a clear direction in layers', async () => {
    const { engine, layout, places } = show(lineage)
    await engine.runLayout()
    expect(layout.report).toEqual({
      arrangement: 'layered',
      direction: 'LR',
      reason: 'direction'
    })
    for (const [source, target] of steps)
      expect(places().get(target)!.x).toBeGreaterThan(places().get(source)!.x)
    engine.destroy()
  })

  it.each([
    ['a cycle', cycle, 'cycles'],
    ['edges without a direction', graphOf(steps, false), 'no-direction'],
    ['nodes without edges', { nodes: [{ id: 1 }, { id: 2 }] }, 'size'],
    ['a wide tree', folder, 'names'],
    [
      'many nodes',
      graphOf(Array.from({ length: 101 }, (_, id) => ['Root', `Leaf ${id}`])),
      'size'
    ]
  ])('keeps %s organic', async (_, graph, reason) => {
    expect(await choose(graph)).toEqual({ arrangement: 'organic', reason })
  })

  it('looks for the direction that suits the view', async () => {
    const chain = graphOf(
      Array.from({ length: 7 }, (_, id) => [`Step ${id}`, `Step ${id + 1}`])
    )
    expect(await choose(chain, {}, 1200)).toMatchObject({ direction: 'LR' })
    expect(await choose(chain, {}, 390)).toMatchObject({ direction: 'TB' })
    expect(
      await choose(chain, { layers: { direction: 'BT' } }, 1200)
    ).toMatchObject({ arrangement: 'layered', direction: 'BT' })
  })

  it('tells the application', async () => {
    const reports: AutoLayoutReport[] = []
    await choose(cycle, { onReport: (report) => reports.push(report) })
    expect(reports).toEqual([{ arrangement: 'organic', reason: 'cycles' }])
  })

  it('takes the size of the view from the context', async () => {
    const chain = graphOf(
      Array.from({ length: 7 }, (_, id) => [`Step ${id}`, `Step ${id + 1}`])
    )
    const layout = createAutoLayout()
    const context: LayoutRunContext = { viewSize: { width: 340, height: 650 } }
    await layout.run(createGraphStore(chain).snapshot(), context)
    const reason: AutoLayoutReason = 'direction'
    expect(layout.report).toMatchObject({ direction: 'TB', reason })
  })

  it('gives the same picture wherever the nodes are', async () => {
    const run = async (graph: RawGraph) => {
      const layout = createAutoLayout()
      const { positions } = await layout.run(createGraphStore(graph).snapshot())
      return positions.map(({ position }) => position)
    }
    const placed = {
      ...lineage,
      nodes: lineage.nodes.map((node, index) => ({
        ...node,
        position: { x: index * 7, y: index % 3 }
      }))
    }
    expect(await run(placed)).toEqual(await run(lineage))
  })

  it('leaves pinned nodes where they are', async () => {
    const { engine, layout, places } = show(lineage)
    engine.updateNodePosition('Sales', { x: 500, y: 90 })
    engine.setPinnedNodeIds(['Sales'])
    await engine.runLayout()
    expect(places().get('Sales')).toEqual({ x: 500, y: 90 })
    expect(layout.report).toEqual({ arrangement: 'organic', reason: 'pinned' })
    engine.destroy()
  })

  it('stops when the run is cancelled', async () => {
    const controller = new AbortController()
    const layout = createAutoLayout()
    const run = layout.run(createGraphStore(folder).snapshot(), {
      signal: controller.signal
    })
    controller.abort()
    await expect(run).rejects.toThrow(/cancelled/)
    expect(layout.report).toBeUndefined()
  })

  it('rejects options that cannot work', () => {
    expect(() =>
      createAutoLayout({ viewSize: { width: 0, height: 10 } })
    ).toThrow(RangeError)
    expect(() => createAutoLayout({ layers: { rankSpacing: -1 } })).toThrow()
  })
})

describe('changed data', () => {
  const grown = graphOf([...steps, ['Forecast', 'Budget']])

  it.each([
    ['layers', lineage, grown, 'layered'],
    [
      'the organic picture',
      cycle,
      graphOf([
        ...cycle.edges!.map(({ source, target }): Link => [
          String(source),
          String(target)
        ]),
        ['Step 3', 'Exit']
      ]),
      'organic'
    ]
  ])('keeps %s', async (_, before, after, arrangement) => {
    const { engine, places } = show(before)
    await engine.runLayout()
    const old = places()
    engine.loadGraph(after)
    // Apps often create the layout anew in each render.
    const next = createAutoLayout()
    engine.setLayout(next)
    await engine.runLayout()
    expect(next.report).toMatchObject({ arrangement, reason: 'previous' })
    const moves = [...old].map(([id, { x, y }]) => {
      const place = places().get(id)!
      return Math.hypot(place.x - x, place.y - y)
    })
    moves.sort((a, b) => a - b)
    expect(moves[Math.floor(moves.length / 2)]).toBeLessThan(40)
    engine.destroy()
  })

  it('chooses anew for another graph', async () => {
    const { engine, layout } = show(cycle)
    await engine.runLayout()
    engine.loadGraph(lineage)
    await engine.runLayout()
    expect(layout.report).toMatchObject({
      arrangement: 'layered',
      reason: 'direction'
    })
    engine.destroy()
  })
})
