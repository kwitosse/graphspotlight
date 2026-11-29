import {
  createNeighborLoader,
  type GraphId,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createLayoutUpdateController,
  type GraphEngine,
  type LayoutUpdateState
} from '@graphspotlight/engine'
import { IncrementalLayout } from '@graphspotlight/layouts'
import {
  estimateLabelTextMetrics,
  layoutLabelText,
  type LabelBoundsMeasurer
} from '@graphspotlight/renderer'

/**
 * LAY-15 service-map sequence (yFiles partial-layout comparison, 2026-11-23).
 *
 * Versioned acceptance, fixed before measurement (profile `service-map@1`):
 * - hard pins and the camera have an exact-zero drift allowance in every mode;
 * - the newly loaded service card is part of the success result (present,
 *   finite, visible) and is never silently dropped;
 * - after the card grows, the blocked nonincident route `gateway-db` changes and
 *   avoids the card, while the unaffected route `queue-worker` and the gateway
 *   label center are reported as reused;
 * - any work limit is part of the result (`residual`), never a silent success.
 *
 * The module is shared by the Vitest sequence and the Chromium fixture page,
 * so both run the same fixture with the same start positions.
 */
export type ServiceMapMode = 'full' | 'local' | 'new-only'
export const SERVICE_MAP_MODES: readonly ServiceMapMode[] = [
  'full',
  'local',
  'new-only'
]
export const SERVICE_MAP_PROFILE = 'service-map@1'
export const SERVICE_MAP_PINS = ['gateway', 'db', 'queue', 'worker'] as const
export const BLOCKED_ROUTE = 'gateway-db'
export const REUSED_ROUTE = 'queue-worker'
export const GATEWAY_LABEL = 'node:gateway:label'

/** Two components: the service load merges them through `gateway`. */
export function serviceMapGraph(): RawGraph {
  return {
    nodes: [
      { id: 'gateway', label: 'Gateway', position: { x: 0, y: 0 } },
      { id: 'db', position: { x: 420, y: 0 } },
      { id: 'queue', position: { x: 0, y: 320 } },
      { id: 'worker', position: { x: 420, y: 320 } },
      { id: 'ops', position: { x: -260, y: 170 } }
    ],
    edges: [
      { id: BLOCKED_ROUTE, source: 'gateway', target: 'db' },
      { id: REUSED_ROUTE, source: 'queue', target: 'worker' },
      { id: 'ops-queue', source: 'ops', target: 'queue' }
    ]
  }
}

/** The service response; the offered position is the shared start position. */
export function serviceResponse(): RawGraph {
  return {
    nodes: [{ id: 'service', position: { x: 210, y: 130 } }],
    edges: [
      { id: 'ops-service', source: 'ops', target: 'service' },
      { id: 'service-gateway', source: 'service', target: 'gateway' }
    ]
  }
}

export function countComponents(graph: {
  readonly nodes: readonly { readonly id: GraphId }[]
  readonly edges: readonly {
    readonly source: GraphId
    readonly target: GraphId
  }[]
}): number {
  const parent = new Map(graph.nodes.map((n) => [String(n.id), String(n.id)]))
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root)!
    parent.set(id, root)
    return root
  }
  for (const edge of graph.edges)
    parent.set(find(String(edge.source)), find(String(edge.target)))
  return new Set([...parent.keys()].map(find)).size
}

export interface RouteEvidence {
  readonly key: string
  readonly status: string | null
  readonly points: readonly Point[]
}
export interface StepEvidence {
  readonly step: string
  readonly sourceVersion: number
  readonly visibleNodeIds: readonly string[]
  readonly pins: Readonly<Record<string, Point>>
  readonly service: Point | null
  readonly camera: { readonly center: Point; readonly zoom: number }
  readonly routes: readonly RouteEvidence[]
  readonly reusedLabelIds: readonly string[]
  readonly labelCenter: Point | null
  readonly fallbackEdgeKeys: readonly string[]
  readonly fallbackLabelIds: readonly string[]
  readonly timings: { readonly placementMs: number; readonly repairMs: number }
}
export interface ServiceMapEvidence {
  readonly profile: typeof SERVICE_MAP_PROFILE
  readonly mode: ServiceMapMode
  readonly componentsBefore: number
  readonly componentsAfter: number
  readonly placement: {
    readonly status: string
    readonly reason: string | null
    readonly movedNodeIds: readonly string[]
  }
  readonly cardSize: { readonly width: number; readonly height: number }
  readonly steps: readonly StepEvidence[]
}

export interface ServiceMapOptions {
  readonly mode: ServiceMapMode
  /** Bounded repair budget; a tiny value proves the residual path. */
  readonly maxSegmentChecks?: number
  /**
   * Reference-zoom label boxes. Defaults to the renderer's own text layout with
   * estimated metrics; the browser page passes real Canvas metrics.
   */
  readonly measureLabels?: LabelBoundsMeasurer
  readonly now?: () => number
  /** Lets the browser page drain timers and paint between steps. */
  readonly settle?: () => Promise<void>
  /** Called after each step with the repaired engine. */
  readonly onStep?: (step: StepEvidence) => void | Promise<void>
}

interface Placement {
  readonly status: string
  readonly reason: string | null
  readonly movedNodeIds: readonly string[]
}

/** The renderer's text layout over estimated metrics (Node has no Canvas). */
export const estimatedLabelBounds: LabelBoundsMeasurer = (label) => {
  const layout = layoutLabelText(label.text, label.style, (text) =>
    estimateLabelTextMetrics(text, label)
  )
  return { width: layout.width, height: layout.height }
}
/** Route endpoints sit at x = 0 and x = 420; keep their bodies outside the card. */
const ENDPOINT_CLEARANCE = 45

/** Runs load → grow → group close/open → filter on/off with repair after each step. */
export async function runServiceMapSequence(
  engine: GraphEngine,
  options: ServiceMapOptions
): Promise<ServiceMapEvidence> {
  const now = options.now ?? (() => performance.now())
  const settle = options.settle ?? (() => Promise.resolve())
  const { mode } = options
  const measureLabels = options.measureLabels ?? estimatedLabelBounds
  const steps: StepEvidence[] = []
  const repair = engine.createLocalArtifactRepair({
    routing:
      options.maxSegmentChecks === undefined
        ? {}
        : { maxSegmentChecks: options.maxSegmentChecks },
    labels: { maxPlacementMs: 1000 }
  })
  const updates =
    mode === 'full'
      ? null
      : createLayoutUpdateController(engine, {
          mode: mode === 'local' ? 'local' : 'new-nodes',
          fixedNodeIds: [...SERVICE_MAP_PINS],
          insertion: {},
          limits: { queueMs: 0 }
        })
  let placement: Placement | null = null
  const loader = createNeighborLoader({
    store: engine.store,
    transport: () => serviceResponse(),
    ...(updates
      ? {
          place: async (context) => {
            const state: LayoutUpdateState = await updates.request({
              addedNodeIds: context.addedNodeIds,
              anchorNodeId: context.nodeId,
              isCurrent: context.isCurrent
            }).finished
            placement = {
              status: state.status,
              reason: state.reason,
              movedNodeIds: state.movedNodeIds.map(String)
            }
          }
        }
      : {})
  })
  const record = async (step: string, placementMs = 0) => {
    const started = now()
    engine.setLayoutGeometry(engine.createLayoutGeometry({ measureLabels }))
    await engine.startLayout(repair, {
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    }).finished
    const repairMs = now() - started
    await settle()
    const artifacts = engine.getLayoutArtifacts()
    const diagnostics = repair.getDiagnostics()
    const statuses = new Map(
      (diagnostics?.routing?.edges ?? []).map((edge) => [edge.key, edge.status])
    )
    const view = engine.viewSnapshot()
    const position = (id: string) => engine.store.getNode(id)?.position ?? null
    const viewport = engine.getViewport()
    const evidence: StepEvidence = {
      step,
      sourceVersion: engine.snapshot().version,
      visibleNodeIds: view.nodes.map((node) => String(node.id)),
      pins: Object.fromEntries(
        SERVICE_MAP_PINS.map((id) => [id, { ...position(id)! }])
      ),
      service: position('service') && { ...position('service')! },
      camera: { center: { ...viewport.center }, zoom: viewport.zoom },
      routes: (artifacts.edgeRoutes ?? []).map((route) => ({
        key: route.key,
        status: statuses.get(route.key) ?? null,
        points: route.points.map((point) => ({ ...point }))
      })),
      reusedLabelIds: [...(diagnostics?.reusedLabelIds ?? [])],
      labelCenter:
        artifacts.labelPlacements?.find((item) => item.id === GATEWAY_LABEL)
          ?.center ?? null,
      fallbackEdgeKeys: [...(diagnostics?.fallbackEdgeKeys ?? [])],
      fallbackLabelIds: [...(diagnostics?.fallbackLabelIds ?? [])],
      timings: { placementMs, repairMs }
    }
    steps.push(evidence)
    await options.onStep?.(evidence)
    return evidence
  }
  try {
    const componentsBefore = countComponents(engine.snapshot())
    await record('initial')

    const loadStarted = now()
    const loaded = await loader.load('ops')
    if (loaded.status !== 'success')
      throw new Error(`Service load failed: ${loaded.status}`)
    if (mode === 'full') {
      const before = new Map(
        engine.snapshot().nodes.map((node) => [node.key, node.position])
      )
      const keys = [...before.keys()]
      const pinned = new Set<string>(SERVICE_MAP_PINS)
      const layout = new IncrementalLayout({
        fixedNodeKeys: keys.filter((key) => pinned.has(key)),
        movableNodeKeys: keys.filter((key) => !pinned.has(key))
      })
      try {
        await engine.startLayout(layout).finished
      } finally {
        layout.dispose()
      }
      const moved = engine
        .snapshot()
        .nodes.filter(
          (node) =>
            JSON.stringify(node.position) !==
            JSON.stringify(before.get(node.key))
        )
        .map((node) => String(node.id))
      placement = {
        status: moved.length ? 'applied' : 'no-op',
        reason: null,
        movedNodeIds: moved
      }
    }
    const placed = placement as Placement | null
    await record('service-loaded', now() - loadStarted)
    const componentsAfter = countComponents(engine.snapshot())

    // The card grows around its accepted center until it spans the route
    // corridor without covering either endpoint body. It stays authoritative:
    // only artifacts may react.
    const center = engine.store.getNode('service')!.position!
    const room = Math.min(center.x, 420 - center.x) - ENDPOINT_CLEARANCE
    if (room < 20)
      throw new Error('Service card was placed outside the route corridor.')
    const cardSize = {
      width: Math.min(150, Math.floor(2 * room)),
      height: Math.ceil(2 * Math.abs(center.y) + 80)
    }
    engine.updateNodeMeasurements([{ id: 'service', ...cardSize }])
    await record('card-grown')

    engine.setViewGroups({
      groups: [{ id: 'backend', nodeIds: ['queue', 'worker'] }],
      collapsedGroupIds: ['backend']
    })
    await record('group-closed')
    engine.setViewGroups({
      groups: [{ id: 'backend', nodeIds: ['queue', 'worker'] }],
      collapsedGroupIds: []
    })
    await record('group-opened')

    engine.setViewFilters([
      {
        id: 'hide-service',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'service'
      }
    ])
    await record('service-filtered')
    engine.setViewFilters([])
    await record('filter-cleared')

    return {
      profile: SERVICE_MAP_PROFILE,
      mode,
      componentsBefore,
      componentsAfter,
      placement: {
        status: placed?.status ?? 'missing',
        reason: placed?.reason ?? null,
        movedNodeIds: placed?.movedNodeIds ?? []
      },
      cardSize,
      steps
    }
  } finally {
    loader.dispose()
    updates?.dispose()
  }
}

/** True when an orthogonal or straight polyline crosses the open rectangle. */
export function routeHitsBox(
  points: readonly Point[],
  center: Point,
  size: { readonly width: number; readonly height: number }
): boolean {
  const minX = center.x - size.width / 2,
    maxX = center.x + size.width / 2,
    minY = center.y - size.height / 2,
    maxY = center.y + size.height / 2
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    for (let t = 0; t <= 1; t += 1 / 64) {
      const x = a.x + (b.x - a.x) * t,
        y = a.y + (b.y - a.y) * t
      if (x > minX && x < maxX && y > minY && y < maxY) return true
    }
  }
  return false
}
