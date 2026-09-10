import { createGraphEngine } from '@graphora/engine'
import {
  createBrowserWorkerForceLayout,
  createForceLayout,
  type GraphLayout,
  type LayoutResult
} from '@graphora/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'

import { createPerformanceGraph } from './fixture'
import './style.css'

interface PerformanceMeasurements {
  fixtureGenerationMs: number
  engineLoadMs: number
  layoutComputationMs: number
  resultApplicationMs: number
  firstRenderMs: number
  readyMs: number
  interactionMs?: number
}

interface PerformanceEvidence {
  fixture: {
    nodeCount: number
    edgeCount: number
    density: number
    iterations: number
    seed: number
  }
  layoutMode: 'worker' | 'main-thread'
  measurements: PerformanceMeasurements
}

declare global {
  interface Window {
    __GRAPHORA_PERFORMANCE__?: PerformanceEvidence
  }
}

const startedAt = performance.now()
const container = document.querySelector<HTMLDivElement>('#graph')
const status = document.querySelector<HTMLSpanElement>('#status')
const fitButton = document.querySelector<HTMLButtonElement>('#fit')
const selectButton = document.querySelector<HTMLButtonElement>(
  '#select-benchmark-node'
)

if (
  container === null ||
  status === null ||
  fitButton === null ||
  selectButton === null
) {
  throw new Error('Missing performance example elements.')
}

void main().catch((error: unknown) => {
  container.dataset.error = 'true'
  updateStatus(
    error instanceof Error ? error.message : 'Performance example failed.'
  )
  throw error
})

async function main(): Promise<void> {
  const query = new URLSearchParams(location.search)
  const nodeCount = readPositiveInteger(query, 'nodes', 180)
  const density = readPositiveNumber(query, 'density', 290 / 180)
  const edgeCount = Math.round(nodeCount * density)
  const iterations = readNonnegativeInteger(
    query,
    'iterations',
    nodeCount > 1000 ? 120 : 90
  )
  const layoutMode = query.get('layout') === 'main' ? 'main-thread' : 'worker'
  const fixtureStartedAt = performance.now()
  const graph = createPerformanceGraph({ nodeCount, edgeCount })
  const fixtureGenerationMs = performance.now() - fixtureStartedAt
  const renderer = new CanvasGraphRenderer()
  const engineStartedAt = performance.now()
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 4, strokeWidth: 0.6 },
      edge: { strokeWidth: 0.6 },
      label: { fontSize: 9 }
    },
    interactionStyles: {
      selection: { node: { stroke: '#f59e0b', strokeWidth: 3 } }
    }
  })
  engine.mount(container)
  const engineLoadMs = performance.now() - engineStartedAt
  const layoutOptions = {
    iterations,
    linkDistance: 36,
    chargeStrength: -55,
    collisionRadius: 6,
    centerStrength: 0.05,
    seed: 82
  }
  let disposeLayout = (): void => {}
  let layout: GraphLayout
  if (layoutMode === 'worker') {
    const workerLayout = createBrowserWorkerForceLayout({
      ...layoutOptions,
      timeoutMs: 120_000
    })
    layout = workerLayout
    disposeLayout = () => workerLayout.dispose()
  } else {
    layout = createForceLayout(layoutOptions)
  }

  let cleanedUp = false
  const cleanup = (): void => {
    if (cleanedUp) return
    cleanedUp = true
    disposeLayout()
    engine.destroy()
  }
  addEventListener('beforeunload', cleanup, { once: true })

  const computeStartedAt = performance.now()
  let result: LayoutResult
  try {
    result = await layout.run(engine.snapshot())
  } catch (error) {
    cleanup()
    throw error
  }
  const layoutComputationMs = performance.now() - computeStartedAt
  const applyStartedAt = performance.now()
  engine.applyLayoutResult(result, { fitToView: { padding: 72 } })
  const resultApplicationMs = performance.now() - applyStartedAt
  const firstRenderStartedAt = performance.now()
  await waitForPaintAndNonblankCanvas(container)
  const firstRenderMs = performance.now() - firstRenderStartedAt

  const evidence: PerformanceEvidence = {
    fixture: {
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges.length,
      density,
      iterations,
      seed: layoutOptions.seed
    },
    layoutMode,
    measurements: {
      fixtureGenerationMs,
      engineLoadMs,
      layoutComputationMs,
      resultApplicationMs,
      firstRenderMs,
      readyMs: performance.now() - startedAt
    }
  }
  window.__GRAPHORA_PERFORMANCE__ = evidence
  container.dataset.ready = 'true'
  updateStatus(
    `Ready: ${graph.nodes.length} nodes, ${graph.edges.length} edges, ${layoutMode} force layout.`
  )

  fitButton.addEventListener('click', () => {
    engine.fitToView({ padding: 72 })
    updateStatus('Refit complete.')
  })
  selectButton.addEventListener('click', async () => {
    const interactionStartedAt = performance.now()
    engine.setInteractionState({
      selectedNodeIds: [graph.nodes[0].id],
      selectedEdgeIds: []
    })
    await afterTwoAnimationFrames()
    evidence.measurements.interactionMs =
      performance.now() - interactionStartedAt
    container.dataset.interactionReady = 'true'
    updateStatus(`Selected ${String(graph.nodes[0].id)}.`)
  })
}

function updateStatus(message: string): void {
  status.textContent = message
}

async function waitForPaintAndNonblankCanvas(host: HTMLElement): Promise<void> {
  await afterTwoAnimationFrames()
  const canvas = host.querySelector<HTMLCanvasElement>('canvas')
  const context = canvas?.getContext('2d')
  if (canvas === null || context === null || canvas === undefined)
    throw new Error('Canvas renderer did not mount.')

  for (let attempt = 0; attempt < 120; attempt += 1) {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    const first = `${pixels[0]}:${pixels[1]}:${pixels[2]}:${pixels[3]}`
    for (
      let index = 0;
      index < pixels.length;
      index += Math.max(4, Math.floor(pixels.length / 2000 / 4) * 4)
    ) {
      if (
        `${pixels[index]}:${pixels[index + 1]}:${pixels[index + 2]}:${pixels[index + 3]}` !==
        first
      )
        return
    }
    await afterTwoAnimationFrames()
  }
  throw new Error('Canvas remained blank after layout application.')
}

function afterTwoAnimationFrames(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
}

function readPositiveInteger(
  query: URLSearchParams,
  key: string,
  fallback: number
): number {
  const value = Number(query.get(key) ?? fallback)
  if (!Number.isInteger(value) || value <= 0)
    throw new RangeError(`${key} must be a positive integer.`)
  return value
}

function readNonnegativeInteger(
  query: URLSearchParams,
  key: string,
  fallback: number
): number {
  const value = Number(query.get(key) ?? fallback)
  if (!Number.isInteger(value) || value < 0)
    throw new RangeError(`${key} must be a nonnegative integer.`)
  return value
}

function readPositiveNumber(
  query: URLSearchParams,
  key: string,
  fallback: number
): number {
  const value = Number(query.get(key) ?? fallback)
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`${key} must be positive.`)
  return value
}
