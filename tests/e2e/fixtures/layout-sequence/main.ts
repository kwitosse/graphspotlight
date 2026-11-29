import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import {
  CanvasGraphRenderer,
  createViewport,
  layoutLabelText,
  worldToScreen,
  type LabelBoundsMeasurer,
  type ScreenPoint
} from '@graphspotlight/renderer'
import type { Point, RawGraph } from '@graphspotlight/core'
import {
  BLOCKED_ROUTE,
  SERVICE_MAP_PINS,
  SERVICE_MAP_PROFILE,
  runServiceMapSequence,
  serviceMapGraph,
  type ServiceMapMode,
  type StepEvidence
} from '../../../fixtures/service-map-sequence.js'

// Test-only page for tests/e2e/layout-service-map-sequence.spec.ts. It is not
// part of the public site; the spec serves it with a local Vite server.

const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const EDGE = { r: 0x25, g: 0x63, b: 0xeb }
const BACKGROUND = { r: 0xf8, g: 0xfa, b: 0xfc }

// Observe, never replace, real Worker construction and termination.
const workerLog = { created: 0, terminated: 0, messages: 0 }
const NativeWorker = window.Worker
class ObservedWorker extends NativeWorker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options)
    workerLog.created += 1
    this.addEventListener('message', () => (workerLog.messages += 1))
  }
  override terminate() {
    workerLog.terminated += 1
    super.terminate()
  }
}
window.Worker = ObservedWorker

// Real Canvas metrics, with the same font string and text layout as the renderer.
const metrics = document.createElement('canvas').getContext('2d')!
const canvasLabelBounds: LabelBoundsMeasurer = (label) => {
  const layout = layoutLabelText(label.text, label.style, (text) => {
    metrics.font = `${label.style.fontWeight} ${label.style.fontSize}px ${label.style.fontFamily}`
    const measured = metrics.measureText(text)
    return {
      width: measured.width,
      actualBoundingBoxAscent: measured.actualBoundingBoxAscent,
      actualBoundingBoxDescent: measured.actualBoundingBoxDescent,
      fontBoundingBoxAscent: measured.fontBoundingBoxAscent,
      fontBoundingBoxDescent: measured.fontBoundingBoxDescent
    }
  })
  return { width: layout.width, height: layout.height }
}

const frame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

function mount(graph: RawGraph) {
  const renderer = new CanvasGraphRenderer({
    pixelRatio: () => 1,
    labels: { mode: 'placement', pickable: true, maxPlacementMs: 1000 }
  })
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: 800,
      height: 600,
      zoom: Number(new URLSearchParams(location.search).get('zoom') ?? 0.9),
      center: { x: 160, y: 140 }
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 16, fill: '#0f766e' },
      edge: { stroke: '#2563eb', strokeWidth: 4 }
    }
  })
  engine.mount(container)
  return { engine, renderer }
}

async function pixelAt(dataUrl: string, point: ScreenPoint) {
  const image = new Image()
  image.src = dataUrl
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  const [r, g, b] = context.getImageData(
    Math.round(point.x),
    Math.round(point.y),
    1,
    1
  ).data
  return { r, g, b }
}
const near = (
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number }
) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 60

function svgStrokeHits(svg: string, point: ScreenPoint): number {
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:-10000px;top:0'
  host.innerHTML = svg
  document.body.append(host)
  try {
    const root = host.querySelector('svg')!
    const domPoint = root.createSVGPoint()
    domPoint.x = point.x
    domPoint.y = point.y
    return [...root.querySelectorAll<SVGGeometryElement>('path,line,polyline')]
      .filter((element) => element.getAttribute('stroke') !== 'none')
      .filter((element) => element.isPointInStroke(domPoint)).length
  } finally {
    host.remove()
  }
}

const midpoint = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2
})

async function paintStep(
  engine: GraphEngine,
  renderer: CanvasGraphRenderer,
  step: StepEvidence
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    // An observer can invalidate the report while the browser advances a
    // frame. Read it synchronously after painting the current viewport.
    await frame()
    engine.render()
    if (step.labelCenter === null) return null
    const report = renderer.getLabelPlacements()
    if (report === null || report.exhausted === 'time') continue
    if (report.exhausted === 'checks')
      throw new Error(`${step.step}: label placement exhausted its checks`)
    const placement = report.placements.find(
      ({ id }) => id === 'node:gateway:label'
    )
    if (!placement)
      throw new Error(
        `${step.step}: the completed paint omitted the gateway label`
      )
    return placement
  }
  throw new Error(
    `${step.step}: no complete label placement after three paints`
  )
}

/** Draw, pick and export checks against the accepted artifacts of one step. */
async function inspect(
  engine: GraphEngine,
  renderer: CanvasGraphRenderer,
  step: StepEvidence
) {
  const placement = await paintStep(engine, renderer, step)
  const viewport = engine.getViewport()
  const route = step.routes.find((item) => item.key === BLOCKED_ROUTE)
  const straight = worldToScreen(
    viewport,
    midpoint({ x: 0, y: 0 }, { x: 420, y: 0 })
  )
  const result: Record<string, unknown> = { step: step.step }
  if (step.labelCenter && placement) {
    const point = worldToScreen(viewport, step.labelCenter)
    result.labelPick = renderer.pickLabel(point)?.label.id ?? null
    result.labelPlacementStatus = placement.status
    result.labelPlacementFallback = placement.fallback ?? null
    result.renderedLabelPick = placement.screenCenter
      ? (renderer.pickLabel(placement.screenCenter)?.label.id ?? null)
      : null
  }
  if (route) {
    // The longest segment of the accepted route carries the visible detour.
    let best = { a: route.points[0], b: route.points[1], length: -1 }
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1],
        b = route.points[i]
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      if (length > best.length) best = { a, b, length }
    }
    const onRoute = worldToScreen(viewport, midpoint(best.a, best.b))
    const pick = renderer.pick(onRoute)
    result.routePick =
      pick && pick.type === 'edge' ? String(pick.edgeId) : (pick?.type ?? null)
    const png = renderer.exportImage({
      scope: 'viewport',
      pixelRatio: 1,
      padding: 0
    })
    result.pngRouteIsEdge = near(await pixelAt(png.dataUrl, onRoute), EDGE)
    result.pngStraightIsEdge = near(await pixelAt(png.dataUrl, straight), EDGE)
    result.pngStraightIsBackground = near(
      await pixelAt(png.dataUrl, straight),
      BACKGROUND
    )
    const svg = renderer.exportSvg({ scope: 'viewport', padding: 0 }).svg
    result.svgHasGatewayLabel = svg.includes('>Gateway<')
    result.svgRouteStrokes = svgStrokeHits(svg, onRoute)
    result.svgStraightStrokes = svgStrokeHits(svg, straight)
    result.routeSegment = { onRoute, straight }
  }
  return result
}

async function runScenario(mode: ServiceMapMode, measured = true) {
  const { engine, renderer } = mount(serviceMapGraph())
  const inspections: Record<string, unknown>[] = []
  try {
    const evidence = await runServiceMapSequence(engine, {
      mode,
      ...(measured ? { measureLabels: canvasLabelBounds } : {}),
      settle: frame,
      onStep: async (step) => {
        inspections.push(await inspect(engine, renderer, step))
      }
    })
    return { evidence, inspections }
  } finally {
    engine.destroy()
  }
}

/** Real Worker deliveries that arrive after the source moved on. */
async function runLateWorker() {
  const { engine } = mount(serviceMapGraph())
  const pin = (id: string) => ({ ...engine.store.getNode(id)!.position! })
  const pinsBefore = Object.fromEntries(
    SERVICE_MAP_PINS.map((id) => [id, pin(id)])
  )
  const camera = engine.getViewport()
  const start = { ...workerLog }
  try {
    // 1. The source changes while the Worker is computing.
    const layout = createBrowserWorkerForceLayout({ iterations: 300 })
    const computing = engine.startLayoutPreview(layout)
    const posted = { ...workerLog }
    engine.updateNodePosition('ops', { x: -300, y: 210 })
    let computingError: string | null = null
    try {
      await computing.finished
    } catch (error) {
      computingError = error instanceof Error ? error.message : String(error)
    }
    await frame()
    const computingState = computing.getState().status
    layout.dispose()

    // 2. The Worker delivers, then the source changes before Apply.
    const delivered = createBrowserWorkerForceLayout({ iterations: 300 })
    const preview = engine.startLayoutPreview(delivered)
    await preview.ready
    const deliveredState = preview.getState()
    const deliveredPositions = deliveredState.positions.length
    const afterDelivery = { ...workerLog }
    engine.updateNodePosition('ops', { x: -320, y: 220 })
    let applyError: string | null = null
    try {
      await preview.apply()
    } catch (error) {
      applyError = error instanceof Error ? error.message : String(error)
    }
    await frame()
    delivered.dispose()
    const pinsAfter = Object.fromEntries(
      SERVICE_MAP_PINS.map((id) => [id, pin(id)])
    )
    return {
      computing: {
        status: computingState,
        error: computingError,
        workersCreated: posted.created - start.created
      },
      delivered: {
        readyStatus: deliveredState.status,
        positions: deliveredPositions,
        workerMessages: afterDelivery.messages - start.messages,
        finalStatus: preview.getState().status,
        applyError
      },
      pinsStable: JSON.stringify(pinsAfter) === JSON.stringify(pinsBefore),
      cameraStable:
        JSON.stringify(engine.getViewport()) === JSON.stringify(camera),
      ops: pin('ops'),
      worker: { ...workerLog }
    }
  } finally {
    engine.destroy()
  }
}

function generated(size: number): RawGraph {
  // Deterministic sparse graph: a ring plus chords, density about 1.5 edges/node.
  const nodes = Array.from({ length: size }, (_, index) => ({
    id: `n${index}`,
    position: {
      x: Math.cos(index) * Math.sqrt(index) * 40,
      y: Math.sin(index) * Math.sqrt(index) * 40
    }
  }))
  const edges = []
  for (let index = 0; index < size; index++) {
    edges.push({
      id: `r${index}`,
      source: `n${index}`,
      target: `n${(index + 1) % size}`
    })
    if (index % 2 === 0)
      edges.push({
        id: `c${index}`,
        source: `n${index}`,
        target: `n${(index * 7 + 3) % size}`
      })
  }
  return { nodes, edges }
}

/** Separate timings per declared profile; recorded, not gated. */
interface ProfileSample {
  readonly run: number
  readonly cloneMs: number
  readonly roundtripMs: number
  readonly commitMs: number
  readonly firstViewMs: number
  readonly longTaskMs: number
  readonly longestTaskMs: number
}

async function runProfile(name: string, size: number, runs: number) {
  const samples: ProfileSample[] = []
  for (let run = 0; run < runs; run++) {
    const { engine } = mount(size === 6 ? serviceMapGraph() : generated(size))
    let blocked = 0,
      longest = 0
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        blocked += entry.duration
        longest = Math.max(longest, entry.duration)
      }
    })
    try {
      await frame()
      observer.observe({ type: 'longtask', buffered: false })
      const cloneStarted = performance.now()
      structuredClone(engine.snapshot())
      const cloneMs = performance.now() - cloneStarted
      const layout = createBrowserWorkerForceLayout({ iterations: 120 })
      const started = performance.now()
      const preview = engine.startLayoutPreview(layout)
      await preview.ready
      const roundtripMs = performance.now() - started
      const commitStarted = performance.now()
      await preview.apply()
      const commitMs = performance.now() - commitStarted
      await frame()
      const firstViewMs = performance.now() - started
      layout.dispose()
      await frame()
      samples.push({
        run,
        cloneMs,
        roundtripMs,
        commitMs,
        firstViewMs,
        longTaskMs: blocked,
        longestTaskMs: longest
      })
    } finally {
      observer.disconnect()
      engine.destroy()
    }
  }
  const median = (key: keyof ProfileSample) => {
    const values = samples.map((sample) => sample[key]).sort((a, b) => a - b)
    return values[Math.floor(values.length / 2)]
  }
  return {
    name,
    nodes: size,
    runs,
    median: {
      cloneMs: median('cloneMs'),
      roundtripMs: median('roundtripMs'),
      commitMs: median('commitMs'),
      firstViewMs: median('firstViewMs'),
      longTaskMs: median('longTaskMs')
    },
    samples
  }
}

declare global {
  interface Window {
    layoutSequence: {
      profile: string
      runScenario: typeof runScenario
      runLateWorker: typeof runLateWorker
      runProfile: typeof runProfile
      device: () => Record<string, unknown>
    }
  }
}
window.layoutSequence = {
  profile: SERVICE_MAP_PROFILE,
  runScenario,
  runLateWorker,
  runProfile,
  device: () => ({
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory:
      (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    devicePixelRatio: window.devicePixelRatio
  })
}
status.textContent = 'Ready'
status.dataset.ready = 'true'
