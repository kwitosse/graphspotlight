// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { RawGraphInput } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  createGridLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'

import {
  mounts,
  settle,
  type Mounted,
  useFrameworks
} from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
useFrameworks()

/** A new object in each call, like the ones an app creates while it renders. */
function tree(count = 12, color = 'red'): RawGraphInput {
  return {
    nodes: Array.from({ length: count }, (_, index) => ({
      id: index,
      label: `Node ${index}`,
      data: { color }
    })),
    edges: Array.from({ length: count - 1 }, (_, index) => ({
      id: `e${index + 1}`,
      source: Math.floor(index / 3),
      target: index + 1
    }))
  }
}

const places = (engine: GraphEngine) =>
  new Map(engine.snapshot().nodes.map(({ id, position }) => [id, position]))

/** Waits until a layout is done. The first one also loads its code. */
async function arranged({ engine }: Mounted): Promise<void> {
  await settle()
  await vi.waitFor(
    () => {
      expect([...places(engine()).values()]).not.toContain(null)
      expect(engine().getDiagnostics().runtime.activeLayouts).toBe(0)
    },
    { timeout: 4000 }
  )
  await settle()
}

/** Zooms in on a node, as a person does. */
function lookAt(engine: GraphEngine, id: number) {
  const center = places(engine).get(id)!
  return engine.setViewport({ center, zoom: engine.getViewport().zoom * 2.5 })
}

/** Where a node is on the screen, from the center of the view. */
function onScreen(engine: GraphEngine, id: number) {
  const { center, zoom } = engine.getViewport()
  const { x, y } = places(engine).get(id)!
  return { x: (x - center.x) * zoom, y: (y - center.y) * zoom }
}

const layouts = [
  ['the automatic layout', () => undefined],
  ['a layout of the app', () => createHierarchicalLayout()]
] as const

describe.each(mounts)('%s', (_name, mountGraph) => {
  describe.each(layouts)('with %s', (_layout, createLayout) => {
    it('moves nothing when the same graph comes again', async () => {
      const graph = await mountGraph({ graph: tree(), layout: createLayout() })
      await arranged(graph)
      const engine = graph.engine()
      const camera = lookAt(engine, 4)
      engine.updateNodePosition(7, { x: 3, y: 5 })
      const before = places(engine)
      await graph.update({ graph: tree() })
      await arranged(graph)
      expect(places(engine)).toEqual(before)
      expect(engine.getViewport()).toEqual(camera)
    })

    it('keeps what a person looks at when nodes are added', async () => {
      const graph = await mountGraph({ graph: tree(), layout: createLayout() })
      await arranged(graph)
      const engine = graph.engine()
      const { zoom } = lookAt(engine, 4)
      await graph.update({ graph: tree(20) })
      await arranged(graph)
      expect(engine.getViewport().zoom).toBe(zoom)
      const { x, y } = onScreen(engine, 4)
      expect(Math.hypot(x, y)).toBeLessThan(150)
      expect([...places(engine).values()]).not.toContain(null)
    })

    it('shows a larger graph as a whole when nobody moved the camera', async () => {
      const graph = await mountGraph({ graph: tree(), layout: createLayout() })
      await arranged(graph)
      const engine = graph.engine()
      await graph.update({ graph: tree(60) })
      await arranged(graph)
      const { width, height } = engine.getViewport()
      for (const id of places(engine).keys()) {
        const { x, y } = onScreen(engine, id as number)
        expect(Math.abs(x)).toBeLessThanOrEqual(width / 2)
        expect(Math.abs(y)).toBeLessThanOrEqual(height / 2)
      }
    })

    it('frames a graph with other nodes', async () => {
      const graph = await mountGraph({ graph: tree(), layout: createLayout() })
      await arranged(graph)
      const engine = graph.engine()
      const { zoom } = lookAt(engine, 4)
      const other = tree()
      await graph.update({
        graph: {
          nodes: other.nodes.map((node) => ({ ...node, id: `x${node.id}` })),
          edges: other.edges!.map((edge) => ({
            ...edge,
            source: `x${edge.source}`,
            target: `x${edge.target}`
          }))
        }
      })
      await arranged(graph)
      expect(engine.getViewport().zoom).not.toBe(zoom)
    })
  })

  it('moves only the part around a new node', async () => {
    const graph = await mountGraph({ graph: tree(40) })
    await arranged(graph)
    const engine = graph.engine()
    const before = places(engine)
    await graph.update({ graph: tree(41) })
    await arranged(graph)
    const after = places(engine)
    const still = [...before].filter(([id, place]) => {
      const { x, y } = after.get(id)!
      return Math.hypot(x - place!.x, y - place!.y) < 1
    })
    expect(still.length).toBeGreaterThan(20)
  })

  it('shows new values of nodes that stay in place', async () => {
    const graph = await mountGraph({ graph: tree() })
    await arranged(graph)
    const engine = graph.engine()
    const before = places(engine)
    await graph.update({ graph: tree(12, 'blue') })
    await arranged(graph)
    expect(engine.store.getNode(3)?.data).toEqual({ color: 'blue' })
    expect(places(engine)).toEqual(before)
  })

  it('runs a layout of the app again when the data it can read changed', async () => {
    const layout = createGridLayout()
    const run = vi.spyOn(layout, 'run')
    const graph = await mountGraph({ graph: tree(), layout })
    await arranged(graph)
    const runs = run.mock.calls.length
    await graph.update({ graph: tree() })
    await arranged(graph)
    expect(run).toHaveBeenCalledTimes(runs)
    await graph.update({ graph: tree(12, 'blue') })
    await arranged(graph)
    expect(run).toHaveBeenCalledTimes(runs + 1)
  })

  it('arranges the graph again with `relayout`', async () => {
    const layout = createGridLayout()
    const graph = await mountGraph({
      graph: tree(),
      layout,
      graphUpdatePolicy: 'relayout'
    })
    await arranged(graph)
    const before = places(graph.engine())
    graph.engine().updateNodePosition(7, { x: 3, y: 5 })
    await graph.update({ graph: tree() })
    await arranged(graph)
    expect(places(graph.engine())).toEqual(before)
  })

  it('lets the app decide about the camera', async () => {
    const graph = await mountGraph({ graph: tree(), fitToViewOnLayout: true })
    await arranged(graph)
    const { zoom } = lookAt(graph.engine(), 4)
    await graph.update({ graph: tree(20) })
    await arranged(graph)
    expect(graph.engine().getViewport().zoom).not.toBe(zoom)
  })
})
