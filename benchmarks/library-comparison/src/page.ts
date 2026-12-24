import { createGraph, type PlainGraph } from './fixture'

/** World point at the middle of the graph area, and pixels per world unit. */
export interface Camera {
  x: number
  y: number
  zoom: number
}

export interface Adapter {
  getCamera(): Camera
  setCamera(camera: Camera): void
  /**
   * Calls back after each completed redraw the library itself reports.
   * Returns undefined if the library reports none.
   */
  onRender(callback: () => void): (() => void) | undefined
}

export interface MountContext {
  readonly host: HTMLDivElement
  readonly graph: PlainGraph
  /** Shows the whole graph. Every library starts from this same camera. */
  readonly camera: Camera
}

/** Resolves once the library has drawn every node and edge for the first time. */
export type Mount = (context: MountContext) => Promise<Adapter>

export interface FrameStats {
  durationMs: number
  frames: number
  fps: number
  medianFrameMs: number
  p95FrameMs: number
  longestFrameMs: number
  /** Redraws the library reported. Below `frames` means skipped updates. */
  redraws: number | null
  redrawsPerSecond: number | null
  minZoom: number
  maxZoom: number
  /** Furthest the camera centre moved, in CSS pixels at the starting zoom. */
  travelPx: number
}

interface ComparisonPage {
  phase: 'ready' | 'mounting' | 'mounted' | 'failed'
  error?: string
  nodes: number
  edges: number
  firstImageMs?: number
  start(): void
  camera(): Camera
  resetCamera(): Promise<void>
  beginFrames(): void
  endFrames(): FrameStats
  zoomPath(durationMs: number): Promise<FrameStats>
}

declare global {
  interface Window {
    comparison: ComparisonPage
  }
}

export const nextFrame = (): Promise<number> =>
  new Promise((resolve) => requestAnimationFrame(resolve))

export function runPage(mount: Mount): void {
  const host = document.querySelector<HTMLDivElement>('#graph')!
  const query = new URLSearchParams(location.search)
  const text = JSON.stringify(
    createGraph(
      Number(query.get('nodes') ?? 100),
      Number(query.get('density') ?? 3)
    )
  )
  const bounds = JSON.parse(text) as PlainGraph
  const start = fitCamera(bounds, host.clientWidth, host.clientHeight)
  let adapter: Adapter | undefined
  let recording: ReturnType<typeof record> | undefined

  const page: ComparisonPage = {
    phase: 'ready',
    nodes: bounds.nodes.length,
    edges: bounds.edges.length,
    start() {
      page.phase = 'mounting'
      void (async () => {
        await nextFrame()
        const startedAt = performance.now()
        adapter = await mount({
          host,
          graph: JSON.parse(text) as PlainGraph,
          camera: start
        })
        await nextFrame()
        await nextFrame()
        page.firstImageMs = performance.now() - startedAt
        page.phase = 'mounted'
      })().catch((error: unknown) => {
        page.error = error instanceof Error ? error.stack : String(error)
        page.phase = 'failed'
      })
    },
    camera: () => adapter!.getCamera(),
    async resetCamera() {
      adapter!.setCamera(start)
      await nextFrame()
      await nextFrame()
    },
    beginFrames() {
      recording = record(adapter!, start)
    },
    endFrames() {
      const stats = recording!.stop()
      recording = undefined
      return stats
    },
    /** Zooms 1x to 4x and back around the first cluster, one step per frame. */
    async zoomPath(durationMs) {
      const focus = clusterCentre(bounds)
      const active = record(adapter!, start)
      const startedAt = performance.now()
      for (;;) {
        const now = await nextFrame()
        const progress = Math.min(1, Math.max(0, now - startedAt) / durationMs)
        const factor = 4 ** Math.sin(Math.PI * progress)
        adapter!.setCamera({
          x: focus.x + (start.x - focus.x) / factor,
          y: focus.y + (start.y - focus.y) / factor,
          zoom: start.zoom * factor
        })
        if (progress >= 1) break
      }
      return active.stop()
    }
  }
  window.comparison = page
}

function record(adapter: Adapter, start: Camera): { stop(): FrameStats } {
  const intervals: number[] = []
  const startedAt = performance.now()
  let redraws = 0
  let previous: number | undefined
  let minZoom = Infinity
  let maxZoom = 0
  let travelPx = 0
  const stopRenders = adapter.onRender(() => redraws++)
  let handle = requestAnimationFrame(function step(now) {
    if (previous !== undefined) intervals.push(now - previous)
    previous = now
    const camera = adapter.getCamera()
    minZoom = Math.min(minZoom, camera.zoom)
    maxZoom = Math.max(maxZoom, camera.zoom)
    travelPx = Math.max(
      travelPx,
      Math.hypot(camera.x - start.x, camera.y - start.y) * start.zoom
    )
    handle = requestAnimationFrame(step)
  })
  return {
    stop() {
      cancelAnimationFrame(handle)
      stopRenders?.()
      const durationMs = performance.now() - startedAt
      // The unfinished last frame counts too, or one long stall would vanish.
      if (previous !== undefined) {
        const tail = performance.now() - previous
        if (tail > 50) intervals.push(tail)
      } else intervals.push(durationMs)
      const sorted = [...intervals].sort((a, b) => a - b)
      const at = (q: number): number =>
        sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]
      return {
        durationMs,
        frames: intervals.length,
        fps: (intervals.length / durationMs) * 1000,
        medianFrameMs: at(0.5),
        p95FrameMs: at(0.95),
        longestFrameMs: sorted.at(-1)!,
        redraws: stopRenders ? redraws : null,
        redrawsPerSecond: stopRenders ? (redraws / durationMs) * 1000 : null,
        minZoom,
        maxZoom,
        travelPx
      }
    }
  }
}

function fitCamera(graph: PlainGraph, width: number, height: number): Camera {
  const xs = graph.nodes.map((node) => node.x)
  const ys = graph.nodes.map((node) => node.y)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    zoom: Math.min(
      (width - 96) / (right - left),
      (height - 96) / (bottom - top)
    )
  }
}

function clusterCentre(graph: PlainGraph): { x: number; y: number } {
  const cluster = graph.nodes.filter((_, index) => index % 6 === 0)
  const mean = (values: number[]): number =>
    values.reduce((sum, value) => sum + value, 0) / values.length
  return {
    x: mean(cluster.map((node) => node.x)),
    y: mean(cluster.map((node) => node.y))
  }
}
