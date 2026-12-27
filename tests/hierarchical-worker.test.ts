import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphStore, type RawGraphInput } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createLayoutWorkerInput,
  type BrowserWorkerLike,
  type GraphLayout,
  type HierarchicalLayoutOptions,
  type LayoutRunContext
} from '@graphspotlight/layouts'
import { createBrowserWorkerHierarchicalLayout } from '@graphspotlight/layouts/browser'

type Listener = (event: { data: unknown }) => void

/** Runs the Worker file of the package here, with cloned messages. */
function createWorker(): BrowserWorkerLike {
  const inside = new Set<Listener>()
  const outside = new Set<Listener>()
  const send = (listeners: Set<Listener>, message: unknown) => {
    const data = structuredClone(message)
    for (const listener of listeners) listener({ data })
  }
  vi.stubGlobal('self', {
    postMessage: (message: unknown) => send(outside, message),
    addEventListener: (_: string, listener: Listener) => inside.add(listener),
    removeEventListener: (_: string, listener: Listener) =>
      inside.delete(listener)
  })
  vi.resetModules()
  const started = import('../packages/layouts/src/hierarchical-worker.js')
  return {
    postMessage: (message: unknown) =>
      void started.then(() => send(inside, message)),
    addEventListener: (type: string, listener: unknown) => {
      if (type === 'message') outside.add(listener as Listener)
    },
    terminate: () => outside.clear()
  } as BrowserWorkerLike
}

function dependencies(): RawGraphInput {
  const nodes = Array.from({ length: 60 }, (_, id) => ({
    id: `n${String(id)}`,
    label: `Service ${String(id)}`,
    data: { format: () => id }
  }))
  const edges = Array.from({ length: 90 }, (_, index) => {
    const target = 1 + (index % 59)
    const source = (index * 7) % target
    return {
      id: `e${String(index)}`,
      source: `n${String(source)}`,
      target: `n${String(target)}`,
      label: index % 9 === 0 ? 'calls' : undefined
    }
  })
  return { nodes, edges }
}

async function runInEngine(layout: GraphLayout, graph: RawGraphInput) {
  const engine = createGraphEngine({
    graph,
    layout,
    groups: [{ id: 'team', nodeIds: ['n3', 'n4', 'n9', 'n12'], label: 'Team' }]
  })
  try {
    await engine.runLayout()
    engine.store.addNode({ id: 'new' })
    engine.store.addEdge({ id: 'new-edge', source: 'n2', target: 'new' })
    const report = await engine.runLayout()
    return {
      applied: report?.appliedNodeCount,
      positions: engine.store
        .getNodes()
        .map(({ key, position }) => [key, position])
    }
  } finally {
    engine.destroy()
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('hierarchical layout in a Worker', () => {
  it.each<HierarchicalLayoutOptions>([
    {},
    { direction: 'LR', edgeRouting: 'orthogonal', maxLeavesPerLayer: 3 },
    { keepOrder: true, mainPath: ['n0', 'n1'], groupDirections: { team: 'LR' } }
  ])(
    'gives the same picture as on the main thread with %o',
    async (options) => {
      const layout = createBrowserWorkerHierarchicalLayout({
        ...options,
        createWorker
      })
      const inWorker = await runInEngine(layout, dependencies())
      layout.dispose()
      expect(inWorker.applied).toBeGreaterThan(50)
      expect(inWorker).toEqual(
        await runInEngine(createHierarchicalLayout(options), dependencies())
      )
    }
  )

  it('hands over labels, pins, the last picture and edges to groups', async () => {
    const graph = dependencies()
    const snapshot = createGraphStore({
      ...graph,
      edges: [
        ...graph.edges!,
        {
          id: 'to-team',
          source: 'n0',
          target: 'n9',
          attributes: { 'graphora:edgeGroups': { target: 'team' } }
        }
      ]
    }).snapshot()
    const options = { keepOrder: true } as const
    const direct = createHierarchicalLayout(options)
    const label = snapshot.edges.find((edge) => edge.id === 'e9')!
    const context: LayoutRunContext = {
      groups: [
        {
          id: 'team',
          nodeKeys: ['n3', 'n4', 'n9', 'n12'],
          padding: { top: 30, right: 10, bottom: 10, left: 10 }
        }
      ],
      labelSizes: [
        {
          id: 'label',
          ownerType: 'edge',
          ownerId: label.id,
          ownerKey: label.key,
          size: { width: 160, height: 20 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }
      ],
      previousPositions: direct.run(snapshot).positions,
      fixedNodes: [{ id: 'n0', key: 'n0', position: { x: 5, y: 6 } }],
      output: { edgeRoutes: 'if-supported' }
    }
    const input = createLayoutWorkerInput(snapshot, context)
    expect(structuredClone(input)).toEqual(input)
    expect(input.labelSizes).toEqual(context.labelSizes)
    expect(input.fixedNodes).toEqual(context.fixedNodes)
    expect(input.snapshot.edges.at(-1)!.groups).toEqual({ target: 'team' })

    const layout = createBrowserWorkerHierarchicalLayout({
      ...options,
      createWorker
    })
    const result = await layout.run(snapshot, context)
    layout.dispose()
    expect(result.edgeRoutes?.mode).toBe('replace')
    expect(result).toEqual(direct.run(snapshot, context))
  })

  it('has the capabilities of the layout and checks options at once', () => {
    const { capabilities } = createBrowserWorkerHierarchicalLayout({
      keepOrder: true,
      createWorker
    })
    expect(capabilities).toEqual({
      ...createHierarchicalLayout({ keepOrder: true }).capabilities,
      abortSignal: true
    })
    expect(() =>
      createBrowserWorkerHierarchicalLayout({ rankSpacing: -1 })
    ).toThrow('rank spacing')
  })
})
