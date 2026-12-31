import type {
  GraphRenderFrame,
  GraphRendererFrameCapability,
  RenderSnapshot,
  RenderViewIdentity
} from './contract.js'
import type { SpatialScene } from './spatial-scene.js'
import { isPreparedRenderSnapshot } from './immutable-snapshot.js'
import type { PresentationEnvironment } from './presentation-environment.js'
import {
  interpolateOpaqueColor,
  parseOpaqueColor,
  rgbPaint,
  type OpaqueRgb
} from './opaque-color.js'
import { rejectUnknownKeys } from './unknown-key.js'

export type StyleTransitionChannel = 'node.fill' | 'node.stroke' | 'edge.stroke'
/** Complete replacement policy for bounded, native opaque color transitions. */
export interface StyleTransitionOptions {
  readonly enabled?: boolean
  readonly durationMs?: number
  readonly easing?: 'linear' | 'ease-in-out'
  readonly channels?: readonly StyleTransitionChannel[]
  readonly motion?: 'auto' | 'static'
  readonly maxItems?: number
  readonly maxChannels?: number
  readonly maxSnapshotItems?: number
}
type Policy = Required<StyleTransitionOptions>
export interface StyleTransitionPaint {
  readonly kind: 'node' | 'edge'
  readonly key: string
  readonly channel: StyleTransitionChannel
  readonly from: string
  readonly target: string
  readonly current: string
  readonly progress: number
}
export interface StyleTransitionReport {
  readonly revision: number
  readonly sampleTimeMs: number | null
  readonly status: 'inactive' | 'transitioning' | 'complete' | 'failed'
  readonly activeItems: number
  readonly activeChannels: number
  readonly inspectedItems: number
  readonly sourceVersion: number | null
  readonly view?: RenderViewIdentity
  readonly paints: readonly StyleTransitionPaint[]
  readonly diagnostics: Readonly<Record<string, number>>
}
/** Internal successful paint capture; never serialized as graph or view data. */
export interface StylePaintSample {
  readonly session: number
  readonly snapshot: RenderSnapshot
  readonly report: StyleTransitionReport
  readonly nodes: ReadonlyMap<
    string,
    Readonly<{ fill?: string; stroke?: string }>
  >
  readonly edges: ReadonlyMap<string, Readonly<{ stroke?: string }>>
}
interface Track {
  from: OpaqueRgb
  to: OpaqueRgb
  target: string
  started: number
}
interface Item {
  kind: 'node' | 'edge'
  key: string
  target: Partial<Record<StyleTransitionChannel, string>>
  tracks: Map<StyleTransitionChannel, Track>
  eligible: boolean
  source?: string
  targetKey?: string
}
const channels: readonly StyleTransitionChannel[] = [
  'node.fill',
  'node.stroke',
  'edge.stroke'
]
function normalize(input: StyleTransitionOptions): Policy {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw new TypeError('Style transitions require plain options.')
  const allowed = [
    'enabled',
    'durationMs',
    'easing',
    'channels',
    'motion',
    'maxItems',
    'maxChannels',
    'maxSnapshotItems'
  ]
  const descriptors = Object.getOwnPropertyDescriptors(input)
  rejectUnknownKeys('styleTransitions', input, allowed)
  if (
    Object.values(descriptors).some(
      (entry) => !('value' in entry) || !entry.enumerable
    )
  )
    throw new TypeError(
      'Style transition options must be plain values, without accessors.'
    )
  const data: Record<string, unknown> = Object.create(null)
  for (const [key, entry] of Object.entries(descriptors))
    data[key] = entry.value
  const value = (key: string, fallback: unknown) =>
    data[key] === undefined ? fallback : data[key]
  const enabled = value('enabled', false),
    easing = value('easing', 'ease-in-out'),
    motion = value('motion', 'auto')
  if (
    typeof enabled !== 'boolean' ||
    (easing !== 'linear' && easing !== 'ease-in-out') ||
    (motion !== 'auto' && motion !== 'static')
  )
    throw new TypeError('Invalid style transition flags.')
  const number = (
    key: string,
    fallback: number,
    low: number,
    high: number,
    integer = false
  ) => {
    const result = value(key, fallback)
    if (
      typeof result !== 'number' ||
      !Number.isFinite(result) ||
      result < low ||
      result > high ||
      (integer && !Number.isInteger(result))
    )
      throw new RangeError(`Invalid style transition ${key}.`)
    return result
  }
  const selected = value('channels', channels)
  if (
    !Array.isArray(selected) ||
    Object.getPrototypeOf(selected) !== Array.prototype ||
    selected.length > 3 ||
    Reflect.ownKeys(selected).length !== selected.length + 1 ||
    Object.values(Object.getOwnPropertyDescriptors(selected)).some(
      (entry) => !('value' in entry)
    ) ||
    selected.some((channel) => !channels.includes(channel)) ||
    new Set(selected).size !== selected.length
  )
    throw new TypeError('Invalid style transition channels.')
  return Object.freeze({
    enabled,
    easing,
    motion,
    durationMs: number('durationMs', 180, 0, 2000),
    maxItems: number('maxItems', 500, 1, 2000, true),
    maxChannels: number('maxChannels', 1000, 1, 4000, true),
    maxSnapshotItems: number('maxSnapshotItems', 20000, 1, 100000, true),
    channels: Object.freeze([...selected])
  })
}
function domain(snapshot: RenderSnapshot) {
  return snapshot.view === undefined
    ? ''
    : JSON.stringify([snapshot.view.id, snapshot.view.version])
}
function progress(track: Track, time: number, policy: Policy) {
  const raw = Math.max(
    0,
    Math.min(1, (time - track.started) / policy.durationMs)
  )
  return policy.easing === 'linear' ? raw : raw * raw * (3 - 2 * raw)
}
function visible(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  snapshot: RenderSnapshot
) {
  return (
    bounds.maxX >= 0 &&
    bounds.maxY >= 0 &&
    bounds.minX <= snapshot.viewport.width &&
    bounds.minY <= snapshot.viewport.height
  )
}
export class StyleTransitionRuntime {
  private policy: Policy
  private revision = 0
  private capability: GraphRendererFrameCapability
  private mounted = false
  private session = 0
  private failed = false
  private time: number | null = null
  private previous: RenderSnapshot | null = null
  private customNodes: ReadonlyMap<string, unknown> | undefined
  private customEdges: ReadonlyMap<string, unknown> | undefined
  private viewDomain: string | null = null
  private nodes = new Map<string, Item>()
  private edges = new Map<string, Item>()
  private readonly active = new Set<Item>()
  private activeChannels = 0
  private inspected = 0
  private diagnostics: Record<string, number> = {}
  private published: StylePaintSample | null = null
  private invalidPaint = false
  get frame() {
    return this.capability
  }
  constructor(
    input: StyleTransitionOptions,
    private readonly environment: PresentationEnvironment,
    private readonly invalidate: () => void
  ) {
    this.policy = normalize(input)
    this.capability = this.createCapability()
  }
  private createCapability(): GraphRendererFrameCapability {
    const revision = this.revision
    return Object.freeze({
      needsFrame: () =>
        revision === this.revision && this.canRun() && this.activeChannels > 0,
      onError: () => {
        if (revision !== this.revision) return
        this.failed = true
        this.finish(false)
        if (this.published)
          this.published = Object.freeze({
            ...this.published,
            report: Object.freeze({
              ...this.published.report,
              status: 'failed',
              activeItems: 0,
              activeChannels: 0
            })
          })
      }
    })
  }
  isEnabled() {
    return this.policy.enabled
  }
  private canRun() {
    return (
      this.mounted &&
      this.policy.enabled &&
      !this.failed &&
      this.policy.motion !== 'static' &&
      this.policy.durationMs > 0 &&
      !this.environment.hidden &&
      !this.environment.reduced
    )
  }
  configure(input: StyleTransitionOptions) {
    const next = normalize(input)
    this.finish(false)
    this.policy = next
    this.revision++
    this.failed = false
    this.capability = this.createCapability()
    this.previous = null
    this.invalidate()
  }
  mount() {
    this.mounted = true
    this.session++
    this.revision++
    this.capability = this.createCapability()
    this.previous = null
  }
  unmount() {
    this.finish(false)
    this.mounted = false
    this.session++
    this.revision++
    this.capability = this.createCapability()
    this.nodes.clear()
    this.edges.clear()
    this.previous = null
    this.viewDomain = null
    this.time = null
    this.published = null
    this.invalidPaint = false
  }
  finish(invalidate = true) {
    for (const item of this.active) item.tracks.clear()
    this.active.clear()
    this.activeChannels = 0
    if (invalidate) this.invalidate()
  }
  environmentChanged() {
    if (this.environment.hidden || this.environment.reduced) this.finish(false)
  }
  getReport() {
    return this.published?.report ?? null
  }
  invalidatePublishedPaint() {
    this.invalidPaint = true
    this.published = null
  }
  capture(snapshot: RenderSnapshot): StylePaintSample | null {
    if (!this.policy.enabled)
      return !this.invalidPaint &&
        this.published?.snapshot === snapshot &&
        this.published.report.paints.length > 0
        ? this.published
        : null
    if (this.invalidPaint)
      throw new Error(
        'Style transition export requires a successful live paint after the rendering failure.'
      )
    if (this.published && this.published.snapshot !== snapshot)
      throw new Error(
        'Style transition export sample does not match the canonical live snapshot.'
      )
    return this.published
  }
  publish(sample: StylePaintSample) {
    if (!this.mounted || sample.session !== this.session) return
    this.published = sample
    this.invalidPaint = false
  }
  seed(
    snapshot: RenderSnapshot,
    scene: SpatialScene,
    customNodes?: ReadonlyMap<string, unknown>,
    customEdges?: ReadonlyMap<string, unknown>
  ) {
    if (this.previous === null)
      this.prepare(snapshot, scene, customNodes, customEdges, undefined)
  }
  private diagnostic(key: string) {
    this.diagnostics[key] = (this.diagnostics[key] ?? 0) + 1
  }
  prepare(
    snapshot: RenderSnapshot,
    scene: SpatialScene,
    customNodes: ReadonlyMap<string, unknown> | undefined,
    customEdges: ReadonlyMap<string, unknown> | undefined,
    frame: GraphRenderFrame | undefined
  ): StylePaintSample {
    if (frame !== undefined) {
      if (!Number.isFinite(frame.timeMs))
        throw new TypeError('Style frame time must be finite.')
      this.time = Math.max(this.time ?? frame.timeMs, frame.timeMs)
    }
    if (!this.canRun()) this.finish(false)
    if (!isPreparedRenderSnapshot(snapshot)) {
      this.finish(false)
      this.nodes.clear()
      this.edges.clear()
      this.previous = null
      this.diagnostics = { 'snapshot-unprepared': 1 }
      return this.sample(snapshot)
    }
    if (
      this.previous !== snapshot ||
      this.customNodes !== customNodes ||
      this.customEdges !== customEdges
    ) {
      this.customNodes = customNodes
      this.customEdges = customEdges
      this.diagnostics = {}
      this.inspected = 0
      const nextDomain = domain(snapshot)
      if (this.viewDomain !== null && this.viewDomain !== nextDomain) {
        this.finish(false)
        this.nodes.clear()
        this.edges.clear()
        this.diagnostic('view-reset')
      }
      this.viewDomain = nextDomain
      const nextNodes = new Map<string, Item>(),
        nextEdges = new Map<string, Item>()
      for (const kind of ['node', 'edge'] as const) {
        const records = kind === 'node' ? snapshot.nodes : snapshot.edges,
          old = kind === 'node' ? this.nodes : this.edges,
          next = kind === 'node' ? nextNodes : nextEdges
        for (
          let index = 0;
          index < records.length &&
          this.inspected < this.policy.maxSnapshotItems;
          index++
        ) {
          this.inspected++
          const record = records[index],
            bounds =
              kind === 'node'
                ? scene.nodeBounds.at(index)
                : scene.edgeBounds.at(index)
          const eligible =
            record.style.visible &&
            record.style.opacity > 0 &&
            visible(bounds, snapshot) &&
            !(kind === 'node' ? customNodes : customEdges)?.has(record.key)
          let item = old.get(record.key)
          const edge = kind === 'edge' ? snapshot.edges[index] : undefined
          if (
            item &&
            edge &&
            (item.source !== edge.sourceKey ||
              item.targetKey !== edge.targetKey)
          ) {
            this.drop(item)
            item = undefined
            this.diagnostic('endpoint-reset')
          }
          if (!item)
            item = {
              kind,
              key: record.key,
              target: {},
              tracks: new Map(),
              eligible: false,
              ...(edge
                ? { source: edge.sourceKey, targetKey: edge.targetKey }
                : {})
            }
          for (const channel of this.policy.channels) {
            if (!channel.startsWith(kind + '.')) continue
            const target =
              channel === 'node.fill'
                ? snapshot.nodes[index].style.fill
                : record.style.stroke
            const previous = item.target[channel]
            if (previous !== target) {
              const existing = item.tracks.get(channel),
                to = parseOpaqueColor(target)
              if (
                existing &&
                to &&
                existing.to.every((value, i) => value === to[i])
              )
                existing.target = target
              else {
                const from = existing
                  ? interpolateOpaqueColor(
                      existing.from,
                      existing.to,
                      progress(
                        existing,
                        this.time ?? existing.started,
                        this.policy
                      )
                    )
                  : previous === undefined
                    ? null
                    : parseOpaqueColor(previous)
                if (existing) {
                  item.tracks.delete(channel)
                  this.activeChannels--
                  if (item.tracks.size === 0) this.active.delete(item)
                }
                if (
                  this.canRun() &&
                  frame !== undefined &&
                  item.eligible &&
                  eligible &&
                  previous !== undefined
                ) {
                  if (!from || !to) this.diagnostic('unsupported-color')
                  else if (
                    this.activeChannels >= this.policy.maxChannels ||
                    (!this.active.has(item) &&
                      this.active.size >= this.policy.maxItems)
                  )
                    this.diagnostic('track-budget')
                  else {
                    item.tracks.set(channel, {
                      from,
                      to,
                      target,
                      started: this.time!
                    })
                    this.activeChannels++
                    this.active.add(item)
                  }
                }
              }
            }
            item.target[channel] = target
          }
          if (!eligible) this.drop(item)
          item.eligible = eligible
          next.set(item.key, item)
        }
      }
      if (this.inspected < snapshot.nodes.length + snapshot.edges.length)
        this.diagnostic('snapshot-budget')
      for (const item of [...this.active])
        if (!(item.kind === 'node' ? nextNodes : nextEdges).has(item.key))
          this.drop(item)
      this.nodes = nextNodes
      this.edges = nextEdges
      this.previous = snapshot
    }
    return this.sample(snapshot)
  }
  private drop(item: Item) {
    this.activeChannels -= item.tracks.size
    item.tracks.clear()
    this.active.delete(item)
  }
  private sample(snapshot: RenderSnapshot): StylePaintSample {
    const nodes = new Map<
        string,
        Readonly<{ fill?: string; stroke?: string }>
      >(),
      edges = new Map<string, Readonly<{ stroke?: string }>>(),
      paints: StyleTransitionPaint[] = []
    for (const item of [...this.active]) {
      const output: { fill?: string; stroke?: string } = {}
      for (const [channel, track] of item.tracks) {
        const amount = progress(track, this.time ?? track.started, this.policy),
          current =
            amount >= 1
              ? track.target
              : rgbPaint(interpolateOpaqueColor(track.from, track.to, amount))
        output[channel === 'node.fill' ? 'fill' : 'stroke'] = current
        paints.push(
          Object.freeze({
            kind: item.kind,
            key: item.key,
            channel,
            from: rgbPaint(track.from),
            target: track.target,
            current,
            progress: amount
          })
        )
        if (amount >= 1) {
          item.tracks.delete(channel)
          this.activeChannels--
        }
      }
      if (Object.keys(output).length)
        (item.kind === 'node' ? nodes : edges).set(
          item.key,
          Object.freeze(output)
        )
      if (item.tracks.size === 0) this.active.delete(item)
    }
    const report: StyleTransitionReport = Object.freeze({
      revision: this.revision,
      sampleTimeMs: this.time,
      status: this.failed
        ? 'failed'
        : !this.policy.enabled
          ? 'inactive'
          : this.activeChannels
            ? 'transitioning'
            : 'complete',
      activeItems: this.active.size,
      activeChannels: this.activeChannels,
      inspectedItems: this.inspected,
      sourceVersion: snapshot.sourceVersion ?? snapshot.version ?? null,
      ...(snapshot.view ? { view: Object.freeze({ ...snapshot.view }) } : {}),
      paints: Object.freeze(paints),
      diagnostics: Object.freeze({ ...this.diagnostics })
    })
    return Object.freeze({
      session: this.session,
      snapshot,
      report,
      nodes,
      edges
    })
  }
}

export function scopedStyleTransitionReport(
  snapshot: RenderSnapshot,
  sample: StylePaintSample
): StyleTransitionReport {
  const nodes = new Set(snapshot.nodes.map((node) => node.key)),
    edges = new Set(snapshot.edges.map((edge) => edge.key))
  const paints = sample.report.paints.filter((paint) =>
    (paint.kind === 'node' ? nodes : edges).has(paint.key)
  )
  const active = paints.filter((paint) => paint.progress < 1),
    activeNodes = new Set(
      active.filter((paint) => paint.kind === 'node').map((paint) => paint.key)
    ),
    activeEdges = new Set(
      active.filter((paint) => paint.kind === 'edge').map((paint) => paint.key)
    )
  return Object.freeze({
    ...sample.report,
    status:
      sample.report.status === 'failed' || sample.report.status === 'inactive'
        ? sample.report.status
        : active.length
          ? 'transitioning'
          : 'complete',
    activeItems: activeNodes.size + activeEdges.size,
    activeChannels: active.length,
    paints: Object.freeze(paints)
  })
}
