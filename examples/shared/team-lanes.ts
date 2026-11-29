import type { GraphBounds, GraphNode, Point } from '@graphspotlight/core'
import {
  ConstrainedDagLayout,
  captureHierarchyBaseline,
  type ConstrainedDagDiagnostics,
  type ConstrainedDagLayoutOptions,
  type GraphLayout,
  type HierarchyBaseline,
  type LayoutInput,
  type LayoutNodeGeometry,
  type LayoutNodePosition,
  type LayoutResult,
  type LayoutRunContext,
  type LayoutViewIdentity
} from '@graphspotlight/layouts'
import type { CanvasGraphLayer } from '@graphspotlight/renderer'

/**
 * Team/zone lane recipe (LAY-11).
 *
 * Application-owned teaching code, **not** a Graphora package export: copy it
 * into an application and adapt the accessors. It composes the public
 * `ConstrainedDagLayout` for dependency stages (the flow axis) and adds one
 * cross-axis band per team, zone or other business category. Lane geometry is
 * returned separately from the source graph; no lane record is written into
 * node data, attributes or synthetic graph nodes.
 */
export interface TeamLaneLayoutOptions<N = unknown> {
  /** Business category of a node. `null`, `undefined` or `''` means missing. */
  readonly lane: (node: GraphNode<N>) => string | null | undefined
  /**
   * Declared lane order. Declared lanes stay visible while empty, so filters
   * and removals never shift the remaining lanes. Undeclared lanes found in
   * the data follow in code-unit order and are reported.
   */
  readonly laneOrder?: readonly string[]
  /** Visible header text; defaults to the lane id. */
  readonly laneLabel?: (laneId: string) => string
  /** Where nodes without a category go. */
  readonly missingLane?: {
    readonly id?: string
    readonly label?: string
    readonly position?: 'start' | 'end'
    /** Keep the missing lane visible while empty. Default false. */
    readonly keepWhenEmpty?: boolean
  }
  /**
   * Optional within-cell order. Ties and the default fall back to the DAG's
   * deterministic rank order (prior baseline order, then normalized key).
   */
  readonly nodeOrder?: (node: GraphNode<N>) => number
  /** Flow axis for dependency stages. Lanes are stacked across it. */
  readonly direction?: 'LR' | 'TB'
  /** Gap between adjacent dependency stages. Default 56. */
  readonly rankGap?: number
  /** Gap between cards inside one lane cell. Default 16. */
  readonly nodeGap?: number
  /** Gap between neighbouring lanes. Default 12. */
  readonly laneGap?: number
  /** Header band thickness at the start of each lane. Default 34. */
  readonly headerSize?: number
  /** Inner clearance between lane border/header and cards. Default 14. */
  readonly laneInset?: number
  /** Minimum cross-axis lane size. Default 0 for LR, 160 for TB (readable empty columns). */
  readonly minLaneSize?: number
  /** Maximum cross-axis lane size; exceeding it rejects with `kind:'space'`. */
  readonly maxLaneSize?: number
  /** Top-left corner of the first lane in world coordinates. */
  readonly origin?: Readonly<Point>
  /**
   * Keep prior dependency stages and sibling order after insertions by
   * reusing the last successful run as a `prefer` hierarchy baseline when the
   * graph view identity and all old nodes still match. Default true.
   */
  readonly stableInsertion?: boolean
  /** Constraints and budgets forwarded to `ConstrainedDagLayout`. */
  readonly dag?: Pick<
    ConstrainedDagLayoutOptions,
    'constraints' | 'maxNodes' | 'maxEdges' | 'maxConstraints' | 'maxLayers'
  >
  /** Coordinate pins are not supported; passing any rejects with an explanation. */
  readonly fixedNodeKeys?: readonly string[]
  readonly controlledNodeKeys?: readonly string[]
}

export interface LaneRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface TeamLane {
  readonly id: string
  readonly label: string
  readonly index: number
  /** Holds nodes whose category accessor returned no value. */
  readonly missing: boolean
  /** Declared in `laneOrder` (false for categories found only in the data). */
  readonly declared: boolean
  readonly rect: LaneRect
  readonly header: LaneRect
  readonly nodeKeys: readonly string[]
}

export interface TeamLaneGeometry {
  readonly direction: 'LR' | 'TB'
  readonly lanes: readonly TeamLane[]
  /** Dependency stages along the flow axis, shared by every lane. */
  readonly ranks: readonly {
    readonly layer: number
    readonly start: number
    readonly end: number
  }[]
  readonly crossLaneEdgeKeys: readonly string[]
  readonly undeclaredLaneIds: readonly string[]
  readonly missingNodeKeys: readonly string[]
  readonly emptyLaneIds: readonly string[]
  readonly stableBaselineUsed: boolean
  readonly graphVersion: number
  readonly view?: LayoutViewIdentity
  readonly bounds: GraphBounds | null
}

export class LaneLayoutError extends Error {
  readonly nodeKeys: readonly string[]
  constructor(
    readonly kind: 'space' | 'category' | 'unsupported' | 'geometry',
    message: string,
    nodeKeys: readonly string[] = [],
    readonly laneId?: string
  ) {
    super(message)
    this.name = 'LaneLayoutError'
    this.nodeKeys = Object.freeze([...nodeKeys].sort(compare))
  }
}

export interface TeamLaneLayout<N = unknown> extends GraphLayout<N> {
  /** Lane rectangles/headers of the last successful run, or null. */
  getLaneGeometry(): TeamLaneGeometry | null
  /** Rank diagnostics of the composed `ConstrainedDagLayout`. */
  getDagDiagnostics(): ConstrainedDagDiagnostics | null
  /** Forget the insertion baseline, e.g. after removing/recreating nodes. */
  resetBaseline(): void
}

interface Normalized<N> {
  readonly lane: TeamLaneLayoutOptions<N>['lane']
  readonly laneOrder: readonly string[]
  readonly laneLabel: (laneId: string) => string
  readonly missingId: string
  readonly missingLabel: string
  readonly missingAtStart: boolean
  readonly keepMissing: boolean
  readonly nodeOrder?: (node: GraphNode<N>) => number
  readonly horizontal: boolean
  readonly rankGap: number
  readonly nodeGap: number
  readonly laneGap: number
  readonly headerSize: number
  readonly inset: number
  readonly minLane: number
  readonly maxLane: number
  readonly origin: Point
  readonly stable: boolean
  readonly dag: NonNullable<TeamLaneLayoutOptions<N>['dag']>
}

const MAX_LANES = 1000

export function createTeamLaneLayout<N = unknown>(
  input: TeamLaneLayoutOptions<N>
): TeamLaneLayout<N> {
  const options = normalize(input)
  let geometry: TeamLaneGeometry | null = null
  let dagDiagnostics: ConstrainedDagDiagnostics | null = null
  let baseline: HierarchyBaseline | null = null

  return Object.freeze({
    name: 'app-team-lanes',
    capabilities: Object.freeze({
      nodeGeometry: 'required' as const,
      edgeRoutes: false,
      labelPlacements: false
    }),
    getLaneGeometry: () => geometry,
    getDagDiagnostics: () => dagDiagnostics,
    resetBaseline() {
      baseline = null
    },
    run(snapshot: LayoutInput<N>, context?: LayoutRunContext): LayoutResult {
      geometry = null
      dagDiagnostics = null
      if (
        context?.output?.edgeRoutes === 'required' ||
        context?.output?.labelPlacements === 'required'
      )
        throw new LaneLayoutError(
          'unsupported',
          'Team lanes return node positions only; route edges or place labels in a later explicit stage.'
        )
      const measured = context?.geometry
      if (!measured)
        throw new LaneLayoutError(
          'geometry',
          'Team lanes need measured node bodies. Call engine.setLayoutGeometry(engine.createLayoutGeometry(...)) first.'
        )
      const usable = options.stable ? usableBaseline(baseline, snapshot) : null
      const dag = new ConstrainedDagLayout<N>({
        ...options.dag,
        direction: options.horizontal ? 'LR' : 'TB',
        ...(usable
          ? { stability: { baseline: usable, rankPolicy: 'prefer' } }
          : {})
      })
      // Reuse validation, cycle/conflict reporting and rank assignment.
      dag.run(snapshot, { geometry: measured, signal: context?.signal })
      const ranks = dag.getDiagnostics()!
      const result = arrange(snapshot, measured.nodes, ranks, options, !!usable)
      if (context?.signal?.aborted) throw new Error('Team lane run aborted.')
      dagDiagnostics = ranks
      geometry = result.geometry
      baseline = options.stable
        ? captureHierarchyBaseline(snapshot, ranks)
        : null
      return Object.freeze({
        positions: result.positions,
        bounds: result.geometry.bounds,
        provenance: measured.provenance
      })
    }
  })
}

function usableBaseline<N>(
  prior: HierarchyBaseline | null,
  snapshot: LayoutInput<N>
): HierarchyBaseline | null {
  if (!prior) return null
  const view = snapshot.view
  if (prior.view?.id !== view?.id || prior.view?.version !== view?.version)
    return null
  const active = new Map(snapshot.nodes.map((n) => [String(n.id), n.key]))
  return prior.nodes.every(
    (entry) => active.get(String(entry.id)) === entry.key
  )
    ? prior
    : null
}

interface Card<N> {
  readonly node: GraphNode<N>
  readonly lane: string
  readonly rank: number
  readonly rankIndex: number
  readonly order: number
  readonly flowBefore: number
  readonly flowAfter: number
  readonly crossBefore: number
  readonly crossAfter: number
}

function arrange<N>(
  snapshot: LayoutInput<N>,
  bodies: readonly LayoutNodeGeometry[],
  ranks: ConstrainedDagDiagnostics,
  o: Normalized<N>,
  stableBaselineUsed: boolean
): { positions: readonly LayoutNodePosition[]; geometry: TeamLaneGeometry } {
  const bodyByKey = new Map(bodies.map((b) => [b.key, b]))
  const rankOf = new Map<string, { layer: number; index: number }>()
  for (const rank of ranks.ranks)
    rank.nodeKeys.forEach((key, index) =>
      rankOf.set(key, { layer: rank.layer, index })
    )

  const cards: Card<N>[] = []
  const missingNodeKeys: string[] = []
  const found = new Set<string>()
  for (const node of snapshot.nodes) {
    const raw = o.lane(node)
    if (raw !== null && raw !== undefined && typeof raw !== 'string')
      throw new LaneLayoutError(
        'category',
        `Lane accessor must return a string, null or undefined for ${JSON.stringify(node.id)}.`,
        [node.key]
      )
    const missing = raw === null || raw === undefined || raw === ''
    const lane = missing ? o.missingId : raw
    if (missing) missingNodeKeys.push(node.key)
    found.add(lane)
    const body = bodyByKey.get(node.key)
    if (!body)
      throw new LaneLayoutError(
        'geometry',
        `Missing measured body for ${JSON.stringify(node.id)}.`,
        [node.key]
      )
    const order = o.nodeOrder ? o.nodeOrder(node) : 0
    if (!Number.isFinite(order))
      throw new LaneLayoutError(
        'category',
        `Node order accessor must return a finite number for ${JSON.stringify(node.id)}.`,
        [node.key]
      )
    const { size: s, padding: p } = body
    const rank = rankOf.get(node.key)!
    cards.push({
      node,
      lane,
      rank: rank.layer,
      rankIndex: rank.index,
      order,
      flowBefore: o.horizontal ? s.width / 2 + p.left : s.height / 2 + p.top,
      flowAfter: o.horizontal ? s.width / 2 + p.right : s.height / 2 + p.bottom,
      crossBefore: o.horizontal ? s.height / 2 + p.top : s.width / 2 + p.left,
      crossAfter: o.horizontal ? s.height / 2 + p.bottom : s.width / 2 + p.right
    })
  }

  // Deterministic lane sequence: declared, then discovered, missing last/first.
  const declared = o.laneOrder.filter((id) => id !== o.missingId)
  const declaredSet = new Set(declared)
  const undeclared = [...found]
    .filter((id) => id !== o.missingId && !declaredSet.has(id))
    .sort(compare)
  const showMissing = found.has(o.missingId) || o.keepMissing
  const sequence = [
    ...(showMissing && o.missingAtStart ? [o.missingId] : []),
    ...declared,
    ...undeclared,
    ...(showMissing && !o.missingAtStart ? [o.missingId] : [])
  ]
  if (sequence.length > MAX_LANES)
    throw new RangeError(`Team lanes support at most ${MAX_LANES} lanes.`)

  // Shared flow columns: each stage is as deep as its deepest card anywhere,
  // so a stage reads as one column across all lanes.
  const layers = [...new Set(cards.map((c) => c.rank))].sort((a, b) => a - b)
  const depth = new Map<number, number>()
  for (const c of cards)
    depth.set(
      c.rank,
      Math.max(depth.get(c.rank) ?? 0, c.flowBefore + c.flowAfter)
    )
  const flowOrigin = o.horizontal ? o.origin.x : o.origin.y
  const crossOrigin = o.horizontal ? o.origin.y : o.origin.x
  const contentStart = flowOrigin + (o.horizontal ? 0 : o.headerSize) + o.inset
  const rankSpans: { layer: number; start: number; end: number }[] = []
  let cursor = contentStart
  layers.forEach((layer, i) => {
    if (i > 0) cursor += o.rankGap * (layer - layers[i - 1])
    rankSpans.push({ layer, start: cursor, end: cursor + depth.get(layer)! })
    cursor += depth.get(layer)!
  })
  const flowEnd = (layers.length ? cursor : contentStart) + o.inset
  const flowLength = Math.max(flowEnd - flowOrigin, o.headerSize * 4)
  const spanOf = new Map(rankSpans.map((r) => [r.layer, r]))

  // Cells: one stack per lane and stage, ordered by accessor then DAG order.
  const byLane = new Map<string, Map<number, Card<N>[]>>()
  for (const id of sequence) byLane.set(id, new Map())
  for (const c of cards) {
    const cells = byLane.get(c.lane)!
    if (!cells.has(c.rank)) cells.set(c.rank, [])
    cells.get(c.rank)!.push(c)
  }

  const positions: LayoutNodePosition[] = []
  const lanes: TeamLane[] = []
  let laneStart = crossOrigin
  for (const [index, id] of sequence.entries()) {
    const cells = byLane.get(id)!
    let needed = 0
    for (const cell of cells.values()) {
      cell.sort(
        (a, b) =>
          a.order - b.order ||
          a.rankIndex - b.rankIndex ||
          compare(a.node.key, b.node.key)
      )
      const total =
        cell.reduce((sum, c) => sum + c.crossBefore + c.crossAfter, 0) +
        Math.max(0, cell.length - 1) * o.nodeGap
      needed = Math.max(needed, total)
    }
    const headerCross = o.horizontal ? o.headerSize : 0
    const size = Math.max(o.minLane, headerCross + 2 * o.inset + needed)
    const keys = cards.filter((c) => c.lane === id).map((c) => c.node.key)
    if (size > o.maxLane)
      throw new LaneLayoutError(
        'space',
        `Lane ${JSON.stringify(id)} needs ${Math.ceil(size)} world units across but maxLaneSize is ${o.maxLane}. Raise maxLaneSize, filter the lane or split the category.`,
        keys,
        id
      )
    const contentCross = laneStart + headerCross + o.inset
    for (const [layer, cell] of cells) {
      const span = spanOf.get(layer)!
      let cross = contentCross
      for (const c of cell) {
        const flow = span.start + c.flowBefore
        const crossCenter = cross + c.crossBefore
        positions.push(
          Object.freeze({
            id: c.node.id,
            key: c.node.key,
            position: Object.freeze(
              o.horizontal
                ? { x: finite(flow), y: finite(crossCenter) }
                : { x: finite(crossCenter), y: finite(flow) }
            )
          })
        )
        cross += c.crossBefore + c.crossAfter + o.nodeGap
      }
    }
    const rect = o.horizontal
      ? { x: flowOrigin, y: laneStart, width: flowLength, height: size }
      : { x: laneStart, y: flowOrigin, width: size, height: flowLength }
    // The header is the lane's leading strip; cards start after it plus inset.
    const header = {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: o.headerSize
    }
    lanes.push(
      Object.freeze({
        id,
        label: id === o.missingId ? o.missingLabel : o.laneLabel(id),
        index,
        missing: id === o.missingId,
        declared: declaredSet.has(id),
        rect: Object.freeze(rect),
        header: Object.freeze(header),
        nodeKeys: Object.freeze(keys)
      })
    )
    laneStart += size + o.laneGap
  }

  const laneOfKey = new Map(cards.map((c) => [c.node.key, c.lane]))
  const crossLaneEdgeKeys = snapshot.edges
    .filter((e) => laneOfKey.get(e.sourceKey) !== laneOfKey.get(e.targetKey))
    .map((e) => e.key)
    .sort(compare)
  let bounds: GraphBounds | null = null
  for (const lane of lanes) bounds = union(bounds, lane.rect)

  return {
    positions: Object.freeze(positions),
    geometry: Object.freeze({
      direction: o.horizontal ? ('LR' as const) : ('TB' as const),
      lanes: Object.freeze(lanes),
      ranks: Object.freeze(rankSpans.map((r) => Object.freeze(r))),
      crossLaneEdgeKeys: Object.freeze(crossLaneEdgeKeys),
      undeclaredLaneIds: Object.freeze(undeclared),
      missingNodeKeys: Object.freeze(missingNodeKeys.sort(compare)),
      emptyLaneIds: Object.freeze(
        lanes.filter((l) => l.nodeKeys.length === 0).map((l) => l.id)
      ),
      stableBaselineUsed,
      graphVersion: snapshot.version,
      ...(snapshot.view ? { view: snapshot.view } : {}),
      bounds: bounds && Object.freeze(bounds)
    })
  }
}

export interface LaneBandStyle {
  readonly fills?: readonly string[]
  readonly missingFill?: string
  readonly headerFill?: string
  readonly border?: string
  readonly text?: string
  readonly font?: string
}

/**
 * World-space Canvas background layer that draws lane bands and headers from
 * the layout's last accepted geometry. Register it with `renderer.addLayer`.
 * It never becomes a pick target and is included in bitmap export.
 */
export function createLaneBandLayer(
  source: () => TeamLaneGeometry | null,
  style: LaneBandStyle = {}
): CanvasGraphLayer {
  const fills = style.fills ?? ['#eef2ff', '#ecfdf5', '#fff7ed', '#fdf2f8']
  return {
    id: 'team-lane-bands',
    type: 'canvas',
    order: 'background',
    coordinates: 'world',
    draw(context) {
      const geometry = source()
      if (!geometry) return
      for (const lane of geometry.lanes) {
        const { rect, header } = lane
        context.fillStyle = lane.missing
          ? (style.missingFill ?? '#f1f5f9')
          : fills[lane.index % fills.length]
        context.fillRect(rect.x, rect.y, rect.width, rect.height)
        context.fillStyle = style.headerFill ?? 'rgba(15, 23, 42, 0.08)'
        context.fillRect(header.x, header.y, header.width, header.height)
        context.strokeStyle = style.border ?? '#94a3b8'
        context.lineWidth = 1
        if (lane.missing) context.setLineDash([6, 4])
        context.strokeRect(rect.x, rect.y, rect.width, rect.height)
        context.setLineDash([])
        context.fillStyle = style.text ?? '#172033'
        context.font = style.font ?? '600 14px system-ui, sans-serif'
        context.textBaseline = 'middle'
        const suffix =
          lane.nodeKeys.length === 0 ? ' · empty' : ` · ${lane.nodeKeys.length}`
        // Truncate with an ellipsis rather than squeezing glyphs illegibly.
        const room = Math.max(0, header.width - 24)
        let text = `${lane.label}${suffix}`
        if (context.measureText(text).width > room) {
          while (text && context.measureText(`${text}…`).width > room)
            text = text.slice(0, -1)
          text = text ? `${text}…` : ''
        }
        if (text)
          context.fillText(text, header.x + 12, header.y + header.height / 2)
      }
    }
  }
}

function normalize<N>(input: TeamLaneLayoutOptions<N>): Normalized<N> {
  if (typeof input.lane !== 'function')
    throw new TypeError('Team lanes require a lane accessor.')
  if (
    (input.fixedNodeKeys?.length ?? 0) ||
    (input.controlledNodeKeys?.length ?? 0)
  )
    throw new LaneLayoutError(
      'unsupported',
      'Team lanes derive positions from category and dependency stage; coordinate pins would contradict them. Use dag.constraints.layers to fix a stage, or a free layout for hand-placed nodes.',
      [...(input.fixedNodeKeys ?? []), ...(input.controlledNodeKeys ?? [])]
    )
  const gap = (value: number | undefined, fallback: number, label: string) => {
    const v = value ?? fallback
    if (!Number.isFinite(v) || v < 0 || v > 1_000_000)
      throw new RangeError(`Team lane ${label} must be finite and nonnegative.`)
    return v
  }
  const laneOrder = input.laneOrder ?? []
  if (!Array.isArray(laneOrder) || laneOrder.length > MAX_LANES)
    throw new RangeError(`Team lane order supports at most ${MAX_LANES} lanes.`)
  const seen = new Set<string>()
  for (const id of laneOrder) {
    if (typeof id !== 'string' || id === '')
      throw new TypeError('Team lane ids must be nonempty strings.')
    if (seen.has(id))
      throw new LaneLayoutError(
        'category',
        `Lane ${JSON.stringify(id)} is declared twice.`,
        [],
        id
      )
    seen.add(id)
  }
  const maxLane = input.maxLaneSize ?? Number.POSITIVE_INFINITY
  if (!(maxLane > 0))
    throw new RangeError('Team lane maxLaneSize must be positive.')
  const origin = input.origin ?? { x: 0, y: 0 }
  if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y))
    throw new RangeError('Team lane origin must be finite.')
  const direction = input.direction ?? 'LR'
  if (direction !== 'LR' && direction !== 'TB')
    throw new TypeError('Team lane direction must be LR or TB.')
  return {
    lane: input.lane,
    laneOrder: Object.freeze([...laneOrder]),
    laneLabel: input.laneLabel ?? ((id) => id),
    missingId: input.missingLane?.id ?? 'unassigned',
    missingLabel: input.missingLane?.label ?? 'No owner',
    missingAtStart: input.missingLane?.position === 'start',
    keepMissing: input.missingLane?.keepWhenEmpty ?? false,
    nodeOrder: input.nodeOrder,
    horizontal: direction === 'LR',
    rankGap: gap(input.rankGap, 56, 'rankGap'),
    nodeGap: gap(input.nodeGap, 16, 'nodeGap'),
    laneGap: gap(input.laneGap, 12, 'laneGap'),
    headerSize: gap(input.headerSize, 34, 'headerSize'),
    inset: gap(input.laneInset, 14, 'laneInset'),
    // Top-to-bottom lanes are columns: keep an empty one wide enough for
    // its header text instead of collapsing it to a sliver.
    minLane: gap(
      input.minLaneSize,
      direction === 'TB' ? 160 : 0,
      'minLaneSize'
    ),
    maxLane,
    origin: { x: origin.x, y: origin.y },
    stable: input.stableInsertion ?? true,
    dag: input.dag ?? {}
  }
}

function union(previous: GraphBounds | null, rect: LaneRect): GraphBounds {
  const minX = previous ? Math.min(previous.minX, rect.x) : rect.x
  const minY = previous ? Math.min(previous.minY, rect.y) : rect.y
  const maxX = previous
    ? Math.max(previous.maxX, rect.x + rect.width)
    : rect.x + rect.width
  const maxY = previous
    ? Math.max(previous.maxY, rect.y + rect.height)
    : rect.y + rect.height
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: finite(maxX - minX),
    height: finite(maxY - minY)
  }
}
function compare(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1
}
function finite(value: number): number {
  if (!Number.isFinite(value))
    throw new RangeError('Team lane coordinates must remain finite.')
  return value
}
