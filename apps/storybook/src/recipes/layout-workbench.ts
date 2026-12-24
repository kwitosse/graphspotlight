import { createGraphStore } from '@graphspotlight/core'
import {
  DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH,
  DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH,
  DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS,
  DEFAULT_FORCE_LAYOUT_ITERATIONS,
  DEFAULT_FORCE_LAYOUT_LINK_DISTANCE,
  DEFAULT_FORCE_LAYOUT_SEED,
  DEFAULT_GRID_LAYOUT_CELL_HEIGHT,
  DEFAULT_GRID_LAYOUT_CELL_WIDTH,
  DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION,
  DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING,
  DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING,
  DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING,
  DEFAULT_LOCAL_INSERTION_LIMITS,
  DEFAULT_MEASURED_NO_OVERLAP_ITERATIONS,
  DEFAULT_MEASURED_NO_OVERLAP_PAIR_CHECKS_PER_NODE,
  DEFAULT_NO_OVERLAP_ITERATIONS,
  DEFAULT_NO_OVERLAP_MINIMUM_DISTANCE,
  DEFAULT_STABLE_INCREMENTAL_LIMITS,
  ForceAccessorError,
  ForceLayout,
  LayoutPipelineFailure,
  LocalInsertionFailure,
  LocalInsertionLayout,
  MINIMUM_MEASURED_NO_OVERLAP_PAIR_CHECKS,
  applyMeasuredNoOverlap,
  createObstacleRouter,
  diagnoseLayout,
  applyNoOverlap,
  createConcentricLayout,
  createConstrainedDagLayout,
  createForceLayout,
  createForceSimulation,
  createGridLayout,
  createHierarchicalLayout,
  createLayoutPipeline,
  createLocalInsertionLayout,
  createTreeLayout,
  freezeLayoutGeometryProvenance,
  freezeLayoutGeometrySnapshot,
  layoutsPackageInfo,
  validateSimulationFrame,
  type LayoutArtifactUpdate,
  type LayoutDiagnosticRule,
  type LayoutEdgeRoute,
  type LayoutGeometryProvenance,
  type LayoutGeometrySnapshot,
  type LayoutNodePosition,
  type LayoutResult,
  type LocalInsertionOptions,
  type LocalInsertionReport,
  type MeasuredNoOverlapDiagnostics,
  type ResolvedForceLayoutOptions,
  type SimulationFrame
} from '@graphspotlight/layouts'

const store = createGraphStore({
  nodes: [
    { id: 'gateway', position: { x: 0, y: 0 } },
    { id: 'store', position: { x: 180, y: 0 } },
    { id: 'audit' }
  ],
  edges: [
    { source: 'gateway', target: 'store' },
    { source: 'gateway', target: 'audit' }
  ]
})
const snapshot = store.snapshot()

function coordinates(result: LayoutResult) {
  const { positions, bounds, edgeRoutes, labelPlacements } = result
  return { positions, bounds, edgeRoutes, labelPlacements }
}

function forceOptions({
  iterations,
  center,
  linkDistance,
  chargeStrength,
  centerStrength,
  collisionRadius,
  seed
}: ResolvedForceLayoutOptions) {
  return {
    iterations,
    center,
    linkDistance,
    chargeStrength,
    centerStrength,
    collisionRadius,
    seed
  }
}

export function compareDefaultLayouts() {
  const force = new ForceLayout()
  const grid = createGridLayout()
  const layered = createHierarchicalLayout()
  const forceDefaults = {
    iterations: DEFAULT_FORCE_LAYOUT_ITERATIONS,
    center: force.options.center,
    linkDistance: DEFAULT_FORCE_LAYOUT_LINK_DISTANCE,
    chargeStrength: DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH,
    centerStrength: DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH,
    collisionRadius: DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS,
    seed: DEFAULT_FORCE_LAYOUT_SEED
  }
  const gridDefaults = {
    cellHeight: DEFAULT_GRID_LAYOUT_CELL_HEIGHT,
    cellWidth: DEFAULT_GRID_LAYOUT_CELL_WIDTH
  }
  const layeredDefaults = {
    direction: DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION,
    edgeSpacing: DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING,
    nodeSpacing: DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING,
    rankSpacing: DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING
  }
  const original = force.run(snapshot)
  const withSameOptions = createForceLayout(forceDefaults).run(snapshot)
  return {
    package: layoutsPackageInfo,
    force: {
      options: forceOptions(force.options),
      deterministic:
        JSON.stringify(original) === JSON.stringify(withSameOptions),
      ...coordinates(original)
    },
    grid: { options: gridDefaults, ...coordinates(grid.run(snapshot)) },
    layered: { options: layeredDefaults, ...coordinates(layered.run(snapshot)) }
  }
}

function provenance({
  graphVersion,
  view,
  styleRevision,
  metricsRevision
}: LayoutGeometryProvenance) {
  return { graphVersion, view, styleRevision, metricsRevision }
}
function measure(): LayoutGeometrySnapshot {
  const header = freezeLayoutGeometryProvenance({
    graphVersion: snapshot.version,
    styleRevision: 1,
    metricsRevision: 2
  })
  return freezeLayoutGeometrySnapshot({
    units: 'world',
    provenance: header,
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: { width: 40, height: 24 },
      padding: { top: 2, right: 4, bottom: 2, left: 4 }
    })),
    labels: []
  })
}

function diagnostics({
  status,
  iterations,
  pairChecks,
  moves,
  residualOverlaps,
  workLimitReached
}: MeasuredNoOverlapDiagnostics) {
  return {
    status,
    iterations,
    pairChecks,
    moves,
    residualOverlaps,
    workLimitReached
  }
}

export function compareOverlapRepair(limited: boolean) {
  const geometry = measure()
  const crowded = {
    positions: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      position: { x: 0, y: 0 }
    })),
    bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
  } satisfies LayoutResult
  const points = applyNoOverlap(crowded, {
    iterations: DEFAULT_NO_OVERLAP_ITERATIONS,
    minimumDistance: DEFAULT_NO_OVERLAP_MINIMUM_DISTANCE
  })
  const cap = Math.max(
    MINIMUM_MEASURED_NO_OVERLAP_PAIR_CHECKS,
    geometry.nodes.length * DEFAULT_MEASURED_NO_OVERLAP_PAIR_CHECKS_PER_NODE
  )
  const measured = applyMeasuredNoOverlap(snapshot, crowded, geometry, {
    maxIterations: DEFAULT_MEASURED_NO_OVERLAP_ITERATIONS,
    maxPairChecks: limited ? 0 : cap,
    fixedNodeKeys: ['gateway']
  })
  return {
    pointPositions: points.positions,
    measuredPositions: measured.result.positions,
    measured: diagnostics(measured.diagnostics),
    units: geometry.units,
    provenance: provenance(geometry.provenance),
    cap
  }
}

function inspectInsertion({
  status,
  reason,
  provenance,
  stage,
  newCount,
  authoritativeCount,
  releasedCount,
  releasedNodeKeys,
  movedOldKeys,
  candidates,
  repairRounds,
  pairChecks,
  affectedVerification,
  affectedOverlaps,
  stationaryPairChecks,
  stationaryOverlaps,
  blockerPairs,
  examplesTruncated,
  components
}: LocalInsertionReport) {
  return {
    status,
    reason,
    provenance,
    stage,
    newCount,
    authoritativeCount,
    releasedCount,
    releasedNodeKeys,
    movedOldKeys,
    candidates,
    repairRounds,
    pairChecks,
    affectedVerification,
    affectedOverlaps,
    stationaryPairChecks,
    stationaryOverlaps,
    blockerPairs,
    examplesTruncated,
    components: components.map(({ key, nodeCount, translation }) => ({
      key,
      nodeCount,
      translation
    }))
  }
}

export async function insertAudit(limited: boolean) {
  const geometry = measure()
  const options: LocalInsertionOptions = {
    addedNodeKeys: ['audit'],
    candidateStep: 24,
    maxLocalDisplacement: 80,
    fixedNodeKeys: ['gateway', 'store'],
    limits: {
      ...DEFAULT_LOCAL_INSERTION_LIMITS,
      nodes: limited ? 1 : DEFAULT_LOCAL_INSERTION_LIMITS.nodes
    }
  }
  let insertion: LocalInsertionLayout | undefined
  try {
    insertion = limited
      ? new LocalInsertionLayout(options)
      : createLocalInsertionLayout(options)
    const result = await insertion.run(snapshot, { geometry })
    return {
      name: insertion.name,
      requiredMeasurements: insertion.capabilities.nodeGeometry,
      ...coordinates(result),
      report: inspectInsertion(insertion.getReport())
    }
  } catch (error) {
    if (!(error instanceof LocalInsertionFailure)) throw error
    const received = new LocalInsertionFailure(structuredClone(error.report))
    return {
      report: inspectInsertion(received.report),
      reason: error.reason,
      message: received.message
    }
  } finally {
    insertion?.cancel()
    insertion?.dispose()
  }
}

function frameView({
  sequence,
  tick,
  alpha,
  settled,
  positions
}: SimulationFrame) {
  return { sequence, tick, alpha, settled, positions }
}

function artifactReport(
  update: LayoutArtifactUpdate<LayoutEdgeRoute> | undefined
) {
  if (update === undefined) return null
  return {
    mode: update.mode,
    edgeKeys:
      update.mode === 'replace' ? update.items.map(({ key }) => key) : []
  }
}
function ruleReason({ status, reason }: LayoutDiagnosticRule) {
  return { status, reason }
}

export async function validateLayoutDiagnostics(reject: boolean) {
  const force = new ForceLayout({
    accessors: {
      nodeCharge: (node, topology) =>
        reject && node.key === 'gateway' ? Number.NaN : -60 - topology.degree,
      nodeCenterStrength: (_node, { inDegree }) => (inDegree > 0 ? 0.05 : 0.2),
      nodeCollisionRadius: (_node, { undirectedDegree }) =>
        6 + undirectedDegree,
      linkDistance: (_edge, { source, target }) =>
        source.key === target.key ? 40 : 75,
      linkStrength: (_edge, { sourceTopology, targetTopology }) =>
        1 / Math.max(sourceTopology.outDegree, targetTopology.inDegree, 1),
      maxNodes: 10,
      maxEdges: 12
    }
  })
  let accessor
  try {
    accessor = {
      ...coordinates(force.run(snapshot)),
      capabilities: force.capabilities
    }
  } catch (error) {
    if (!(error instanceof ForceAccessorError)) throw error
    const report = structuredClone({
      itemKey: error.itemKey,
      accessor: error.accessor,
      cause:
        error.cause instanceof Error ? error.cause.message : String(error.cause)
    })
    const received = new ForceAccessorError(
      report.accessor,
      report.itemKey,
      report.cause
    )
    accessor = {
      itemKey: received.itemKey,
      accessor: received.accessor,
      message: received.message
    }
  }
  let pipeline
  let artifact: ReturnType<typeof artifactReport> | undefined
  let coverage: ReturnType<typeof ruleReason> | undefined
  const route = createObstacleRouter({ clearance: 4 })
  try {
    const result = await createLayoutPipeline({
      positions: { layout: createGridLayout() },
      repair: {},
      routing: route
    }).run(snapshot, reject ? undefined : { geometry: measure() })
    artifact = artifactReport(result.edgeRoutes)
    const measured = measure()
    coverage = ruleReason(
      diagnoseLayout(
        {
          positions: result.positions,
          expectedProvenance: measured.provenance,
          geometry: measured
        },
        { maxChecks: 80 }
      ).edgeBody
    )
    pipeline = result.pipeline.map(({ stage, candidateRevision }) => ({
      stage,
      candidateRevision
    }))
  } catch (error) {
    if (!(error instanceof LayoutPipelineFailure)) throw error
    const report = structuredClone({
      stage: error.stage,
      completed: error.completed,
      cause:
        error.cause instanceof Error ? error.cause.message : String(error.cause)
    })
    const received = new LayoutPipelineFailure(
      report.stage,
      report.completed,
      report.cause
    )
    pipeline = {
      stage: received.stage,
      completed: received.completed,
      reason: error.reason,
      message: received.message
    }
  } finally {
    route.dispose()
  }
  const simulation = createForceSimulation({ seed: 10 })
  const session = await simulation.createSession(snapshot, { fixedNodes: [] })
  try {
    const pins: LayoutNodePosition[] = [
      { id: 'gateway', key: 'gateway', position: { x: 0, y: 0 } }
    ]
    const frame = await session.step({
      sequence: 1,
      ticks: 2,
      pins,
      positionUpdates: [],
      alpha: 0.5
    })
    const keys = new Map(snapshot.nodes.map(({ key, id }) => [key, id]))
    let validated: string
    try {
      validateSimulationFrame(frame, keys, reject ? 2 : 1, 0, 2)
      validated = 'Valid simulation frame'
    } catch (error) {
      if (!(error instanceof Error)) throw error
      validated = error.message
    }
    return {
      accessor,
      pipeline,
      artifact,
      coverage,
      simulation: frameView(frame),
      validated,
      stableBudget: DEFAULT_STABLE_INCREMENTAL_LIMITS
    }
  } finally {
    session.dispose()
  }
}

// All matrix variants use the existing workbench service fixture and measured
// bodies. The directed rank runs interpret each stored source → target as a
// dependency without changing the input used by the rest of the workbench.
const directedSnapshot = {
  ...snapshot,
  edges: snapshot.edges.map((edge) => ({ ...edge, directed: true }))
}
const serviceTypes = new Map([
  ['gateway', { type: 'Entry', layer: 0, group: 'Delivery', ring: 0 }],
  ['store', { type: 'Storage', layer: 1, group: 'Delivery', ring: 0 }],
  ['audit', { type: 'Audit', layer: 2, group: 'Oversight', ring: 1 }]
])

export const placementMatrix = [
  {
    task: 'Rank by service type',
    choices: [
      { id: 'inferred', label: 'Infer ranks from dependencies' },
      { id: 'type-ranks', label: 'Use role-specific ranks' }
    ],
    limitation:
      'The app supplies type ranks. Contradictory dependency ranks reject.'
  },
  {
    task: 'Choose a root and direction',
    choices: [
      { id: 'gateway-down', label: 'Gateway, top to bottom' },
      { id: 'gateway-right', label: 'Gateway, left to right' },
      { id: 'store-right', label: 'Store, left to right' }
    ],
    limitation:
      'The tree traverses undirected links. A navigation root is separate from dependency direction or a critical path.'
  },
  {
    task: 'Arrange subtrees or groups',
    choices: [
      { id: 'interval', label: 'Pack whole subtree intervals' },
      { id: 'compact', label: 'Pack sibling contours' },
      { id: 'group-rings', label: 'Group by concentric rings' }
    ],
    limitation:
      'Contour packing can save room on deeper trees. Rings share a metric, so they do not represent nested group interiors.'
  }
] as const

export type PlacementChoice =
  (typeof placementMatrix)[number]['choices'][number]['id']

export const defaultPlacement: PlacementChoice = 'type-ranks'

function sourceOrderedPositions({ positions }: LayoutResult) {
  const byKey = new Map(positions.map((entry) => [entry.key, entry]))
  return snapshot.nodes.map(({ key }) => byKey.get(key)!)
}

function runPlacement(choice: PlacementChoice) {
  const geometry = measure()
  if (choice === 'inferred' || choice === 'type-ranks') {
    const layers =
      choice === 'type-ranks'
        ? snapshot.nodes.map(({ id, key }) => ({
            nodeId: id,
            layer: serviceTypes.get(key)!.layer
          }))
        : []
    const layout = createConstrainedDagLayout({
      direction: 'TB',
      constraints: { layers }
    })
    const result = layout.run(directedSnapshot, { geometry })
    return {
      layout: layout.name,
      options: {
        direction: 'TB',
        edgeDirection: 'Stored source to target',
        layers
      },
      positions: sourceOrderedPositions(result),
      groups: layout.getDiagnostics()!.ranks.map(({ layer, nodeKeys }) => ({
        label: 'Rank ' + layer,
        nodeKeys
      }))
    }
  }
  if (choice === 'group-rings') {
    const layout = createConcentricLayout({
      metric: ({ key }) => serviceTypes.get(key)!.ring,
      order: 'ascending'
    })
    const result = layout.run(snapshot, { geometry })
    return {
      layout: layout.name,
      options: { metric: 'Service group', order: 'ascending' },
      positions: sourceOrderedPositions(result),
      groups: layout.getDiagnostics()!.components.flatMap(({ rings }) =>
        rings.map(({ level, nodeKeys }) => ({
          label: 'Ring ' + level,
          nodeKeys
        }))
      )
    }
  }
  const root = choice === 'store-right' ? 'store' : 'gateway'
  const direction =
    choice === 'store-right' || choice === 'gateway-right' ? 'LR' : 'TB'
  const subtreePacking = choice === 'compact' ? 'compact' : 'interval'
  const options = {
    mode: 'strict',
    traversal: 'undirected',
    rootIds: [root],
    direction,
    subtreePacking
  } as const
  const layout = createTreeLayout(options)
  const result = layout.run(snapshot, { geometry })
  return {
    layout: layout.name,
    options,
    positions: sourceOrderedPositions(result),
    groups: layout.getDiagnostics()!.components.flatMap(({ levels }) =>
      levels.map(({ depth, nodeKeys }) => ({
        label: 'Depth ' + depth,
        nodeKeys
      }))
    )
  }
}

export function comparePlacementVariants(choice: PlacementChoice) {
  const row = placementMatrix.find(({ choices }) =>
    choices.some(({ id }) => id === choice)
  )
  if (!row) throw new RangeError('Unknown placement variant.')
  const baseline = runPlacement(row.choices[0].id)
  const selected = runPlacement(choice)
  return {
    choice,
    fixture: {
      nodes: snapshot.nodes.map(({ key, position }) => ({
        id: key,
        type: serviceTypes.get(key)!.type,
        group: serviceTypes.get(key)!.group,
        position
      })),
      edges: snapshot.edges.map(({ id, source, target, directed }) => ({
        id,
        source,
        target,
        directed
      })),
      geometry: measure().nodes.map(({ id, size, padding }) => ({
        id,
        size,
        padding
      }))
    },
    baseline,
    selected,
    samePositions:
      selected.positions.length === baseline.positions.length &&
      selected.positions.every(({ key, position }, index) => {
        const other = baseline.positions[index]
        return (
          key === other?.key &&
          position.x === other.position.x &&
          position.y === other.position.y
        )
      })
  }
}
