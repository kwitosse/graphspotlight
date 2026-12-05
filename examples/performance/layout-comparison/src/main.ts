import { createGraphEngine } from '@graphspotlight/engine'
import {
  createForceLayout,
  type GraphLayout,
  type LayoutResult
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { createWebGLForceLayout } from '@graphspotlight/layout-webgl'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

import {
  createPerformanceGraph,
  DEFAULT_PERFORMANCE_FIXTURE_SEED
} from '../../medium-graph/src/fixture'
import {
  comparisonForceOptions,
  readWorkbenchFixture
} from '../../workbench-fixture'
import './style.css'

interface LayoutQuality {
  readonly meanEdgeLength: number
  readonly edgeLengthCv: number
  readonly boundsDiagonal: number
  /** Node pairs closer than half the link distance, from a grid scan. */
  readonly crowdedPairs: number
}

interface RunEvidence {
  readonly backend: string
  readonly fallbackReason?: string
  readonly runMs: number
  readonly applyMs: number
  readonly timings?: Record<string, number>
  readonly quality: LayoutQuality
}

export interface LayoutComparisonEvidence {
  readonly fixture: { readonly nodeCount: number; readonly edgeCount: number }
  readonly iterations: number
  readonly renderer?: string
  readonly workbench?: NonNullable<
    Awaited<ReturnType<typeof readWorkbenchFixture>>
  >['fixture']
  readonly forceOptions?: ReturnType<typeof comparisonForceOptions>
  cpuMain?: RunEvidence
  cpuWorker?: RunEvidence
  gpu?: RunEvidence
  /** Largest coordinate difference between two GPU runs of the same input. */
  gpuRepeatMaxDelta?: number
}

declare global {
  interface Window {
    __GRAPHORA_LAYOUT_COMPARISON__?: LayoutComparisonEvidence
  }
}

const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLSpanElement>('#status')!
const backendText = document.querySelector<HTMLParagraphElement>('#backend')!
const runButton = document.querySelector<HTMLButtonElement>('#run')!
const resultText = document.querySelector<HTMLPreElement>('#result')!

async function main(): Promise<void> {
  const query = new URLSearchParams(location.search)
  const nodeCount = positiveInteger(query, 'nodes', 1000)
  const density = Number(query.get('density') ?? 1.8)
  const iterations = positiveInteger(query, 'iterations', 120)
  const skipCpu = query.get('cpu') === 'off'
  const workbench = await readWorkbenchFixture(query, nodeCount)
  const graph =
    workbench?.graph ??
    createPerformanceGraph({
      nodeCount,
      edgeCount: Math.round(nodeCount * density),
      seed: DEFAULT_PERFORMANCE_FIXTURE_SEED
    })
  const options = comparisonForceOptions(iterations)
  if (!workbench && query.has('collision'))
    options.collisionRadius = Number(query.get('collision'))
  const engine = createGraphEngine({
    graph,
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 4, strokeWidth: 0.6 },
      edge: { strokeWidth: 0.6 }
    }
  })
  engine.mount(container)
  const evidence: LayoutComparisonEvidence = {
    fixture: { nodeCount: graph.nodes.length, edgeCount: graph.edges.length },
    ...(workbench
      ? { workbench: workbench.fixture, forceOptions: options }
      : {}),
    iterations
  }
  window.__GRAPHORA_LAYOUT_COMPARISON__ = evidence
  container.dataset.ready = 'true'
  status.textContent = `Ready: ${graph.nodes.length} nodes, ${graph.edges.length} edges, ${iterations} iterations.`
  runButton.disabled = false

  const fresh = () => {
    const snapshot = engine.snapshot()
    return {
      ...snapshot,
      nodes: snapshot.nodes.map((node) => ({ ...node, position: null }))
    }
  }

  async function measure(layout: GraphLayout): Promise<{
    run: RunEvidence
    result: LayoutResult
  }> {
    // Every backend starts from the same seeded positions, not the last result.
    const input = fresh()
    const started = performance.now()
    const result = await layout.run(input)
    const runMs = performance.now() - started
    const applyStarted = performance.now()
    engine.applyLayoutResult(result, { fitToView: { padding: 40 } })
    const applyMs = performance.now() - applyStarted
    return {
      result,
      run: {
        backend: 'cpu',
        runMs: round(runMs),
        applyMs: round(applyMs),
        quality: quality(result, engine.snapshot().edges, options.linkDistance)
      }
    }
  }

  runButton.addEventListener('click', async () => {
    runButton.disabled = true
    delete container.dataset.comparisonReady
    try {
      if (!skipCpu) {
        status.textContent = 'Running CPU force layout on the main thread...'
        evidence.cpuMain = (await measure(createForceLayout(options))).run
        status.textContent = 'Running CPU force layout in a Worker...'
        const worker = createBrowserWorkerForceLayout({
          ...options,
          timeoutMs: 300_000
        })
        try {
          evidence.cpuWorker = (await measure(worker)).run
        } finally {
          worker.dispose()
        }
      }
      status.textContent = 'Running GPU force layout...'
      const gpu = createWebGLForceLayout(options)
      const first = await measure(gpu)
      const report = gpu.getLastReport()!
      evidence.gpu = {
        ...first.run,
        backend: report.backend,
        ...(report.fallbackReason
          ? { fallbackReason: report.fallbackReason }
          : {}),
        timings: Object.fromEntries(
          Object.entries(report.timings).map(([key, value]) => [
            key,
            round(value)
          ])
        )
      }
      Object.assign(
        evidence,
        report.renderer ? { renderer: report.renderer } : {}
      )
      if (!workbench) {
        // The original diagnostic also checks repeatability of seeded positions.
        const again = await createWebGLForceLayout(options).run(fresh())
        evidence.gpuRepeatMaxDelta = maxDelta(first.result, again)
      }
      container.dataset.backend = report.backend
      backendText.textContent =
        report.backend === 'webgl'
          ? `WebGL2 solver ran on ${report.renderer ?? 'the reported browser backend'}.`
          : `GPU solver unavailable (${report.fallbackReason}); CPU fallback ran.`
      resultText.textContent = JSON.stringify(evidence, null, 2)
      container.dataset.comparisonReady = 'true'
      status.textContent = 'Layout comparison complete.'
    } catch (error) {
      container.dataset.error = 'true'
      status.textContent =
        error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      runButton.disabled = false
    }
  })
}

function quality(
  result: LayoutResult,
  edges: readonly { sourceKey: string; targetKey: string }[],
  linkDistance: number
): LayoutQuality {
  const positions = new Map(
    result.positions.map((entry) => [entry.key, entry.position])
  )
  const lengths: number[] = []
  for (const edge of edges) {
    const a = positions.get(edge.sourceKey),
      b = positions.get(edge.targetKey)
    if (a && b) lengths.push(Math.hypot(a.x - b.x, a.y - b.y))
  }
  const mean = lengths.reduce((sum, value) => sum + value, 0) / lengths.length
  const variance =
    lengths.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    lengths.length
  const bounds = result.bounds!
  const cell = linkDistance / 2
  const grid = new Map<string, { x: number; y: number }[]>()
  let crowded = 0
  for (const point of positions.values()) {
    const cx = Math.floor(point.x / cell),
      cy = Math.floor(point.y / cell)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const other of grid.get(`${cx + dx}:${cy + dy}`) ?? [])
          if (Math.hypot(other.x - point.x, other.y - point.y) < cell) crowded++
    const key = `${cx}:${cy}`
    grid.set(key, [...(grid.get(key) ?? []), point])
  }
  return {
    meanEdgeLength: round(mean),
    edgeLengthCv: round(Math.sqrt(variance) / mean),
    boundsDiagonal: round(Math.hypot(bounds.width, bounds.height)),
    crowdedPairs: crowded
  }
}

function maxDelta(a: LayoutResult, b: LayoutResult): number {
  let delta = 0
  a.positions.forEach((entry, index) => {
    const other = b.positions[index].position
    delta = Math.max(
      delta,
      Math.abs(entry.position.x - other.x),
      Math.abs(entry.position.y - other.y)
    )
  })
  return delta
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function positiveInteger(
  query: URLSearchParams,
  key: string,
  fallback: number
): number {
  const value = Number(query.get(key) ?? fallback)
  if (!Number.isInteger(value) || value <= 0)
    throw new RangeError(`${key} must be a positive integer.`)
  return value
}

void main().catch((error: unknown) => {
  container.dataset.error = 'true'
  status.textContent =
    error instanceof Error ? error.message : 'Layout comparison failed.'
  throw error
})
