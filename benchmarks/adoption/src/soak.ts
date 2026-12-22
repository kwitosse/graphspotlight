import { type RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen
} from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

import {
  createPerformanceGraph,
  type PerformanceEdgeData,
  type PerformanceNodeData
} from '../../../examples/performance/medium-graph/src/fixture'
import { afterTwoAnimationFrames } from './common'

/**
 * `lifecycle` builds and destroys a complete graph view in every cycle.
 * `session` keeps one engine, renderer and Worker layout for all cycles.
 */
type SoakMode = 'lifecycle' | 'session'
type SoakGraph = RawGraph<PerformanceNodeData, PerformanceEdgeData>

export interface SoakPage {
  /** Runs one complete cycle and resolves when its last frame was painted. */
  cycle(): Promise<void>
  /** Destroys whatever is still mounted. */
  dispose(): void
}

declare global {
  interface Window {
    __SOAK__?: SoakPage
  }
}

const ADDED_NODES = 20
const RELABELLED_NODES = 50
const CAMERA_STEPS = 6

const found = document.querySelector<HTMLDivElement>('#graph')
if (found === null) throw new Error('Missing #graph container.')
const container = found
const query = new URLSearchParams(location.search)
const mode: SoakMode = query.get('mode') === 'session' ? 'session' : 'lifecycle'
const backend = query.get('renderer') === 'webgl' ? 'webgl' : 'canvas'
const nodeCount = Number(query.get('nodes') ?? 1000)
// Negative control: retain every cycle's engine and one listener on purpose.
const injectLeak = query.get('leak') === '1'
const leaked: unknown[] = []

const graph: SoakGraph = createPerformanceGraph({
  nodeCount,
  edgeCount: nodeCount * 3,
  labelEvery: 4
})
const originalLabels = new Map(
  graph.nodes.map((node) => [node.id, node.label] as const)
)

let sequence = 0
let mounted: Mounted | undefined

type Mounted = ReturnType<typeof mountGraph>

function mountGraph() {
  const renderer =
    backend === 'webgl'
      ? new WebGLGraphRenderer<PerformanceNodeData, PerformanceEdgeData>()
      : new CanvasGraphRenderer<PerformanceNodeData, PerformanceEdgeData>()
  const engine = createGraphEngine<PerformanceNodeData, PerformanceEdgeData>({
    graph,
    renderer,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    })
  })
  const errors: unknown[] = []
  const stopErrors = engine.onLifecycle('render:error', (event) =>
    errors.push(event.error)
  )
  engine.mount(container)
  const layout = createBrowserWorkerForceLayout({
    iterations: 30,
    linkDistance: 36,
    chargeStrength: -55,
    seed: 82,
    timeoutMs: 60_000
  })
  return {
    engine,
    renderer,
    layout,
    errors,
    destroy() {
      stopErrors()
      layout.dispose()
      engine.destroy()
    }
  }
}

function expectOk(result: { readonly ok: boolean }, step: string): void {
  if (!result.ok) throw new Error(`${step} was rejected.`)
}

/** Edits, lays out, moves, selects, filters and groups, then restores. */
async function exercise({ engine, renderer, layout, errors }: Mounted) {
  const id = ++sequence
  const added = Array.from(
    { length: ADDED_NODES },
    (_value, index) => `soak-${id}-${index}`
  )
  const relabelled = graph.nodes.slice(0, RELABELLED_NODES)
  expectOk(
    engine.store.applyBatch([
      ...added.map((nodeId, index) => ({
        type: 'add-node' as const,
        node: { id: nodeId, label: `New ${id}.${index}` }
      })),
      ...added.map((nodeId, index) => ({
        type: 'add-edge' as const,
        edge: {
          id: `edge-${nodeId}`,
          source: nodeId,
          target: graph.nodes[index].id
        }
      })),
      // Never-repeated text, so unbounded text caches would keep growing.
      ...relabelled.map((node, index) => ({
        type: 'update-node-label' as const,
        id: node.id,
        label: `Cycle ${id} label ${index}`
      }))
    ]),
    'Add batch'
  )
  engine.applyLayoutResult(await layout.run(engine.snapshot()), {
    fitToView: { padding: 24 }
  })
  await afterTwoAnimationFrames()

  const target = engine.store.getNode(added[0])
  if (!target?.position) throw new Error('Added node has no position.')
  const picked = renderer.pick(
    worldToScreen(engine.getViewport(), target.position)
  )
  if (picked?.type !== 'node') throw new Error('Pick missed a drawn node.')

  engine.setInteractionState({ selectedNodeIds: [added[0]] })
  const fitted = engine.getViewport()
  for (let step = 1; step <= CAMERA_STEPS; step++) {
    engine.setViewport({
      center: { x: fitted.center.x + step * 8, y: fitted.center.y - step * 5 },
      zoom: fitted.zoom * (1 + step * 0.15)
    })
    await afterTwoAnimationFrames()
  }
  engine.setViewport(fitted)

  expectOk(
    engine.setViewFilters([
      {
        id: 'soak-hubs',
        kind: 'node-filter',
        predicate: (node) => node.data?.cluster !== 0
      }
    ]),
    'Filter'
  )
  await afterTwoAnimationFrames()
  expectOk(engine.setViewFilters([]), 'Filter reset')
  expectOk(
    engine.setViewGroups({
      groups: [{ id: 'soak-group', nodeIds: added }],
      collapsedGroupIds: ['soak-group']
    }),
    'Group'
  )
  await afterTwoAnimationFrames()
  expectOk(
    engine.setViewGroups({ groups: [], collapsedGroupIds: [] }),
    'Group reset'
  )
  engine.setInteractionState({ selectedNodeIds: [] })
  expectOk(
    engine.store.applyBatch([
      ...added.map((nodeId) => ({
        type: 'remove-edge' as const,
        id: `edge-${nodeId}`
      })),
      ...added.map((nodeId) => ({ type: 'remove-node' as const, id: nodeId })),
      ...relabelled.map((node) => ({
        type: 'update-node-label' as const,
        id: node.id,
        label: originalLabels.get(node.id)
      }))
    ]),
    'Remove batch'
  )
  await afterTwoAnimationFrames()

  const restored = engine.snapshot()
  if (
    restored.nodes.length !== graph.nodes.length ||
    restored.edges.length !== graph.edges?.length
  )
    throw new Error('Cycle did not restore the source graph.')
  if (errors.length > 0) throw errors[0]
}

function dispose(): void {
  mounted?.destroy()
  mounted = undefined
}

window.__SOAK__ = {
  async cycle() {
    mounted ??= mountGraph()
    await exercise(mounted)
    if (injectLeak) {
      leaked.push(mounted.engine.snapshot(), structuredClone(graph))
      window.addEventListener('soak-leak', () => leaked.length)
    }
    if (mode === 'lifecycle') dispose()
  },
  dispose
}
