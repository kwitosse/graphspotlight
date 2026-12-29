import type { Point } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  createObstacleRouter,
  type GraphLayout,
  type LayoutEdgeRoute,
  type LayoutInput,
  type LayoutNodeGeometry,
  type ObstaclePortSides
} from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  resolveEdgeGeometries,
  worldToScreen,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'

export type TrunkMode = 'individual' | 'shared' | 'blocked'
const clearance = 8
const trunkStart = { x: -90, y: -80 }
const trunkEnd = { x: 104, y: -80 }
export const selectedTrunkStroke = '#be185d'

export const fixtureEdges = [
  { id: 'payload', source: 'dispatch', target: 'archive', stroke: '#075985' },
  { id: 'copy', source: 'relay', target: 'audit', stroke: '#0f766e' },
  { id: 'retry', source: 'dispatch', target: 'archive', stroke: '#9a3412' },
  { id: 'receipt', source: 'archive', target: 'dispatch', stroke: '#6b21a8' }
] as const

type EdgeId = (typeof fixtureEdges)[number]['id']
const portSides: Readonly<Record<EdgeId, ObstaclePortSides>> = {
  payload: { source: 'right', target: 'left' },
  copy: { source: 'right', target: 'left' },
  retry: { source: 'bottom', target: 'bottom' },
  receipt: { source: 'bottom', target: 'bottom' }
}

const nodes = [
  { id: 'dispatch', x: -196, y: -32, width: 64, height: 44 },
  { id: 'relay', x: -196, y: 76, width: 64, height: 44 },
  { id: 'archive', x: 198, y: -30, width: 64, height: 56 },
  { id: 'audit', x: 198, y: 90, width: 64, height: 48 },
  { id: 'wall', x: 0, y: 0, width: 92, height: 70 },
  { id: 'gate', x: 0, y: -136, width: 52, height: 34 }
] as const

export function createTrunkEngine(
  blocked: boolean,
  renderer?: CanvasGraphRenderer
) {
  return createGraphEngine<unknown, unknown>({
    ...(renderer ? { renderer } : {}),
    graph: {
      nodes: nodes.map(({ id, x, y, width, height }) => ({
        id,
        label: id,
        position: { x, y: id === 'gate' && blocked ? trunkStart.y : y },
        attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height } }
      })),
      edges: fixtureEdges.map(({ id, source, target }) => ({
        id,
        source,
        target,
        directed: true
      }))
    },
    theme: {
      backgroundColor: '#f8fafc',
      node: { shape: 'square', fill: '#d9e8f2', stroke: '#405b78' },
      edge: { strokeWidth: 3, arrow: { end: true, size: 8 } },
      label: { fill: '#193047' }
    },
    styleRules: {
      nodes: [
        {
          id: 'obstacles',
          when: (node) => node.id === 'wall' || node.id === 'gate',
          appearance: { node: { fill: '#f0e2cc', stroke: '#865c33' } }
        }
      ],
      edges: fixtureEdges.map(({ id, stroke }) => ({
        id,
        when: (edge) => edge.id === id,
        appearance: { edge: { stroke } }
      }))
    },
    interactionStyles: {
      selection: { edge: { stroke: selectedTrunkStroke, strokeWidth: 5 } }
    }
  })
}

function segments(points: readonly Point[]) {
  return points.slice(1).map((end, index) => ({ start: points[index], end }))
}

function interior(value: number, first: number, second: number) {
  return value > Math.min(first, second) && value < Math.max(first, second)
}

function crossings(routes: readonly LayoutEdgeRoute[]) {
  // Strict perpendicular crossings between distinct routes; endpoints and shared spans are excluded.
  const paths = routes.map(({ points }) => segments(points))
  let count = 0
  for (const [index, path] of paths.entries())
    for (const other of paths.slice(index + 1))
      for (const a of path)
        for (const b of other) {
          const horizontal = a.start.y === a.end.y ? a : b
          const vertical = horizontal === a ? b : a
          if (
            horizontal.start.y === horizontal.end.y &&
            vertical.start.x === vertical.end.x &&
            interior(vertical.start.x, horizontal.start.x, horizontal.end.x) &&
            interior(horizontal.start.y, vertical.start.y, vertical.end.y)
          )
            count++
        }
  return count
}

function paddedBox(position: Point, { size, padding }: LayoutNodeGeometry) {
  return {
    left: position.x - size.width / 2 - padding.left - clearance,
    right: position.x + size.width / 2 + padding.right + clearance,
    top: position.y - size.height / 2 - padding.top - clearance,
    bottom: position.y + size.height / 2 + padding.bottom + clearance
  }
}

function segmentHitsBox(
  start: Point,
  end: Point,
  box: ReturnType<typeof paddedBox>
) {
  // All authored segments are orthogonal. Touching an expanded rectangle is rejected.
  return (
    Math.max(start.x, end.x) >= box.left &&
    Math.min(start.x, end.x) <= box.right &&
    Math.max(start.y, end.y) >= box.top &&
    Math.min(start.y, end.y) <= box.bottom
  )
}

function proposeTrunk(
  snapshot: LayoutInput,
  geometry: readonly LayoutNodeGeometry[],
  routes: readonly LayoutEdgeRoute[]
) {
  let checks = 0
  const candidates = new Map<string, LayoutEdgeRoute>()
  const occupied = geometry.map((node) => {
    const position = snapshot.nodes.find(
      ({ key }) => key === node.key
    )?.position
    if (!position) throw new Error('Expected a positioned fixture obstacle.')
    return { id: node.id, box: paddedBox(position, node) }
  })
  for (const route of routes) {
    if (route.id !== 'payload' && route.id !== 'copy') continue
    const payload = route.id === 'payload'
    const owners = fixtureEdges.find(({ id }) => id === route.id)!
    const source = route.points[0]
    const target = route.points[route.points.length - 1]
    const joinX = payload ? -118 : trunkStart.x
    const leaveX = payload ? 136 : trunkEnd.x
    const points = [
      source,
      { x: joinX, y: source.y },
      { x: joinX, y: trunkStart.y },
      ...(payload ? [trunkStart] : []),
      trunkEnd,
      ...(payload ? [{ x: leaveX, y: trunkEnd.y }] : []),
      { x: leaveX, y: target.y },
      target
    ]
    for (const { start, end } of segments(points)) {
      for (const { id, box } of occupied) {
        // These monotone fixture routes leave and enter their own side midpoints.
        if (id === owners.source || id === owners.target) continue
        checks++
        if (segmentHitsBox(start, end, box)) return { checks, blocker: id }
      }
    }
    candidates.set(route.key, { ...route, points })
  }
  return {
    checks,
    routes: routes.map((route) => candidates.get(route.key) ?? route)
  }
}

export interface TrunkReport {
  readonly outcome: 'individual' | 'shared' | 'blocked'
  readonly blocker: string | number | undefined
  readonly baselineCrossings: number
  readonly shownCrossings: number
  readonly routerSegmentChecks: number
  readonly routerVisited: number
  readonly trunkChecks: number
  readonly sharedLength: number
  readonly originalEdges: readonly string[]
}

export async function routeTrunkFixture(
  engine: ReturnType<typeof createTrunkEngine>,
  share: boolean
) {
  const router = createObstacleRouter({
    clearance,
    portSides: (id) => portSides[id as EdgeId]
  })
  let report: TrunkReport | undefined
  const layout: GraphLayout = {
    name: 'orthogonal-trunk-fixture',
    capabilities: router.capabilities,
    async run(snapshot, context) {
      const result = await router.run(snapshot, context)
      const diagnostics = router.getDiagnostics()
      const base =
        result.edgeRoutes?.mode === 'replace' ? result.edgeRoutes.items : []
      if (
        !context?.geometry ||
        !diagnostics ||
        base.length !== fixtureEdges.length
      )
        throw new Error(
          'Independent obstacle routing did not produce four safe paths.'
        )
      const proposed = share
        ? proposeTrunk(snapshot, context.geometry.nodes, base)
        : undefined
      const shown = proposed?.routes ?? base
      report = {
        outcome: proposed?.routes ? 'shared' : share ? 'blocked' : 'individual',
        blocker: proposed?.blocker,
        baselineCrossings: crossings(base),
        shownCrossings: crossings(shown),
        routerSegmentChecks: diagnostics.segmentChecks,
        routerVisited: diagnostics.visited,
        trunkChecks: proposed?.checks ?? 0,
        sharedLength: proposed?.routes ? trunkEnd.x - trunkStart.x : 0,
        originalEdges: base.map(({ id }) => String(id))
      }
      return {
        ...result,
        edgeRoutes: { mode: 'replace', items: shown }
      }
    }
  }
  try {
    await engine.startLayout(layout, {
      measureNodes: { padding: 2 },
      output: { edgeRoutes: 'required' },
      fitToView: false
    }).finished
    if (!report) throw new Error('No orthogonal fixture report was produced.')
    return report
  } finally {
    router.dispose()
  }
}

class InspectableRenderer extends CanvasGraphRenderer {
  painted: RenderSnapshot | undefined
  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    super.render(snapshot, frame)
    this.painted = snapshot
  }
}

function segmentDistance(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const square = dx * dx + dy * dy
  const t = square
    ? Math.max(
        0,
        Math.min(
          1,
          ((point.x - start.x) * dx + (point.y - start.y) * dy) / square
        )
      )
    : 0
  return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy)
}

export interface TrunkReadout {
  readonly report: TrunkReport
  readonly selected: string | null
  readonly message: string
  readonly probes: Readonly<Record<'branch' | 'trunk' | 'copy', Point>>
}

export function mountOrthogonalTrunk(
  host: HTMLElement,
  mode: TrunkMode,
  publish: (readout: TrunkReadout) => void
) {
  const renderer = new InspectableRenderer()
  const engine = createTrunkEngine(mode === 'blocked', renderer)
  let report: TrunkReport | undefined
  let message = 'Choose a branch or an original edge.'
  let selected: string | null = null
  let active = true
  function notify() {
    if (!active || !report) return
    const view = engine.getViewport()
    publish({
      report,
      message,
      selected,
      probes: {
        branch: worldToScreen(view, { x: 149, y: -30 }),
        copy: worldToScreen(view, { x: 124, y: 90 }),
        trunk: worldToScreen(view, { x: 0, y: trunkStart.y })
      }
    })
  }
  function select(id: string) {
    selected = id
    message = 'Original edge ' + id
    engine.setInteractionState({ selectedEdgeIds: [id] })
    engine.render()
    notify()
  }
  engine.mount(host)
  const detach = attachGraphInput(host, engine, renderer, {
    policy: {
      selection: false,
      hover: false,
      drag: false,
      pan: false,
      zoom: false,
      touchOwnership: 'page'
    },
    onClick(hit) {
      const painted = renderer.painted
      if (!report || !painted || hit?.type !== 'edge') return
      const paths = resolveEdgeGeometries(painted)
      const touched = painted.edges
        .filter((edge) => {
          const path = paths.get(edge.key)
          return (
            edge.key === hit.edge.key ||
            (path?.kind === 'polyline' &&
              segments(path.points).some(
                ({ start, end }) =>
                  segmentDistance(hit.screenPoint, start, end) <= 5
              ))
          )
        })
        .map(({ id }) => String(id))
      // The selected edge is painted last, so name them in their own order.
      const hits = fixtureEdges
        .map(({ id }) => id)
        .filter((id) => touched.includes(id))
      if (hits.length > 1) {
        message =
          'Overlapping paths: ' + hits.join(', ') + '. Choose an original edge.'
        notify()
      } else {
        select(String(hit.edgeId))
      }
    }
  })
  let fittedWidth = engine.getViewport().width
  const after = engine.onLifecycle('render:after', () => {
    if (!report || !active) return
    const width = engine.getViewport().width
    if (width !== fittedWidth) {
      fittedWidth = width
      engine.fitToView({ extent: 'rendered', padding: 24 })
    }
    notify()
  })
  return {
    ready: routeTrunkFixture(engine, mode !== 'individual').then((value) => {
      if (!active) return
      report = value
      engine.fitToView({ extent: 'rendered', padding: 24 })
      engine.render()
      notify()
    }),
    select,
    capture() {
      engine.render()
      return {
        png: renderer.exportImage({ scope: 'viewport', pixelRatio: 2 }),
        svg: renderer.exportSvg({
          scope: 'viewport',
          unsupportedVisuals: 'error'
        })
      }
    },
    destroy() {
      active = false
      detach()
      after()
      engine.destroy()
    }
  }
}
