import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import type {
  RenderSnapshot,
  GraphRendererFrameCapability,
  GraphRenderFrame,
  RenderViewIdentity
} from './contract.js'
import type { SpatialScene } from './spatial-scene.js'
import type { ScreenPoint, ViewportState } from './viewport.js'
import {
  flattenEdgePath,
  groupEdgeFlowDots,
  isTransparentEdgePaint
} from './edge-paths.js'
import { PresentationEnvironment } from './presentation-environment.js'
import { rejectUnknownKeys } from './unknown-key.js'

export interface EdgeFlowSourceContext {
  readonly source: GraphSnapshot
  readonly view: {
    readonly sourceVersion: number
    readonly view?: RenderViewIdentity
    readonly provenance: {
      readonly edges: readonly {
        readonly kind: string
        readonly visibleKey: string
        readonly sourceEdgeKeys: readonly string[]
      }[]
    }
  }
}
export interface EdgeFlowOptions {
  readonly enabled?: boolean
  readonly activeEdgeIds?: readonly GraphId[]
  readonly sourceContext?: () => EdgeFlowSourceContext
  readonly speed?: number
  readonly dotRadius?: number
  readonly spacing?: number
  readonly dotColor?: string
  readonly motion?: 'auto' | 'static'
  readonly maxActiveEdges?: number
  readonly maxOwnerRecords?: number
  readonly maxRenderEdges?: number
  readonly maxRoutePointsPerEdge?: number
  readonly maxSegmentsPerEdge?: number
  readonly maxSegments?: number
  readonly maxDotsPerEdge?: number
  readonly maxDots?: number
}
interface Policy extends Required<
  Omit<EdgeFlowOptions, 'activeEdgeIds' | 'sourceContext'>
> {
  readonly activeEdgeIds: readonly string[]
  readonly sourceContext?: () => EdgeFlowSourceContext
}
export interface EdgeFlowDot extends ScreenPoint {
  readonly edgeId: GraphId
  readonly edgeKey: string
  readonly radius: number
  readonly color: string
  readonly opacity: number
}
export interface EdgeFlowReport {
  readonly revision: number
  readonly status:
    'inactive' | 'paused' | 'complete' | 'partial' | 'failed' | 'superseded'
  readonly pauseReason: string | null
  readonly phase: number
  readonly sourceVersion: number | null
  readonly view?: RenderViewIdentity
  readonly viewport: ViewportState
  readonly eligibleEdgeIds: readonly GraphId[]
  readonly dots: readonly EdgeFlowDot[]
  readonly ownerRecords: number
  readonly renderEdges: number
  readonly segments: number
  readonly omissions: Readonly<Record<string, number>>
  readonly crossingStatus: string
}
const limits = {
  maxActiveEdges: [200, 1000],
  maxOwnerRecords: [20000, 100000],
  maxRenderEdges: [20000, 100000],
  maxRoutePointsPerEdge: [512, 2048],
  maxSegmentsPerEdge: [256, 512],
  maxSegments: [20000, 50000],
  maxDotsPerEdge: [8, 32],
  maxDots: [1000, 4000]
} as const
function policy(input: EdgeFlowOptions): Policy {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    (Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null)
  )
    throw new TypeError('Flow options require a plain object.')
  const allowed = [
    'enabled',
    'activeEdgeIds',
    'sourceContext',
    'speed',
    'dotRadius',
    'spacing',
    'dotColor',
    'motion',
    ...Object.keys(limits)
  ]
  const descriptors = Object.getOwnPropertyDescriptors(input)
  rejectUnknownKeys('Edge flow options', input, allowed)
  if (
    Object.values(descriptors).some(
      (entry) => !('value' in entry) || !entry.enumerable
    )
  )
    throw new TypeError(
      'Edge flow options must be plain values, without accessors.'
    )
  const values = Object.fromEntries(
    Object.entries(descriptors).map(([key, entry]) => [key, entry.value])
  )
  const result = {
    enabled: values.enabled === undefined ? false : values.enabled,
    speed: values.speed === undefined ? 48 : values.speed,
    dotRadius: values.dotRadius === undefined ? 2.5 : values.dotRadius,
    spacing: values.spacing === undefined ? 48 : values.spacing,
    dotColor: values.dotColor === undefined ? '#ffffff' : values.dotColor,
    motion: values.motion === undefined ? 'auto' : values.motion,
    ...Object.fromEntries(
      Object.entries(limits).map(([key, [fallback]]) => [
        key,
        values[key] === undefined ? fallback : values[key]
      ])
    )
  }
  if (
    typeof result.enabled !== 'boolean' ||
    (result.motion !== 'auto' && result.motion !== 'static') ||
    typeof result.dotColor !== 'string' ||
    !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(result.dotColor)
  )
    throw new TypeError('Invalid flow flags or hex color.')
  for (const [key, low, high] of [
    ['speed', 0, 240],
    ['dotRadius', 1, 6],
    ['spacing', 12, 512]
  ] as const) {
    const value = result[key]
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < low ||
      value > high
    )
      throw new RangeError(`Invalid flow ${key}.`)
  }
  for (const [key, [, maximum]] of Object.entries(limits)) {
    const value = result[key as keyof typeof result]
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > maximum
    )
      throw new RangeError(`Invalid flow ${key}.`)
  }
  const ids = values.activeEdgeIds === undefined ? [] : values.activeEdgeIds
  if (
    !Array.isArray(ids) ||
    Object.getPrototypeOf(ids) !== Array.prototype ||
    ids.length > (result as unknown as Policy).maxActiveEdges ||
    Reflect.ownKeys(ids).length !== ids.length + 1 ||
    Object.values(Object.getOwnPropertyDescriptors(ids)).some(
      (entry) => !('value' in entry)
    )
  )
    throw new RangeError('Invalid bounded flow ID array.')
  const activeEdgeIds: string[] = [],
    seen = new Set<string>()
  for (const id of ids) {
    if (!(
      typeof id === 'string' ||
      (typeof id === 'number' && Number.isFinite(id))
    ))
      throw new TypeError('Invalid flow source ID.')
    const key = String(id)
    if (seen.has(key)) throw new TypeError('Duplicate canonical flow ID.')
    seen.add(key)
    activeEdgeIds.push(key)
  }
  if (
    values.sourceContext !== undefined &&
    typeof values.sourceContext !== 'function'
  )
    throw new TypeError('Flow source context must be a function.')
  if (result.enabled && !values.sourceContext)
    throw new TypeError('Enabled flow requires source provenance.')
  return Object.freeze({
    ...result,
    activeEdgeIds: Object.freeze(activeEdgeIds),
    ...(values.sourceContext === undefined
      ? {}
      : { sourceContext: values.sourceContext })
  }) as Policy
}
type Part =
  | {
      kind: 'line'
      source: ScreenPoint
      target: ScreenPoint
      length: number
      end: number
    }
  | {
      kind: 'arc'
      center: ScreenPoint
      radius: number
      angle: number
      length: number
      end: number
    }
interface Path {
  id: GraphId
  key: string
  index: number
  opacity: number
  parts: Part[]
  total: number
  start: number
  span: number
  /** Dots before it are never in view. */
  firstSlot: number
  slots: number
  markers: readonly {
    bounds: { minX: number; minY: number; maxX: number; maxY: number }
  }[]
}
interface Plan {
  paths: Path[]
  ownerRecords: number
  renderEdges: number
  segments: number
  omissions: Record<string, number>
}
export interface EdgeFlowCapture {
  readonly revision: number
  readonly phase: number
  readonly policy: Policy
  readonly pauseReason: string | null
}
function finite(point: ScreenPoint) {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Math.abs(point.x) <= 1e8 &&
    Math.abs(point.y) <= 1e8
  )
}
function sameView(
  a: RenderViewIdentity | undefined,
  b: RenderViewIdentity | undefined
) {
  return a === undefined
    ? b === undefined
    : b !== undefined && a.id === b.id && a.version === b.version
}
function locate(path: Path, distance: number): ScreenPoint {
  let low = 0,
    high = path.parts.length - 1
  while (low < high) {
    const middle = (low + high) >>> 1
    if (path.parts[middle].end < distance) low = middle + 1
    else high = middle
  }
  const part = path.parts[low],
    ratio = Math.max(
      0,
      Math.min(1, (distance - (part.end - part.length)) / part.length)
    )
  if (part.kind === 'line')
    return {
      x: part.source.x + (part.target.x - part.source.x) * ratio,
      y: part.source.y + (part.target.y - part.source.y) * ratio
    }
  const angle = part.angle + Math.PI * ratio
  return {
    x: part.center.x + Math.cos(angle) * part.radius,
    y: part.center.y + Math.sin(angle) * part.radius
  }
}
/** From where to where along a path it is in view. */
function visibleStretch(
  { parts }: Path,
  width: number,
  height: number,
  radius: number
): { from: number; to: number } | null {
  let from = Infinity,
    to = -Infinity
  for (const part of parts) {
    let first = 0,
      last = 1
    if (part.kind === 'line') {
      const { source, target } = part
      for (const [at, by, size] of [
        [source.x, target.x - source.x, width],
        [source.y, target.y - source.y, height]
      ]) {
        const low = (-radius - at) / by,
          high = (size + radius - at) / by
        if (by !== 0) {
          first = Math.max(first, Math.min(low, high))
          last = Math.min(last, Math.max(low, high))
        } else if (at < -radius || at > size + radius) last = -1
      }
    }
    if (first > last) continue
    const start = part.end - part.length
    from = Math.min(from, start + first * part.length)
    to = Math.max(to, start + last * part.length)
  }
  return from <= to ? { from, to } : null
}
export class EdgeFlowRuntime {
  private options: Policy
  private revision = 0
  private phase = 0
  private time: number | null = null
  private paused = false
  private failed = false
  private document: Document | null = null
  private readonly motionEnvironment: PresentationEnvironment
  private readonly ownsEnvironment: boolean
  private cache: {
    snapshot: RenderSnapshot
    scene: SpatialScene
    revision: number
    plan: Plan
  } | null = null
  private report: EdgeFlowReport | null = null
  private capability: GraphRendererFrameCapability
  get frame(): GraphRendererFrameCapability {
    return this.capability
  }
  constructor(
    input: EdgeFlowOptions,
    private readonly invalidate: () => void,
    environment?: PresentationEnvironment
  ) {
    this.options = policy(input)
    this.ownsEnvironment = environment === undefined
    this.motionEnvironment =
      environment ??
      new PresentationEnvironment(() => {
        this.time = null
        this.invalidate()
      })
    this.capability = this.createCapability()
  }
  private createCapability(): GraphRendererFrameCapability {
    const revision = this.revision
    return Object.freeze({
      needsFrame: () => revision === this.revision && this.needsFrame(),
      onError: () => {
        if (revision !== this.revision) return
        this.failed = true
        this.time = null
        this.cache = null
        if (this.report)
          this.report = Object.freeze({
            ...this.report,
            status: 'failed',
            pauseReason: 'failed'
          })
      }
    })
  }
  getReport() {
    return this.report
  }
  isEnabled() {
    return this.options.enabled
  }
  private reason(): string | null {
    return !this.options.enabled
      ? 'disabled'
      : !this.document
        ? 'unmounted'
        : this.failed
          ? 'failed'
          : this.paused
            ? 'app-paused'
            : this.motionEnvironment.hidden
              ? 'hidden'
              : this.motionEnvironment.reduced
                ? 'reduced-motion'
                : this.options.motion === 'static'
                  ? 'static'
                  : this.options.speed === 0
                    ? 'zero-speed'
                    : null
  }
  private needsFrame(): boolean {
    return (
      this.reason() === null &&
      this.cache !== null &&
      this.cache.plan.paths.length > 0
    )
  }
  capture(): EdgeFlowCapture {
    return Object.freeze({
      revision: this.revision,
      policy: this.options,
      phase: this.phase,
      pauseReason: this.reason()
    })
  }
  configure(input: EdgeFlowOptions) {
    const next = policy(input)
    this.options = next
    this.revision++
    this.phase = 0
    this.time = null
    this.failed = false
    this.cache = null
    this.report = null
    this.capability = this.createCapability()
    try {
      this.environment()
    } catch (error) {
      this.capability.onError(error)
      throw error
    }
    this.invalidate()
  }
  pause(value: boolean) {
    if (typeof value !== 'boolean')
      throw new TypeError('Flow pause must be boolean.')
    if (this.paused === value) return
    this.paused = value
    this.time = null
    this.invalidate()
  }
  advance(frame: GraphRenderFrame | undefined) {
    if (frame === undefined) return
    if (!frame || !Number.isFinite(frame.timeMs))
      throw new TypeError('Flow frame time must be finite.')
    if (this.reason() !== null) {
      this.time = null
      return
    }
    if (this.time !== null)
      this.phase =
        (this.phase +
          (Math.max(0, Math.min(100, frame.timeMs - this.time)) *
            this.options.speed) /
            1000) %
        this.options.spacing
    this.time = frame.timeMs
  }
  mount(document: Document) {
    this.document = document
    this.revision++
    this.capability = this.createCapability()
    this.time = null
    this.cache = null
    try {
      this.environment()
      if (this.ownsEnvironment) this.motionEnvironment.mount(document)
    } catch (error) {
      this.capability.onError(error)
      throw error
    }
  }
  unmount() {
    this.document = null
    this.revision++
    this.time = null
    this.cache = null
    this.report = null
    this.capability = this.createCapability()
    if (this.ownsEnvironment) this.motionEnvironment.unmount()
  }
  invalidateGeometry() {
    this.cache = null
    this.time = null
  }
  environmentChanged() {
    this.time = null
  }
  private environment() {
    if (this.ownsEnvironment)
      this.motionEnvironment.setEnabled(this.options.enabled)
  }
  resolve(
    snapshot: RenderSnapshot,
    scene: SpatialScene,
    excluded: ReadonlyMap<string, unknown> | undefined,
    capture = this.capture(),
    live = false
  ): EdgeFlowReport {
    let plan =
      this.cache?.snapshot === snapshot &&
      this.cache.scene === scene &&
      this.cache.revision === capture.revision
        ? this.cache.plan
        : null
    if (!plan) plan = this.prepare(snapshot, scene, excluded, capture)
    const current =
      capture.revision === this.revision && capture.policy === this.options
    const dots: EdgeFlowDot[] = []
    for (const path of plan.paths)
      for (let index = 0; index < path.slots; index++) {
        const travel =
          capture.phase + (path.firstSlot + index) * capture.policy.spacing
        if (travel > path.span) continue
        const point = locate(path, path.start + travel),
          radius = capture.policy.dotRadius
        if (
          !finite(point) ||
          point.x + radius < 0 ||
          point.y + radius < 0 ||
          point.x - radius > snapshot.viewport.width ||
          point.y - radius > snapshot.viewport.height
        )
          continue
        if (
          path.markers.some(
            ({ bounds }) =>
              point.x + radius >= bounds.minX &&
              point.x - radius <= bounds.maxX &&
              point.y + radius >= bounds.minY &&
              point.y - radius <= bounds.maxY
          )
        )
          continue
        dots.push(
          Object.freeze({
            ...point,
            edgeId: path.id,
            edgeKey: path.key,
            radius,
            color: capture.policy.dotColor,
            opacity: path.opacity
          })
        )
      }
    const active =
      capture.policy.enabled && capture.policy.activeEdgeIds.length > 0
    const result: EdgeFlowReport = Object.freeze({
      revision: capture.revision,
      phase: capture.phase,
      status: !current
        ? 'superseded'
        : capture.pauseReason === 'failed'
          ? 'failed'
          : !active
            ? 'inactive'
            : capture.pauseReason
              ? 'paused'
              : Object.keys(plan.omissions).length
                ? 'partial'
                : 'complete',
      pauseReason: capture.pauseReason,
      sourceVersion: snapshot.sourceVersion ?? snapshot.version ?? null,
      ...(snapshot.view ? { view: Object.freeze({ ...snapshot.view }) } : {}),
      viewport: Object.freeze({
        ...snapshot.viewport,
        center: Object.freeze({ ...snapshot.viewport.center })
      }),
      eligibleEdgeIds: Object.freeze(plan.paths.map((path) => path.id)),
      dots: Object.freeze(dots),
      ownerRecords: plan.ownerRecords,
      renderEdges: plan.renderEdges,
      segments: plan.segments,
      omissions: Object.freeze({ ...plan.omissions }),
      crossingStatus: scene.crossings?.status ?? 'disabled'
    })
    if (live && current) {
      this.cache = { snapshot, scene, revision: capture.revision, plan }
      this.report = result
      if (!plan.paths.length) this.time = null
    }
    return result
  }
  private prepare(
    snapshot: RenderSnapshot,
    scene: SpatialScene,
    excluded: ReadonlyMap<string, unknown> | undefined,
    capture: EdgeFlowCapture
  ): Plan {
    const config = capture.policy,
      plan: Plan = {
        paths: [],
        ownerRecords: 0,
        renderEdges: 0,
        segments: 0,
        omissions: {}
      }
    const omit = (reason: string) => {
      plan.omissions[reason] = (plan.omissions[reason] ?? 0) + 1
    }
    if (
      !config.enabled ||
      config.activeEdgeIds.length === 0 ||
      capture.pauseReason === 'failed'
    )
      return plan
    if (capture.revision !== this.revision || config !== this.options) {
      omit('superseded')
      return plan
    }
    const context = config.sourceContext!()
    if (capture.revision !== this.revision || config !== this.options) {
      omit('superseded')
      return plan
    }
    if (
      context.source.version !== context.view.sourceVersion ||
      (snapshot.sourceVersion ?? snapshot.version) !== context.source.version ||
      !sameView(snapshot.view, context.view.view)
    ) {
      omit('stale-source')
      return plan
    }
    const registered = new Set(config.activeEdgeIds),
      owners = new Map<string, { directed: boolean; id: GraphId }>(),
      visible = new Map<string, string>()
    let sourceComplete = true,
      viewComplete = true
    for (const edge of context.source.edges) {
      if (plan.ownerRecords >= config.maxOwnerRecords) {
        sourceComplete = false
        break
      }
      plan.ownerRecords++
      if (registered.has(edge.key)) owners.set(edge.key, edge)
    }
    for (const item of context.view.provenance.edges) {
      if (plan.ownerRecords >= config.maxOwnerRecords) {
        viewComplete = false
        break
      }
      plan.ownerRecords++
      if (
        item.kind === 'source' &&
        item.sourceEdgeKeys.length === 1 &&
        registered.has(item.sourceEdgeKeys[0])
      )
        visible.set(item.visibleKey, item.sourceEdgeKeys[0])
    }
    if (!sourceComplete || !viewComplete) omit('owner-record-budget')
    const found = new Set<string>()
    let dots = 0
    for (
      let index = 0;
      index < Math.min(snapshot.edges.length, config.maxRenderEdges);
      index++
    ) {
      plan.renderEdges++
      const edge = snapshot.edges[index],
        sourceKey = visible.get(edge.key)
      if (sourceKey === undefined) continue
      const source = owners.get(sourceKey)
      if (!source) continue
      found.add(sourceKey)
      if (!source.directed || !edge.directed) {
        omit('undirected')
        continue
      }
      if (!edge.style.visible || edge.style.opacity <= 0) {
        omit('hidden')
        continue
      }
      if (!Number.isFinite(edge.style.opacity) || edge.style.opacity > 1) {
        omit('invalid-opacity')
        continue
      }
      if (isTransparentEdgePaint(edge.style.stroke)) {
        omit('static-direction-unavailable')
        continue
      }
      if (excluded?.has(edge.key)) {
        omit('custom-visual')
        continue
      }
      const { width, height } = snapshot.viewport
      if (!scene.edgeBounds.shows(index, width, height, config.dotRadius)) {
        omit('offscreen')
        continue
      }
      const markers = scene.edgeMarkers.get(edge.key) ?? []
      if (
        !markers.some(
          (marker) => marker.endpoint === 'end' && marker.shape === 'triangle'
        )
      ) {
        omit('static-direction-unavailable')
        continue
      }
      const geometry = scene.geometries.get(edge.key)
      if (!geometry) {
        omit('geometry')
        continue
      }
      if (dots >= config.maxDots) {
        omit('dot-budget')
        continue
      }
      const allowance = Math.min(
        config.maxSegmentsPerEdge,
        config.maxSegments - plan.segments
      )
      if (allowance < 1) {
        omit('segment-budget')
        continue
      }
      if (
        geometry.kind === 'polyline' &&
        geometry.points.length > config.maxRoutePointsPerEdge
      ) {
        omit('route-points')
        continue
      }
      const path: Path = {
        id: source.id,
        key: edge.key,
        index,
        opacity: edge.style.opacity,
        parts: [],
        total: 0,
        start: 0,
        span: 0,
        firstSlot: 0,
        slots: 0,
        markers
      }
      const line = (a: ScreenPoint, b: ScreenPoint) => {
        if (!finite(a) || !finite(b)) return false
        const length = Math.hypot(b.x - a.x, b.y - a.y)
        if (length === 0) return true
        path.total += length
        path.parts.push({
          kind: 'line',
          source: a,
          target: b,
          length,
          end: path.total
        })
        return true
      }
      const display = scene.crossingDisplays.get(edge.key)
      let valid = true
      if (display) {
        let count = 0
        for (const part of display.parts) {
          count +=
            part.kind === 'bridge' ? 1 : Math.max(0, part.points.length - 1)
          if (count > allowance) break
        }
        plan.segments += Math.min(count, allowance)
        if (count > allowance) {
          omit('segment-budget')
          continue
        }
        for (const part of display.parts) {
          if (part.kind === 'bridge') {
            const bridge = part.bridge,
              length = bridge.radius * Math.PI
            path.total += length
            path.parts.push({
              kind: 'arc',
              center: bridge.center,
              radius: bridge.radius,
              angle: bridge.startAngle,
              length,
              end: path.total
            })
          } else
            for (let item = 1; item < part.points.length; item++)
              if (!line(part.points[item - 1], part.points[item])) valid = false
        }
      } else {
        const flattened = flattenEdgePath(geometry, allowance)
        plan.segments += flattened ? flattened.points.length - 1 : allowance
        if (!flattened) {
          omit('segment-budget')
          continue
        } else
          for (let item = 1; item < flattened.points.length; item++)
            if (!line(flattened.points[item - 1], flattened.points[item]))
              valid = false
      }
      if (!valid || !Number.isFinite(path.total) || path.total === 0) {
        omit('geometry')
        continue
      }
      const first = locate(path, 0),
        last = locate(path, path.total)
      let start = config.dotRadius,
        end = config.dotRadius
      for (const marker of markers) {
        const point = marker.endpoint === 'start' ? first : last,
          box = marker.bounds
        const distance =
          Math.hypot(
            Math.max(
              Math.abs(box.minX - point.x),
              Math.abs(box.maxX - point.x)
            ),
            Math.max(Math.abs(box.minY - point.y), Math.abs(box.maxY - point.y))
          ) + config.dotRadius
        if (marker.endpoint === 'start') start = Math.max(start, distance)
        else end = Math.max(end, distance)
      }
      path.start = start
      path.span = path.total - start - end
      if (path.span <= 0) {
        omit('marker-clearance')
        continue
      }
      // Count only dots in view, so that a long edge flows wherever one looks.
      const seen = visibleStretch(path, width, height, config.dotRadius)
      if (!seen) {
        omit('offscreen')
        continue
      }
      path.firstSlot = Math.max(
        0,
        Math.ceil((seen.from - start) / config.spacing) - 1
      )
      const wanted =
        Math.floor(Math.min(path.span, seen.to - start) / config.spacing) +
        1 -
        path.firstSlot
      path.slots = Math.min(
        wanted,
        config.maxDotsPerEdge,
        config.maxDots - dots
      )
      if (path.slots < wanted) omit('dot-budget')
      if (path.slots <= 0) continue
      dots += path.slots
      plan.paths.push(path)
    }
    const renderComplete = snapshot.edges.length <= config.maxRenderEdges
    if (!renderComplete) omit('render-edge-budget')
    for (const key of registered)
      if (!found.has(key))
        omit(
          !sourceComplete || !viewComplete || !renderComplete
            ? 'owner-unchecked'
            : owners.has(key)
              ? 'owner-hidden'
              : 'owner-missing'
        )
    return plan
  }

  dotsByEdge(report: EdgeFlowReport) {
    return groupEdgeFlowDots(report)
  }
}
