import { createGraphEngine } from '@graphspotlight/engine'
import { createForceLayout, type GraphLayout } from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import {
  clearHighlight,
  highlightNeighborhood,
  highlightToInteractionRenderState
} from '@graphspotlight/interactions'
import {
  createDensityOverview,
  type DensityCell
} from '@graphspotlight/layer-density'
import {
  CanvasGraphRenderer,
  createViewport,
  fitBounds,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  WebGLGraphRenderer,
  createGraphRenderer,
  type WebGLFrameReport
} from '@graphspotlight/renderer-webgl'

import {
  createPerformanceGraph,
  DEFAULT_PERFORMANCE_FIXTURE_SEED,
  type PerformanceFixtureShape,
  type WorkbenchFixtureShape
} from '../../medium-graph/src/fixture'
import {
  comparisonForceOptions,
  readWorkbenchFixture
} from '../../workbench-fixture'
import './style.css'

type RendererChoice = 'canvas' | 'webgl'

interface FrameSample {
  readonly renderMs: number
  readonly renderAndSyncMs: number
}

interface Summary {
  readonly frames: number
  readonly renderMedianMs: number
  readonly renderP95Ms: number
  readonly renderAndSyncMedianMs: number
  readonly renderAndSyncP95Ms: number
  readonly frameIntervalMedianMs: number
  readonly frameIntervalP95Ms: number
}

export interface RendererComparisonEvidence {
  readonly renderer: RendererChoice
  readonly backend: string
  readonly fallbackReason?: string
  readonly fixture: {
    readonly nodeCount: number
    readonly edgeCount: number
    readonly shape: PerformanceFixtureShape | WorkbenchFixtureShape
    readonly seed: number
    readonly labeled: boolean
  }
  readonly gl?: { readonly vendor: string; readonly renderer: string }
  readonly devicePixelRatio: number
  firstRenderMs: number
  layoutComputationMs: number
  readyMs: number
  readonly readback: boolean
  pan?: Summary
  zoom?: Summary
  highlight?: FrameSample
  panReusedBuffers?: boolean
  workbench?: {
    readonly fixture: NonNullable<
      Awaited<ReturnType<typeof readWorkbenchFixture>>
    >['fixture']
    readonly forceOptions: ReturnType<typeof comparisonForceOptions>
    readonly rendererBackends: readonly {
      backend: WebGLFrameReport['backend']
      fallbackReason?: WebGLFrameReport['fallbackReason']
    }[]
    readonly filter: {
      updateMs: number
      visibleNodes: number
      visibleEdges: number
      draw: FrameSample[]
    }
    readonly highlight: {
      deriveMs: number
      highlightedNodes: number
      highlightedEdges: number
      draw: FrameSample[]
    }
  }
}

declare global {
  interface Window {
    __GRAPHORA_RENDERER_COMPARISON__?: RendererComparisonEvidence
    __GRAPHORA_RENDERER_FRAME_SAMPLES__?: {
      pan: FramePhase
      zoom: FramePhase
    }
    __graphoraRendererComparison?: {
      readonly engine: ReturnType<typeof createGraphEngine>
      readonly renderer: GraphRenderer
      readonly density?: ReturnType<typeof createDensityOverview>
    }
  }
}

const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLSpanElement>('#status')!
const backendText = document.querySelector<HTMLParagraphElement>('#backend')!
const runButton = document.querySelector<HTMLButtonElement>('#run')!
const resultText = document.querySelector<HTMLPreElement>('#result')!
const overviewText = document.querySelector<HTMLParagraphElement>('#overview')!
const densestButton = document.querySelector<HTMLButtonElement>('#densest')!

/** Delegating renderer that times render() and a forced pixel readback. */
class MeasuredRenderer implements GraphRenderer {
  samples: FrameSample[] | null = null
  constructor(
    readonly inner: GraphRenderer,
    private readonly readback: boolean
  ) {}
  get frame() {
    return this.inner.frame
  }
  mount(host: HTMLElement) {
    this.inner.mount(host)
  }
  unmount() {
    this.inner.unmount()
  }
  destroy() {
    this.inner.destroy?.()
  }
  setInvalidationHandler(handler: (() => void) | null) {
    this.inner.setInvalidationHandler?.(handler)
  }
  resize(size: { width: number; height: number }) {
    this.inner.resize(size)
  }
  render(snapshot: RenderSnapshot) {
    const startedAt = performance.now()
    this.inner.render(snapshot)
    const renderedAt = performance.now()
    if (this.samples) {
      if (this.readback) syncPixels(container)
      this.samples.push({
        renderMs: renderedAt - startedAt,
        renderAndSyncMs: performance.now() - startedAt
      })
    }
  }
  pick(...args: Parameters<GraphRenderer['pick']>) {
    return this.inner.pick(...args)
  }
  pickLabel(...args: Parameters<NonNullable<GraphRenderer['pickLabel']>>) {
    return this.inner.pickLabel?.(...args) ?? null
  }
  exportImage(...args: Parameters<NonNullable<GraphRenderer['exportImage']>>) {
    return this.inner.exportImage!(...args)
  }
}

/** Read one pixel from the visible surface so GPU or raster work must finish. */
function syncPixels(host: HTMLElement): void {
  for (const canvas of Array.from(host.querySelectorAll('canvas'))) {
    if (canvas.style.display === 'none' || canvas.offsetParent === null)
      continue
    const layer = canvas.getAttribute('data-graphora-renderer-layer')
    if (layer === 'labels') continue
    if (layer === 'webgl') {
      const gl = canvas.getContext('webgl2')
      if (gl)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    } else canvas.getContext('2d')?.getImageData(0, 0, 1, 1)
  }
}

async function main(): Promise<void> {
  const startedAt = performance.now()
  const query = new URLSearchParams(location.search)
  const choice: RendererChoice =
    query.get('renderer') === 'webgl' ? 'webgl' : 'canvas'
  document
    .querySelector(choice === 'webgl' ? '#use-webgl' : '#use-canvas')
    ?.setAttribute('aria-current', 'page')
  for (const link of Array.from(
    document.querySelectorAll<HTMLAnchorElement>('.actions a')
  )) {
    const next = new URLSearchParams(query)
    next.set('renderer', link.id === 'use-webgl' ? 'webgl' : 'canvas')
    link.search = next.toString()
  }
  const nodeCount = positiveInteger(query, 'nodes', 2000)
  const workbench = await readWorkbenchFixture(query, nodeCount)
  const density = Number(query.get('density') ?? 1.8)
  const shape: PerformanceFixtureShape =
    query.get('shape') === 'dense-hubs' ? 'dense-hubs' : 'clustered'
  const seed =
    workbench?.fixture.seed ??
    positiveInteger(query, 'seed', DEFAULT_PERFORMANCE_FIXTURE_SEED)
  const labeled = Boolean(workbench) || query.get('labels') !== 'none'
  const graph =
    workbench?.graph ??
    createPerformanceGraph({
      nodeCount,
      edgeCount: Math.round(nodeCount * density),
      shape,
      seed
    })
  if (!labeled) for (const node of graph.nodes) delete node.label
  if (!workbench && query.get('dash') === '1')
    graph.edges[0].attributes = {
      ...graph.edges[0].attributes,
      'graphora:style': { strokeDash: [4, 3] }
    }

  const backendChanges: NonNullable<
    RendererComparisonEvidence['workbench']
  >['rendererBackends'][number][] = []
  const inner = createGraphRenderer({
    renderer: choice,
    disableWebGL: query.get('webgl') === 'off',
    onBackendChange: (report) => {
      backendChanges.push({
        backend: report.backend,
        ...(report.fallbackReason
          ? { fallbackReason: report.fallbackReason }
          : {})
      })
      showBackend()
    }
  })
  const readback = query.get('readback') !== 'off'
  const renderer = new MeasuredRenderer(inner, readback)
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
  const densityOverview = workbench
    ? null
    : setupDensityOverview(query, inner, engine)
  window.__graphoraRendererComparison = {
    engine,
    renderer: inner,
    ...(densityOverview ? { density: densityOverview } : {})
  }

  function showBackend(): void {
    const report =
      inner instanceof WebGLGraphRenderer ? inner.getFrameReport() : null
    const backend = report?.backend ?? 'canvas'
    container.dataset.backend = backend
    container.dataset.fallbackReason = report?.fallbackReason ?? ''
    backendText.textContent =
      backend === 'webgl'
        ? 'Painting with WebGL2 (labels on a Canvas 2D pass).'
        : report?.fallbackReason
          ? `Painting with Canvas 2D (WebGL fallback: ${report.fallbackReason}).`
          : 'Painting with Canvas 2D (default renderer).'
  }

  const layoutOptions = comparisonForceOptions(
    workbench
      ? positiveInteger(query, 'iterations', 120)
      : nodeCount > 1000
        ? 120
        : 90
  )
  let layout: GraphLayout
  let dispose = () => {}
  if (workbench || query.get('layout') === 'main')
    layout = createForceLayout(layoutOptions)
  else {
    const worker = createBrowserWorkerForceLayout({
      ...layoutOptions,
      timeoutMs: 120_000
    })
    layout = worker
    dispose = () => worker.dispose()
  }
  const layoutStartedAt = performance.now()
  const result = await layout.run(engine.snapshot())
  const layoutComputationMs = performance.now() - layoutStartedAt
  dispose()
  const firstStartedAt = performance.now()
  engine.applyLayoutResult(result, { fitToView: { padding: 48 } })
  await afterFrames(2)
  const firstRenderMs = performance.now() - firstStartedAt
  showBackend()

  const evidence: RendererComparisonEvidence = {
    renderer: choice,
    backend: container.dataset.backend ?? 'canvas',
    ...(container.dataset.fallbackReason
      ? { fallbackReason: container.dataset.fallbackReason }
      : {}),
    fixture: {
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges.length,
      shape: workbench?.fixture.shape ?? shape,
      seed,
      labeled
    },
    ...glInfo(container),
    devicePixelRatio: globalThis.devicePixelRatio ?? 1,
    firstRenderMs,
    layoutComputationMs,
    readyMs: performance.now() - startedAt,
    readback
  }
  window.__GRAPHORA_RENDERER_COMPARISON__ = evidence
  container.dataset.ready = 'true'
  status.textContent = `Ready: ${graph.nodes.length} nodes, ${graph.edges.length} edges.`
  runButton.disabled = false

  runButton.addEventListener('click', async () => {
    runButton.disabled = true
    delete container.dataset.workloadReady
    try {
      const fitted = engine.getViewport()
      const frames = positiveInteger(query, 'frames', 40)
      const pan = await collect(renderer, frames, (index) => {
        const angle = (index / frames) * Math.PI * 2
        engine.setViewport({
          center: {
            x: fitted.center.x + (Math.cos(angle) * 40) / fitted.zoom,
            y: fitted.center.y + (Math.sin(angle) * 40) / fitted.zoom
          },
          zoom: fitted.zoom
        })
      })
      evidence.pan = summarize(pan)
      if (inner instanceof WebGLGraphRenderer)
        evidence.panReusedBuffers = inner.getFrameReport()?.reusedBuffers
      engine.setViewport(fitted)
      await afterFrames(2)
      const zoom = await collect(
        renderer,
        Math.max(10, frames / 2),
        (index) => {
          engine.setViewport({
            center: fitted.center,
            zoom: fitted.zoom * (1 + 0.25 * Math.sin((index / 10) * Math.PI))
          })
        }
      )
      engine.setViewport(fitted)
      await afterFrames(2)
      evidence.zoom = summarize(zoom)
      window.__GRAPHORA_RENDERER_FRAME_SAMPLES__ = { pan, zoom }
      let filter:
        | NonNullable<RendererComparisonEvidence['workbench']>['filter']
        | undefined
      if (workbench) {
        const hidden = new Set(
          workbench.graph.nodes
            .filter((node) => node.data?.cluster === 0)
            .map((node) => node.id)
        )
        let updateMs = 0
        const draw = await collect(renderer, 1, () => {
          const start = performance.now()
          engine.setViewFilters([
            {
              id: 'workbench-hide-first-cluster',
              kind: 'node-filter',
              predicate: (node) => !hidden.has(node.id)
            }
          ])
          engine.viewSnapshot()
          updateMs = performance.now() - start
        })
        const view = engine.viewSnapshot()
        filter = {
          updateMs,
          visibleNodes: view.nodes.length,
          visibleEdges: view.edges.length,
          draw: draw.samples
        }
        engine.setViewFilters([])
        await afterFrames(2)
      }
      const target = engine.snapshot().nodes[0].id
      const deriveStarted = performance.now()
      const highlight = highlightNeighborhood(engine.snapshot(), {
        nodeId: target,
        mode: 'direct'
      })
      const deriveMs = performance.now() - deriveStarted
      const samples = await collect(renderer, 1, () =>
        engine.setInteractionState(
          highlightToInteractionRenderState(
            highlight,
            engine.getInteractionState()
          )
        )
      )
      evidence.highlight = samples.samples[0]
      if (workbench && filter) {
        evidence.workbench = {
          fixture: workbench.fixture,
          forceOptions: layoutOptions,
          rendererBackends: backendChanges,
          filter,
          highlight: {
            deriveMs,
            highlightedNodes: highlight.highlightedNodeIds.length,
            highlightedEdges: highlight.highlightedEdgeIds.length,
            draw: samples.samples
          }
        }
        engine.setInteractionState(
          highlightToInteractionRenderState(
            clearHighlight(),
            engine.getInteractionState()
          )
        )
        await afterFrames(2)
      }
      resultText.textContent = JSON.stringify(evidence, null, 2)
      container.dataset.workloadReady = 'true'
      status.textContent = 'Render workload complete.'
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

/**
 * GAP-R14 (#189): opt-in derived density underlay (`?overview=density`, Canvas
 * renderer). Clicking an empty spot inside a cell, or the keyboard button for
 * the densest cell, selects that cell's members and zooms to them.
 */
function setupDensityOverview(
  query: URLSearchParams,
  inner: GraphRenderer,
  engine: ReturnType<typeof createGraphEngine>
): ReturnType<typeof createDensityOverview> | null {
  if (query.get('overview') !== 'density') return null
  if (!(inner instanceof CanvasGraphRenderer)) {
    overviewText.textContent =
      'Density overview needs the Canvas renderer in this slice.'
    return null
  }
  const overview = createDensityOverview({
    minNodes: positiveInteger(query, 'overviewMinNodes', 500),
    onChange: (state) => {
      overviewText.textContent = state.description
      container.dataset.overview = state.active ? 'density' : 'off'
      densestButton.hidden = !state.active
    }
  })
  inner.addLayer(overview.layer)
  const drill = (cell: DensityCell) => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: cell.nodeIds,
      selectedEdgeIds: []
    })
    const { minX, minY, maxX, maxY } = cell.bounds
    engine.setViewport(
      fitBounds(
        engine.getViewport(),
        { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
        { padding: 48 }
      )
    )
    container.dataset.drilledCell = `${cell.column}:${cell.row}`
    status.textContent = `Selected ${cell.nodeIds.length} nodes from a density cell.`
  }
  container.addEventListener('click', (event) => {
    const rect = container.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    if (engine.pick(point)) return
    const cell = overview.cellAt(point)
    if (cell) drill(cell)
  })
  densestButton.addEventListener('click', () => {
    const grid = overview.getState().grid
    if (!grid) return
    const densest = grid.cells.reduce((best, cell) =>
      cell.value > best.value ? cell : best
    )
    drill(densest)
  })
  return overview
}

interface FramePhase {
  readonly samples: FrameSample[]
  readonly intervals: number[]
}

async function collect(
  renderer: MeasuredRenderer,
  frames: number,
  step: (index: number) => void
): Promise<FramePhase> {
  renderer.samples = []
  const intervals: number[] = []
  let previous: number | undefined
  try {
    for (let index = 0; index < frames; index++) {
      step(index)
      const now = await nextFrame()
      if (previous !== undefined) intervals.push(now - previous)
      previous = now
    }
    await afterFrames(1)
    return { samples: renderer.samples, intervals }
  } finally {
    renderer.samples = null
  }
}

function nextFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve))
}

function summarize({ samples, intervals }: FramePhase): Summary {
  const render = samples.map((sample) => sample.renderMs)
  const synced = samples.map((sample) => sample.renderAndSyncMs)
  return {
    frames: samples.length,
    renderMedianMs: quantile(render, 0.5),
    renderP95Ms: quantile(render, 0.95),
    renderAndSyncMedianMs: quantile(synced, 0.5),
    renderAndSyncP95Ms: quantile(synced, 0.95),
    frameIntervalMedianMs: quantile(intervals, 0.5),
    frameIntervalP95Ms: quantile(intervals, 0.95)
  }
}

function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))
  return Math.round(sorted[index] * 100) / 100
}

function glInfo(host: HTMLElement): Pick<RendererComparisonEvidence, 'gl'> {
  const canvas = host.querySelector<HTMLCanvasElement>(
    'canvas[data-graphora-renderer-layer="webgl"]'
  )
  const gl = canvas?.getContext('webgl2')
  if (!gl) return {}
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  return {
    gl: {
      vendor: String(
        gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR)
      ),
      renderer: String(
        gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
      )
    }
  }
}

function afterFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const tick = (remaining: number) =>
      remaining === 0
        ? resolve()
        : requestAnimationFrame(() => tick(remaining - 1))
    tick(count)
  })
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
    error instanceof Error ? error.message : 'Renderer comparison failed.'
  throw error
})
