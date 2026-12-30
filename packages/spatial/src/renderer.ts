import type { GraphId, Unsubscribe } from '@graphspotlight/core'
import {
  defaultSpatialCamera,
  fitCamera,
  normalizeCamera,
  orbitCamera,
  panCamera,
  presetCamera,
  projectPoint,
  zoomCamera,
  type SpatialCamera,
  type SpatialViewPreset,
  type SpatialViewport
} from './camera.js'
import {
  pickSpatialNodes,
  projectScene,
  type ProjectedSpatialScene,
  type SpatialHit
} from './projection.js'
import type { SpatialScene, SpatialSceneNode } from './scene.js'
import type { SpatialSceneSource } from './scene-source.js'
import type { Vec3 } from './vector.js'

/** @experimental */
export interface SpatialTheme {
  readonly background: string
  readonly edge: string
  readonly node: string
  readonly label: string
  readonly labelHalo: string
  readonly selection: string
  readonly hover: string
  readonly plane: string
  readonly planeLabel: string
  readonly axisX: string
  readonly axisY: string
  readonly axisZ: string
  readonly font: string
}

/** @experimental */
export const lightSpatialTheme: SpatialTheme = Object.freeze({
  background: '#f8fafc',
  edge: '#475569',
  node: '#2563eb',
  label: '#0f172a',
  labelHalo: 'rgba(248, 250, 252, 0.9)',
  selection: '#d97706',
  hover: '#0f172a',
  plane: '#64748b',
  planeLabel: '#334155',
  axisX: '#dc2626',
  axisY: '#16a34a',
  axisZ: '#2563eb',
  font: '12px system-ui, sans-serif'
})

/** @experimental */
export const darkSpatialTheme: SpatialTheme = Object.freeze({
  background: '#0f172a',
  edge: '#94a3b8',
  node: '#60a5fa',
  label: '#f1f5f9',
  labelHalo: 'rgba(15, 23, 42, 0.9)',
  selection: '#fbbf24',
  hover: '#f8fafc',
  plane: '#94a3b8',
  planeLabel: '#cbd5e1',
  axisX: '#f87171',
  axisY: '#4ade80',
  axisZ: '#60a5fa',
  font: '12px system-ui, sans-serif'
})

/** @experimental */
export type SpatialLabelMode = 'auto' | 'all' | 'selection'

/**
 * `always`: the wheel zooms whenever the pointer is over the canvas.
 * `with-modifier`: only Ctrl/⌘+wheel zooms; a plain wheel scrolls the page.
 *
 * @experimental
 */
export type SpatialWheelMode = 'always' | 'with-modifier'

/** @experimental */
export interface SpatialRendererOptions {
  readonly container: HTMLElement
  /** A live scene source (recommended) or one immutable scene. */
  readonly scene: SpatialSceneSource<never> | SpatialScene
  /** Initial camera. Without `target`/`distance` the first scene is fitted. */
  readonly camera?: Partial<SpatialCamera>
  /** Accessible name of the interactive surface. */
  readonly label?: string
  readonly theme?: Partial<SpatialTheme>
  /** Node radius in CSS pixels at the camera target. Default 6. */
  readonly nodeRadius?: number
  readonly nodeColor?: (node: SpatialSceneNode, scene: SpatialScene) => string
  /** `auto` labels every node up to `labelLimit`, otherwise only selection/hover/highlight. */
  readonly labels?: SpatialLabelMode
  readonly labelLimit?: number
  /** Thin vertical line from each XYZ node to the floor of the scene. Default true. */
  readonly dropLines?: boolean
  readonly wheel?: SpatialWheelMode
  /** Text shown when no 2D canvas context is available. */
  readonly fallbackText?: string
  readonly onSelectionChange?: (node: SpatialSceneNode | null) => void
  readonly onHoverChange?: (node: SpatialSceneNode | null) => void
  readonly onCameraChange?: (camera: SpatialCamera) => void
  readonly onFrame?: (stats: SpatialFrameStats) => void
}

/** @experimental */
export interface SpatialFrameStats {
  readonly frame: number
  readonly durationMs: number
  readonly nodes: number
  readonly edges: number
  readonly labels: number
  readonly sceneVersion: number
  readonly viewport: SpatialViewport
}

/**
 * What the spatial renderer supports, for UI and export decisions.
 *
 * @experimental
 */
export interface SpatialCapabilities {
  readonly available: boolean
  readonly backend: 'canvas-2d'
  readonly nodePicking: boolean
  readonly edgePicking: false
  readonly keyboardTraversal: true
  readonly touch: true
  readonly rasterExport: boolean
  readonly svgExport: false
  readonly pdfExport: false
  readonly routedEdges: false
  readonly htmlNodes: false
  readonly groups: false
  readonly editing: false
}

/**
 * Data that describes an exported spatial image; contains no node attributes.
 *
 * @experimental
 */
export interface SpatialExportMetadata {
  readonly format: 'graphora-spatial-export'
  readonly version: 1
  readonly projection: SpatialCamera['projection']
  readonly camera: SpatialCamera
  readonly viewport: SpatialViewport
  readonly sceneKind: SpatialScene['kind']
  readonly sourceVersion: number
  readonly units: string
  readonly axes: SpatialScene['axes']
  readonly placedNodes: number
  readonly excludedNodes: number
  readonly edges: number
  readonly excludedEdges: number
  readonly selection: GraphId | null
  readonly limitations: readonly string[]
}

/** @experimental */
export interface SpatialRenderer {
  readonly canvas: HTMLCanvasElement
  getScene(): SpatialScene
  getCamera(): SpatialCamera
  setCamera(camera: Partial<SpatialCamera>): void
  fit(): void
  setView(preset: SpatialViewPreset): void
  /** Moves the camera target to a node; orientation and distance are kept. */
  focusNode(id: GraphId): boolean
  getViewport(): SpatialViewport
  /** Front-most hit in CSS pixels relative to the canvas, using the drawn geometry. */
  pick(point: { readonly x: number; readonly y: number }): SpatialHit | null
  /** All hits at a point, front to back. */
  pickAll(point: { readonly x: number; readonly y: number }): SpatialHit[]
  /** Current screen position of a node, or `null` when it is not in the scene. */
  project(id: GraphId): {
    readonly x: number
    readonly y: number
    readonly depth: number
    readonly visible: boolean
    readonly inViewport: boolean
  } | null
  select(id: GraphId | null): void
  /** Selects the next (`1`) or previous (`-1`) node in label order. */
  selectAdjacent(step: 1 | -1): SpatialSceneNode | null
  getSelection(): SpatialSceneNode | null
  /** Emphasizes these nodes (e.g. a path or dependents) and dims the rest; `null` clears. */
  setHighlight(ids: readonly GraphId[] | null): void
  getHighlight(): readonly GraphId[] | null
  /** Draws synchronously (normally frames are scheduled on change only). */
  render(): void
  getFrameStats(): SpatialFrameStats | null
  getCapabilities(): SpatialCapabilities
  /** PNG of the current projection, including legends drawn on the canvas. */
  exportPng(): Promise<Blob>
  exportMetadata(): SpatialExportMetadata
  dispose(): void
  readonly disposed: boolean
}

function isSource(
  value: SpatialRendererOptions['scene']
): value is SpatialSceneSource<never> {
  return typeof (value as SpatialSceneSource<never>).getScene === 'function'
}

const ORBIT_STEP = (5 * Math.PI) / 180
const DRAG_THRESHOLD = 4
const layerPalette = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#9333ea',
  '#db2777',
  '#0891b2'
]

const exportLimitations = Object.freeze([
  'Raster of the current projection only; no SVG or PDF.',
  'Routed edges, HTML node bodies, groups and edge labels are not drawn.',
  'Excluded nodes and their edges are not shown.'
])

function formatNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.?0+$/, '')
}

/** @experimental */
export function describeSpatialNode(
  node: SpatialSceneNode,
  scene: SpatialScene
): string {
  if (scene.kind === 'layers') {
    const layer = scene.layers.find((entry) => entry.id === node.layerId)
    return `${node.label}, layer ${layer?.label ?? node.layerId ?? 'unknown'}`
  }
  const axis = (name: 'x' | 'y' | 'z', value: number) => {
    const meta = scene.axes[name]
    return `${meta.label} ${formatNumber(value)}${meta.unit ? ` ${meta.unit}` : ''}`
  }
  return `${node.label}, ${axis('x', node.position.x)}, ${axis('y', node.position.y)}, ${axis('z', node.position.z)}`
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
})

/**
 * Optional Canvas 2D spatial renderer. It owns its canvas, pointer/keyboard
 * input on that canvas, a ResizeObserver, an IntersectionObserver and at most
 * one pending animation frame. It only reads scenes; it never writes graph
 * data or 2D positions.
 *
 * @experimental
 */
export function createSpatialRenderer(
  options: SpatialRendererOptions
): SpatialRenderer {
  const { container } = options
  // The React binding passes live options, so each frame reads them again.
  let themeInput = options.theme
  let theme: SpatialTheme = { ...lightSpatialTheme, ...themeInput }
  let nodeRadius = options.nodeRadius ?? 6
  const labelMode = options.labels ?? 'auto'
  const labelLimit = options.labelLimit ?? 60
  const dropLines = options.dropLines ?? true
  const source = isSource(options.scene) ? options.scene : null
  let staticScene = isSource(options.scene) ? null : options.scene

  const document = container.ownerDocument
  const view = document.defaultView
  const label = options.label ?? 'Spatial graph view'
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'application')
  canvas.setAttribute('aria-roledescription', 'spatial graph')
  canvas.setAttribute('aria-label', label)
  canvas.setAttribute(
    'aria-keyshortcuts',
    'ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown + - Home Enter [ ] Escape'
  )
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.touchAction = 'none'
  canvas.dataset.graphoraSpatial = 'canvas'
  // Same marker as the 2D Canvas renderer: tools and tests find graph canvases by it.
  canvas.setAttribute('data-graphora-renderer', 'canvas-2d')
  const status = document.createElement('p')
  status.setAttribute('aria-live', 'polite')
  status.dataset.graphoraSpatial = 'status'
  Object.assign(status.style, {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clip: 'rect(0 0 0 0)',
    whiteSpace: 'nowrap',
    margin: '0'
  })
  if (computedPosition(container) === 'static')
    container.style.position = 'relative'
  container.append(canvas, status)
  const context = canvas.getContext('2d')
  let fallback: HTMLElement | null = null
  let contextLost = false
  if (context === null) {
    canvas.setAttribute('aria-label', `${label} (unavailable)`)
    canvas.style.display = 'none'
    fallback = document.createElement('p')
    fallback.dataset.graphoraSpatial = 'fallback'
    fallback.setAttribute('role', 'status')
    fallback.textContent =
      options.fallbackText ??
      'The spatial view is not available in this browser. Use the list or 2D view instead.'
    container.append(fallback)
  }

  let viewport: SpatialViewport = measure()
  let camera: SpatialCamera
  let needsFit = !(options.camera?.target && options.camera.distance)
  try {
    camera = normalizeCamera({ ...defaultSpatialCamera, ...options.camera })
  } catch (error) {
    canvas.remove()
    status.remove()
    fallback?.remove()
    throw error
  }
  let selectedKey: string | null = null
  let hoveredKey: string | null = null
  let highlight: { ids: GraphId[]; keys: Set<string> } | null = null
  let projected: ProjectedSpatialScene | null = null
  let ordered: { scene: SpatialScene; nodes: SpatialSceneNode[] } | null = null
  let frameHandle: number | null = null
  let frameCount = 0
  let stats: SpatialFrameStats | null = null
  let disposed = false
  let onScreen = true
  let lastClick: { x: number; y: number } | null = null
  const cleanups: (() => void)[] = []

  function computedPosition(element: HTMLElement) {
    try {
      return element.ownerDocument.defaultView?.getComputedStyle(element)
        .position
    } catch {
      return undefined
    }
  }

  function measure(): SpatialViewport {
    const rect = container.getBoundingClientRect()
    return {
      width: Math.max(
        1,
        Math.round(rect.width) || container.clientWidth || 300
      ),
      height: Math.max(
        1,
        Math.round(rect.height) || container.clientHeight || 150
      )
    }
  }

  function currentScene(): SpatialScene {
    return source ? source.getScene() : staticScene!
  }

  function getProjected(): ProjectedSpatialScene {
    const scene = currentScene()
    if (
      projected === null ||
      projected.scene !== scene ||
      projected.frame.camera !== camera ||
      projected.frame.viewport.width !== viewport.width ||
      projected.frame.viewport.height !== viewport.height
    )
      projected = projectScene(scene, camera, viewport, { nodeRadius })
    return projected
  }

  function labelOrder(): SpatialSceneNode[] {
    const scene = currentScene()
    if (ordered?.scene !== scene)
      ordered = {
        scene,
        nodes: [...scene.nodes].sort(
          (a, b) =>
            collator.compare(a.label, b.label) ||
            collator.compare(String(a.id), String(b.id))
        )
      }
    return ordered.nodes
  }

  function invalidate() {
    if (disposed || frameHandle !== null) return
    const raf = view?.requestAnimationFrame?.bind(view)
    if (!raf) {
      draw()
      return
    }
    frameHandle = raf(() => {
      frameHandle = null
      // Paused while the page is hidden or the canvas is scrolled offscreen;
      // the visibility/intersection callbacks schedule a frame on return.
      if (document.visibilityState === 'hidden' || !onScreen) return
      draw()
    })
  }

  function setCameraInternal(next: SpatialCamera) {
    camera = next
    needsFit = false
    options.onCameraChange?.(camera)
    invalidate()
  }

  function inViewport(entry: { x: number; y: number; visible: boolean }) {
    return (
      entry.visible &&
      entry.x >= 0 &&
      entry.y >= 0 &&
      entry.x <= viewport.width &&
      entry.y <= viewport.height
    )
  }

  function announce(node: SpatialSceneNode | null, extra = '') {
    if (!node) {
      status.textContent = 'Selection cleared'
      return
    }
    const scene = currentScene()
    const order = labelOrder()
    const position = order.indexOf(node) + 1
    const entry = getProjected().byKey.get(node.key)
    const offscreen =
      entry && !inViewport(entry)
        ? ' Outside the current view; press Enter to center it.'
        : ''
    status.textContent = `Selected ${describeSpatialNode(node, scene)} (${position} of ${order.length}).${extra}${offscreen}`
  }

  function applySelection(key: string | null, extra = '') {
    if (key === selectedKey) {
      if (key !== null && extra)
        announce(currentScene().nodeByKey.get(key) ?? null, extra)
      return
    }
    selectedKey = key
    const node =
      key === null ? null : (currentScene().nodeByKey.get(key) ?? null)
    announce(node, extra)
    options.onSelectionChange?.(node)
    invalidate()
  }

  function applyHover(key: string | null) {
    if (key === hoveredKey) return
    hoveredKey = key
    canvas.style.cursor = key === null ? 'grab' : 'pointer'
    options.onHoverChange?.(
      key === null ? null : (currentScene().nodeByKey.get(key) ?? null)
    )
    invalidate()
  }

  function resolveHighlight(scene: SpatialScene) {
    if (!highlight) return
    const wanted = new Set(highlight.ids.map((id) => `${typeof id}:${id}`))
    highlight.keys = new Set(
      scene.nodes
        .filter((node) => wanted.has(`${typeof node.id}:${node.id}`))
        .map((node) => node.key)
    )
  }

  function onSceneChange(scene: SpatialScene) {
    projected = null
    if (needsFit) camera = fitCamera(camera, scene.bounds, viewport)
    resolveHighlight(scene)
    if (selectedKey !== null && !scene.nodeByKey.has(selectedKey))
      applySelection(null)
    if (hoveredKey !== null && !scene.nodeByKey.has(hoveredKey))
      hoveredKey = null
    invalidate()
  }

  function keyForId(id: GraphId): string | null {
    for (const node of currentScene().nodes) if (node.id === id) return node.key
    return null
  }

  function focusKey(key: string): boolean {
    const node = currentScene().nodeByKey.get(key)
    if (!node) return false
    setCameraInternal(normalizeCamera({ ...camera, target: node.position }))
    return true
  }

  function selectAdjacent(step: 1 | -1): SpatialSceneNode | null {
    const order = labelOrder()
    if (order.length === 0) return null
    const current =
      selectedKey === null
        ? -1
        : order.findIndex((node) => node.key === selectedKey)
    const index =
      current === -1
        ? step === 1
          ? 0
          : order.length - 1
        : (current + step + order.length) % order.length
    const node = order[index]!
    applySelection(node.key)
    return node
  }

  // ---------- drawing ----------

  function nodeColor(node: SpatialSceneNode, scene: SpatialScene): string {
    if (options.nodeColor) return options.nodeColor(node, scene)
    if (scene.kind === 'layers') {
      const index = scene.layers.findIndex((layer) => layer.id === node.layerId)
      return layerPalette[Math.max(0, index) % layerPalette.length]!
    }
    return theme.node
  }

  function depthT(depth: number, range: { near: number; far: number }) {
    return range.far - range.near < 1e-9
      ? 0
      : (depth - range.near) / (range.far - range.near)
  }

  function drawPolygon(
    ctx: CanvasRenderingContext2D,
    points: { x: number; y: number }[]
  ) {
    ctx.beginPath()
    points.forEach((point, index) =>
      index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)
    )
    ctx.closePath()
  }

  function drawPlanes(
    ctx: CanvasRenderingContext2D,
    data: ProjectedSpatialScene
  ) {
    const { scene, frame } = data
    const bounds = scene.bounds
    if (!bounds) return
    const pad =
      Math.max(bounds.max.x - bounds.min.x, bounds.max.y - bounds.min.y) *
        0.08 +
      1
    const minX = bounds.min.x - pad,
      maxX = bounds.max.x + pad,
      minY = bounds.min.y - pad,
      maxY = bounds.max.y + pad
    const planeAt = (z: number) =>
      [
        { x: minX, y: minY, z },
        { x: maxX, y: minY, z },
        { x: maxX, y: maxY, z },
        { x: minX, y: maxY, z }
      ].map((corner) => projectPoint(frame, corner))
    ctx.save()
    ctx.font = theme.font
    if (scene.kind === 'layers') {
      for (const layer of scene.layers) {
        const corners = planeAt(layer.z)
        if (!corners.every((corner) => corner.visible)) continue
        ctx.globalAlpha = 0.07
        ctx.fillStyle = layerPalette[layer.index % layerPalette.length]!
        drawPolygon(ctx, corners)
        ctx.fill()
        ctx.globalAlpha = 0.5
        ctx.strokeStyle = theme.plane
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.globalAlpha = 1
        const anchor = corners.reduce((best, corner) =>
          corner.x < best.x ? corner : best
        )
        ctx.fillStyle = theme.planeLabel
        ctx.textBaseline = 'bottom'
        ctx.fillText(
          `${layer.label} (${layer.nodeCount})`,
          anchor.x + 4,
          anchor.y - 4
        )
      }
    } else {
      const corners = planeAt(bounds.min.z)
      if (corners.every((corner) => corner.visible)) {
        ctx.globalAlpha = 0.35
        ctx.strokeStyle = theme.plane
        ctx.lineWidth = 1
        const steps = 6
        for (let i = 0; i <= steps; i += 1) {
          const t = i / steps
          const x = minX + (maxX - minX) * t
          const y = minY + (maxY - minY) * t
          const a = projectPoint(frame, { x, y: minY, z: bounds.min.z })
          const b = projectPoint(frame, { x, y: maxY, z: bounds.min.z })
          const c = projectPoint(frame, { x: minX, y, z: bounds.min.z })
          const d = projectPoint(frame, { x: maxX, y, z: bounds.min.z })
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.moveTo(c.x, c.y)
          ctx.lineTo(d.x, d.y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }
    }
    ctx.restore()
  }

  function drawAxes(
    ctx: CanvasRenderingContext2D,
    data: ProjectedSpatialScene
  ) {
    const { frame, scene } = data
    const origin = { x: 44, y: viewport.height - 44 }
    const length = 28
    const axes: [Vec3, string, 'x' | 'y' | 'z'][] = [
      [{ x: 1, y: 0, z: 0 }, theme.axisX, 'x'],
      [{ x: 0, y: 1, z: 0 }, theme.axisY, 'y'],
      [{ x: 0, y: 0, z: 1 }, theme.axisZ, 'z']
    ]
    ctx.save()
    ctx.font = theme.font
    ctx.lineWidth = 2
    ctx.textBaseline = 'middle'
    for (const [direction, color, name] of axes) {
      const dx =
        direction.x * frame.right.x +
        direction.y * frame.right.y +
        direction.z * frame.right.z
      const dy = -(
        direction.x * frame.up.x +
        direction.y * frame.up.y +
        direction.z * frame.up.z
      )
      const end = { x: origin.x + dx * length, y: origin.y + dy * length }
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.moveTo(origin.x, origin.y)
      ctx.lineTo(end.x, end.y)
      ctx.stroke()
      if (Math.hypot(dx, dy) > 0.2) {
        const meta = scene.axes[name]
        const text = meta.unit ? `${meta.label} (${meta.unit})` : meta.label
        ctx.fillStyle = color
        ctx.fillText(
          text,
          end.x + (dx >= 0 ? 4 : -4 - ctx.measureText(text).width),
          end.y
        )
      }
    }
    ctx.fillStyle = theme.planeLabel
    ctx.fillText(
      camera.projection === 'orthographic' ? 'Orthographic' : 'Perspective',
      12,
      viewport.height - 10
    )
    ctx.restore()
  }

  function draw() {
    if (disposed) return
    const started = performanceNow()
    const ctx = contextLost ? null : context
    const scene = currentScene()
    if (themeInput !== options.theme) {
      themeInput = options.theme
      theme = { ...lightSpatialTheme, ...themeInput }
    }
    if (nodeRadius !== (options.nodeRadius ?? 6)) {
      nodeRadius = options.nodeRadius ?? 6
      projected = null
    }
    const data = getProjected()
    let drawnLabels = 0
    if (ctx) {
      const ratio = view?.devicePixelRatio ?? 1
      const pixelWidth = Math.round(viewport.width * ratio)
      const pixelHeight = Math.round(viewport.height * ratio)
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.fillStyle = theme.background
      ctx.fillRect(0, 0, viewport.width, viewport.height)
      drawPlanes(ctx, data)

      const range = data.depthRange
      const selected = selectedKey
      const emphasized = highlight?.keys ?? null
      const dimmed = (key: string) =>
        emphasized !== null && !emphasized.has(key) && key !== selected
      const floorZ = scene.bounds?.min.z ?? 0
      if (dropLines && scene.kind === 'xyz') {
        ctx.save()
        ctx.strokeStyle = theme.plane
        ctx.setLineDash([2, 3])
        for (const entry of data.nodes) {
          if (!entry.visible || entry.node.position.z === floorZ) continue
          const foot = projectPoint(data.frame, {
            ...entry.node.position,
            z: floorZ
          })
          if (!foot.visible) continue
          ctx.globalAlpha = dimmed(entry.node.key) ? 0.1 : 0.35
          ctx.beginPath()
          ctx.moveTo(entry.x, entry.y)
          ctx.lineTo(foot.x, foot.y)
          ctx.stroke()
        }
        ctx.restore()
      }

      ctx.save()
      for (const edge of scene.edges) {
        const a = data.byKey.get(edge.sourceKey)
        const b = data.byKey.get(edge.targetKey)
        if (!a?.visible || !b?.visible) continue
        const active =
          selected !== null &&
          (edge.sourceKey === selected || edge.targetKey === selected)
        const inHighlight =
          emphasized !== null &&
          emphasized.has(edge.sourceKey) &&
          emphasized.has(edge.targetKey)
        const faded = emphasized !== null && !inHighlight && !active
        const strong = active || inHighlight
        const t = depthT((a.depth + b.depth) / 2, range)
        ctx.globalAlpha = faded ? 0.12 : strong ? 1 : 0.75 - 0.5 * t
        ctx.strokeStyle = strong ? theme.selection : theme.edge
        ctx.lineWidth = strong ? 2.5 : 1.25
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
        if (edge.directed) {
          const angle = Math.atan2(b.y - a.y, b.x - a.x)
          const tipX = b.x - Math.cos(angle) * (b.radius + 1)
          const tipY = b.y - Math.sin(angle) * (b.radius + 1)
          const size = strong ? 8 : 6
          ctx.fillStyle = ctx.strokeStyle
          ctx.beginPath()
          ctx.moveTo(tipX, tipY)
          ctx.lineTo(
            tipX - Math.cos(angle - 0.4) * size,
            tipY - Math.sin(angle - 0.4) * size
          )
          ctx.lineTo(
            tipX - Math.cos(angle + 0.4) * size,
            tipY - Math.sin(angle + 0.4) * size
          )
          ctx.closePath()
          ctx.fill()
        }
      }
      ctx.restore()

      ctx.save()
      for (const entry of data.nodes) {
        if (!entry.visible) continue
        const t = depthT(entry.depth, range)
        ctx.globalAlpha = dimmed(entry.node.key) ? 0.18 : 1 - 0.45 * t
        ctx.fillStyle = nodeColor(entry.node, scene)
        ctx.beginPath()
        ctx.arc(entry.x, entry.y, entry.radius, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.lineWidth = 1.5
        ctx.strokeStyle = theme.background
        ctx.stroke()
        if (entry.node.key === selected || entry.node.key === hoveredKey) {
          ctx.lineWidth = entry.node.key === selected ? 3 : 2
          ctx.strokeStyle =
            entry.node.key === selected ? theme.selection : theme.hover
          ctx.beginPath()
          ctx.arc(entry.x, entry.y, entry.radius + 3, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
      ctx.restore()

      // Labels: selection and hover always, then highlight, then near-to-far without overlap.
      ctx.save()
      ctx.font = theme.font
      ctx.textBaseline = 'middle'
      const occupied: { x: number; y: number; w: number; h: number }[] = []
      const candidates = []
      const forcedKeys = new Set<string>()
      for (const key of [selected, hoveredKey]) {
        const entry = key === null ? undefined : data.byKey.get(key)
        if (entry?.visible) {
          candidates.push(entry)
          forcedKeys.add(entry.node.key)
        }
      }
      if (emphasized)
        for (let i = data.nodes.length - 1; i >= 0; i -= 1)
          if (emphasized.has(data.nodes[i]!.node.key))
            candidates.push(data.nodes[i]!)
      if (
        labelMode === 'all' ||
        (labelMode === 'auto' && data.nodes.length <= labelLimit)
      )
        for (let i = data.nodes.length - 1; i >= 0; i -= 1)
          if (!dimmed(data.nodes[i]!.node.key)) candidates.push(data.nodes[i]!)
      const seen = new Set<string>()
      for (const entry of candidates) {
        if (!entry.visible || seen.has(entry.node.key)) continue
        seen.add(entry.node.key)
        const text = entry.node.label
        const w = ctx.measureText(text).width + 6
        const box = { x: entry.x + entry.radius + 3, y: entry.y - 8, w, h: 16 }
        const forced = forcedKeys.has(entry.node.key)
        if (
          !forced &&
          occupied.some(
            (other) =>
              box.x < other.x + other.w &&
              box.x + box.w > other.x &&
              box.y < other.y + other.h &&
              box.y + box.h > other.y
          )
        )
          continue
        occupied.push(box)
        ctx.fillStyle = theme.labelHalo
        ctx.fillRect(box.x, box.y, box.w, box.h)
        ctx.fillStyle =
          entry.node.key === selected ? theme.selection : theme.label
        ctx.fillText(text, box.x + 3, entry.y)
        drawnLabels += 1
      }
      ctx.restore()
      drawAxes(ctx, data)
    }
    frameCount += 1
    stats = Object.freeze({
      frame: frameCount,
      durationMs: performanceNow() - started,
      nodes: scene.nodes.length,
      edges: scene.edges.length,
      labels: drawnLabels,
      sceneVersion: scene.sourceVersion,
      viewport
    })
    canvas.dataset.frame = String(frameCount)
    options.onFrame?.(stats)
  }

  function performanceNow() {
    return view?.performance?.now() ?? Date.now()
  }

  // ---------- input ----------

  function localPoint(event: { clientX: number; clientY: number }) {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  interface ActivePointer {
    x: number
    y: number
    startX: number
    startY: number
  }
  const pointers = new Map<number, ActivePointer>()
  let gesture: {
    mode: 'orbit' | 'pan' | 'pinch'
    moved: boolean
    pinchDistance?: number
    pinchCenter?: { x: number; y: number }
  } | null = null

  function pinchState() {
    const [a, b] = [...pointers.values()]
    return {
      distance: Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y)),
      center: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }
    }
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return
    if (event.pointerType !== 'touch') canvas.focus({ preventScroll: true })
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY
    })
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic pointers may not support capture.
    }
    if (pointers.size === 2) {
      const { distance, center } = pinchState()
      gesture = {
        mode: 'pinch',
        moved: true,
        pinchDistance: distance,
        pinchCenter: center
      }
      return
    }
    if (pointers.size > 2) return
    gesture = {
      mode: event.button !== 0 || event.shiftKey ? 'pan' : 'orbit',
      moved: false
    }
  }

  const onPointerMove = (event: PointerEvent) => {
    const active = pointers.get(event.pointerId)
    if (!active || !gesture) {
      if (pointers.size === 0) {
        const hit = pickAllInternal(localPoint(event))[0]
        applyHover(hit?.key ?? null)
      }
      return
    }
    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    active.x = event.clientX
    active.y = event.clientY
    if (gesture.mode === 'pinch') {
      if (pointers.size < 2) return
      const { distance, center } = pinchState()
      let next = zoomCamera(camera, distance / gesture.pinchDistance!)
      next = panCamera(
        next,
        viewport,
        center.x - gesture.pinchCenter!.x,
        center.y - gesture.pinchCenter!.y
      )
      gesture.pinchDistance = distance
      gesture.pinchCenter = center
      setCameraInternal(next)
      return
    }
    if (
      !gesture.moved &&
      Math.hypot(event.clientX - active.startX, event.clientY - active.startY) <
        DRAG_THRESHOLD
    )
      return
    gesture.moved = true
    canvas.style.cursor = gesture.mode === 'pan' ? 'move' : 'grabbing'
    setCameraInternal(
      gesture.mode === 'orbit'
        ? orbitCamera(camera, -dx * 0.01, dy * 0.01)
        : panCamera(camera, viewport, dx, dy)
    )
  }

  const endPointer = (event: PointerEvent, cancelled: boolean) => {
    if (!pointers.has(event.pointerId)) return
    pointers.delete(event.pointerId)
    try {
      canvas.releasePointerCapture(event.pointerId)
    } catch {
      // ignore
    }
    const current = gesture
    if (pointers.size > 0) {
      // Leaving a pinch: continue as orbit with the remaining finger, never as a click.
      if (current?.mode === 'pinch') gesture = { mode: 'orbit', moved: true }
      return
    }
    gesture = null
    canvas.style.cursor = hoveredKey === null ? 'grab' : 'pointer'
    if (!cancelled && current && !current.moved && current.mode === 'orbit')
      clickAt(localPoint(event))
  }

  function clickAt(point: { x: number; y: number }) {
    const hits = pickAllInternal(point)
    const repeated =
      lastClick !== null &&
      Math.hypot(lastClick.x - point.x, lastClick.y - point.y) <= 4
    lastClick = point
    if (hits.length === 0) {
      applySelection(null)
      return
    }
    let index = 0
    if (repeated && selectedKey !== null) {
      const current = hits.findIndex((hit) => hit.key === selectedKey)
      if (current !== -1) index = (current + 1) % hits.length
    }
    applySelection(
      hits[index]!.key,
      hits.length > 1
        ? ` ${index + 1} of ${hits.length} nodes at this point; click again for the next.`
        : ''
    )
  }

  const onPointerUp = (event: PointerEvent) => endPointer(event, false)
  const onPointerCancel = (event: PointerEvent) => endPointer(event, true)
  const onPointerLeave = () => {
    if (pointers.size === 0) applyHover(null)
  }

  const onWheel = (event: WheelEvent) => {
    if (options.wheel === 'with-modifier' && !event.ctrlKey && !event.metaKey)
      return
    event.preventDefault()
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
    // Browsers report a trackpad pinch as Ctrl with 1/100 per step. A mouse wheel
    // with Ctrl sends the same event in large steps, which must not jump.
    const change = event.ctrlKey
      ? Math.max(-0.25, Math.min(0.25, delta / 100))
      : delta * 0.0015
    setCameraInternal(zoomCamera(camera, Math.exp(-change)))
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    let next: SpatialCamera | null = null
    const pan = event.shiftKey
    switch (event.key) {
      case 'ArrowLeft':
        next = pan
          ? panCamera(camera, viewport, 40, 0)
          : orbitCamera(camera, ORBIT_STEP, 0)
        break
      case 'ArrowRight':
        next = pan
          ? panCamera(camera, viewport, -40, 0)
          : orbitCamera(camera, -ORBIT_STEP, 0)
        break
      case 'ArrowUp':
        next = pan
          ? panCamera(camera, viewport, 0, 40)
          : orbitCamera(camera, 0, ORBIT_STEP)
        break
      case 'ArrowDown':
        next = pan
          ? panCamera(camera, viewport, 0, -40)
          : orbitCamera(camera, 0, -ORBIT_STEP)
        break
      case '+':
      case '=':
        next = zoomCamera(camera, 1.2)
        break
      case '-':
      case '_':
        next = zoomCamera(camera, 1 / 1.2)
        break
      case 'Home':
        next = fitCamera(camera, currentScene().bounds, viewport)
        break
      case ']':
        event.preventDefault()
        selectAdjacent(1)
        return
      case '[':
        event.preventDefault()
        selectAdjacent(-1)
        return
      case 'Enter':
        if (selectedKey === null) return
        event.preventDefault()
        focusKey(selectedKey)
        return
      case 'Escape':
        if (selectedKey === null) return
        applySelection(null)
        event.preventDefault()
        return
      default:
        return
    }
    event.preventDefault()
    setCameraInternal(next)
  }

  const onContextMenu = (event: Event) => event.preventDefault()
  // Canvas 2D contexts can be lost (GPU reset, memory pressure). The browser
  // restores them on its own when the event is not cancelled; until then
  // drawing pauses and selection, picking and the list keep working.
  const onContextLost = () => {
    contextLost = true
    status.textContent =
      'The spatial view is temporarily unavailable. Use the list or 2D view.'
  }
  const onContextRestored = () => {
    contextLost = false
    status.textContent = 'The spatial view is available again.'
    invalidate()
  }

  canvas.style.cursor = 'grab'
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerCancel)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('keydown', onKeyDown)
  canvas.addEventListener('contextmenu', onContextMenu)
  canvas.addEventListener('contextlost', onContextLost)
  canvas.addEventListener('contextrestored', onContextRestored)
  cleanups.push(() => {
    canvas.removeEventListener('contextlost', onContextLost)
    canvas.removeEventListener('contextrestored', onContextRestored)
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointercancel', onPointerCancel)
    canvas.removeEventListener('pointerleave', onPointerLeave)
    canvas.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('keydown', onKeyDown)
    canvas.removeEventListener('contextmenu', onContextMenu)
  })

  const ResizeObserverCtor = view?.ResizeObserver
  if (ResizeObserverCtor) {
    const observer = new ResizeObserverCtor(() => {
      // A hidden container reports 0×0; keep the last real size.
      if (container.getBoundingClientRect().width === 0) return
      const next = measure()
      if (next.width === viewport.width && next.height === viewport.height)
        return
      viewport = next
      if (needsFit) camera = fitCamera(camera, currentScene().bounds, viewport)
      invalidate()
    })
    observer.observe(container)
    cleanups.push(() => observer.disconnect())
  }

  const IntersectionObserverCtor = view?.IntersectionObserver
  if (IntersectionObserverCtor) {
    const observer = new IntersectionObserverCtor((entries) => {
      const entry = entries[entries.length - 1]
      if (!entry) return
      onScreen = entry.isIntersecting
      if (onScreen) invalidate()
    })
    observer.observe(canvas)
    cleanups.push(() => observer.disconnect())
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') invalidate()
  }
  document.addEventListener('visibilitychange', onVisibility)
  cleanups.push(() =>
    document.removeEventListener('visibilitychange', onVisibility)
  )

  let unsubscribeScene: Unsubscribe | null = null
  if (source) unsubscribeScene = source.subscribe(onSceneChange)

  function pickAllInternal(point: { x: number; y: number }) {
    return pickSpatialNodes(getProjected(), point)
  }

  onSceneChange(currentScene())
  draw()

  const assertLive = () => {
    if (disposed) throw new Error('This spatial renderer was disposed.')
  }

  const capabilities: SpatialCapabilities = Object.freeze({
    available: context !== null,
    backend: 'canvas-2d' as const,
    nodePicking: true,
    edgePicking: false as const,
    keyboardTraversal: true as const,
    touch: true as const,
    rasterExport: context !== null,
    svgExport: false as const,
    pdfExport: false as const,
    routedEdges: false as const,
    htmlNodes: false as const,
    groups: false as const,
    editing: false as const
  })
  const lostCapabilities: SpatialCapabilities = Object.freeze({
    ...capabilities,
    available: false,
    rasterExport: false
  })

  return {
    canvas,
    getScene: () => (assertLive(), currentScene()),
    getCamera: () => camera,
    setCamera(partial) {
      assertLive()
      setCameraInternal(normalizeCamera({ ...camera, ...partial }))
    },
    fit() {
      assertLive()
      setCameraInternal(fitCamera(camera, currentScene().bounds, viewport))
    },
    setView(preset) {
      assertLive()
      setCameraInternal(presetCamera(camera, preset))
    },
    focusNode(id) {
      assertLive()
      const key = keyForId(id)
      return key === null ? false : focusKey(key)
    },
    getViewport: () => viewport,
    pick(point) {
      assertLive()
      return pickAllInternal(point)[0] ?? null
    },
    pickAll(point) {
      assertLive()
      return pickAllInternal(point)
    },
    project(id) {
      assertLive()
      const key = keyForId(id)
      const entry = key === null ? undefined : getProjected().byKey.get(key)
      return entry
        ? {
            x: entry.x,
            y: entry.y,
            depth: entry.depth,
            visible: entry.visible,
            inViewport: inViewport(entry)
          }
        : null
    },
    select(id) {
      assertLive()
      applySelection(id === null ? null : keyForId(id))
    },
    selectAdjacent(step) {
      assertLive()
      return selectAdjacent(step)
    },
    getSelection() {
      return selectedKey === null
        ? null
        : (currentScene().nodeByKey.get(selectedKey) ?? null)
    },
    setHighlight(ids) {
      assertLive()
      highlight = ids === null ? null : { ids: [...ids], keys: new Set() }
      resolveHighlight(currentScene())
      invalidate()
    },
    getHighlight: () => (highlight ? [...highlight.ids] : null),
    render() {
      assertLive()
      if (frameHandle !== null) {
        view?.cancelAnimationFrame?.(frameHandle)
        frameHandle = null
      }
      draw()
    },
    getFrameStats: () => stats,
    getCapabilities: () => (contextLost ? lostCapabilities : capabilities),
    exportPng() {
      assertLive()
      if (!context || contextLost)
        return Promise.reject(
          new Error('Spatial PNG export is unavailable without a 2D canvas.')
        )
      draw()
      // Same path as the 2D renderer: synchronous toDataURL, decoded to a
      // Blob. toBlob callbacks can stall in throttled or headless tabs.
      try {
        const url = canvas.toDataURL('image/png')
        const comma = url.indexOf(',')
        if (!url.startsWith('data:image/png') || comma < 0)
          throw new Error('Spatial PNG export failed.')
        const binary = atob(url.slice(comma + 1))
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i += 1)
          bytes[i] = binary.charCodeAt(i)
        return Promise.resolve(new Blob([bytes], { type: 'image/png' }))
      } catch (error) {
        return Promise.reject(
          error instanceof Error
            ? error
            : new Error('Spatial PNG export failed.')
        )
      }
    },
    exportMetadata() {
      assertLive()
      const scene = currentScene()
      return Object.freeze({
        format: 'graphora-spatial-export' as const,
        version: 1 as const,
        projection: camera.projection,
        camera,
        viewport,
        sceneKind: scene.kind,
        sourceVersion: scene.sourceVersion,
        units: scene.units,
        axes: scene.axes,
        placedNodes: scene.nodes.length,
        excludedNodes: scene.excludedNodes.length,
        edges: scene.edges.length,
        excludedEdges: scene.excludedEdgeCount,
        selection:
          selectedKey === null
            ? null
            : (scene.nodeByKey.get(selectedKey)?.id ?? null),
        limitations: exportLimitations
      })
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (frameHandle !== null) view?.cancelAnimationFrame?.(frameHandle)
      frameHandle = null
      unsubscribeScene?.()
      for (const cleanup of cleanups.splice(0)) cleanup()
      pointers.clear()
      canvas.remove()
      status.remove()
      fallback?.remove()
      staticScene = null
      projected = null
      ordered = null
      highlight = null
    },
    get disposed() {
      return disposed
    }
  }
}
