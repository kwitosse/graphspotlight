import {
  createOverviewGroups,
  createOverviewGroupsInSlices
} from '@graphspotlight/analytics'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import {
  createHierarchicalLayout,
  HierarchicalLayout,
  isLayoutAbortError,
  type GraphLayout,
  type LayoutResult
} from '@graphspotlight/layouts'
import { createGraphEngine } from '@graphspotlight/engine'
import { describe, expect, it } from 'vitest'

function createGraph(nodeCount: number, reach: number): GraphSnapshot {
  let state = 7
  const random = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
  const nodes = Array.from({ length: nodeCount }, (_, id) => ({ id }))
  const edges = nodes.slice(1).flatMap(({ id }) =>
    Array.from({ length: random() < 0.4 ? 2 : 1 }, () => ({
      source: Math.max(0, id - 1 - Math.floor(random() * reach)),
      target: id,
      directed: true
    }))
  )
  return createGraphStore({ nodes, edges }).snapshot()
}

describe('work in slices', () => {
  it.each([
    {},
    { direction: 'LR' as const, edgeRouting: 'orthogonal' as const },
    { maxLayersPerRow: 4, maxLeavesPerLayer: 3 },
    { firstLayer: [5], sameLayer: [[20, 21, 22]], mainPath: [0, 1, 2] }
  ])('gives the same picture as in one go with %j', async (options) => {
    const graph = createGraph(150, 20)
    const layout = createHierarchicalLayout(options)
    const context = {
      output: { edgeRoutes: 'if-supported', labelPlacements: 'ignore' }
    } as const
    expect(await layout.runInSlices(graph, context)).toEqual(
      layout.run(graph, context)
    )
  })

  it('stops a hierarchical layout that is no longer wanted', async () => {
    const controller = new AbortController()
    const layout = createHierarchicalLayout()
    expect(layout.capabilities.abortSignal).toBe(true)
    const running = layout.runInSlices(createGraph(1_000, 60), {
      signal: controller.signal
    })
    controller.abort()
    await expect(running).rejects.toSatisfy(isLayoutAbortError)
  })

  it('keeps to the own `run` of an app', async () => {
    const moved = ({ positions, ...rest }: LayoutResult): LayoutResult => ({
      ...rest,
      positions: positions.map((item) => ({
        ...item,
        position: { x: item.position.x + 1_000, y: item.position.y }
      }))
    })
    class OwnLayout extends HierarchicalLayout {
      override run(...input: Parameters<HierarchicalLayout['run']>) {
        return moved(super.run(...input))
      }
    }
    const graph = createGraph(5, 2)
    const layout = new OwnLayout()
    expect(await layout.runInSlices(graph)).toEqual(layout.run(graph))
  })

  it('prefers the slices of an own layout', async () => {
    const result: LayoutResult = {
      positions: [{ id: 'a', key: 'a', position: { x: 7, y: 8 } }],
      bounds: null
    }
    const layout: GraphLayout = {
      name: 'own',
      run() {
        throw new Error('The engine should not stop the page.')
      },
      runInSlices: () => Promise.resolve(result)
    }
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    await engine.startLayout(layout).finished
    expect(engine.viewSnapshot().nodes[0].position).toEqual({ x: 7, y: 8 })
    engine.destroy()
  })

  it('lets the page react before the result of a large layout is applied', async () => {
    const nodes = Array.from({ length: 1_200 }, (_, id) => ({ id }))
    const engine = createGraphEngine({ graph: { nodes } })
    let isPlacedLater: boolean | undefined
    const own: GraphLayout = {
      name: 'own',
      run({ nodes }) {
        const { port1, port2 } = new MessageChannel()
        port1.onmessage = () => {
          isPlacedLater = engine.snapshot().nodes[0].position === null
          port1.close()
        }
        port2.postMessage(null)
        return {
          positions: nodes.map(({ id, key }, x) => ({
            id,
            key,
            position: { x, y: 0 }
          })),
          bounds: null
        }
      }
    }
    await engine.startLayout(own, { fitToView: true }).finished
    expect(isPlacedLater).toBe(true)
    expect(engine.snapshot().nodes[7].position).toEqual({ x: 7, y: 0 })
    engine.destroy()
  })

  it('finds the same overview groups in slices', async () => {
    const graph = createGraph(3_000, 100)
    const options = { maxGroups: 6, maxGroupSize: 40 }
    expect(await createOverviewGroupsInSlices(graph, options)).toEqual(
      createOverviewGroups(graph, options)
    )
  })

  it('stops the search for overview groups with a signal', async () => {
    const controller = new AbortController()
    const running = createOverviewGroupsInSlices(createGraph(3_000, 100), {
      signal: controller.signal
    })
    controller.abort()
    await expect(running).rejects.toMatchObject({ name: 'AbortError' })
  })
})
