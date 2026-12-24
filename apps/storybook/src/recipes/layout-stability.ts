import { createGraphEngine } from '@graphspotlight/engine'
import {
  captureHierarchyBaseline,
  ConstrainedDagLayout,
  IncrementalLayout,
  ObstacleRouter,
  StableHierarchyLayout,
  StableIncrementalFailure,
  StableIncrementalLayout,
  type ConstrainedDagLayoutOptions,
  type HierarchyStabilityOptions,
  type LayoutRevision,
  type StableIncrementalReport
} from '@graphspotlight/layouts'

function readStable(report: StableIncrementalReport) {
  const {
    status,
    reason,
    baselineScope,
    movableCount,
    positionedMovableCount,
    newlyPositionedCount,
    iterationBudget,
    iterationsCompleted,
    budgetEnded,
    verificationChecks,
    regionGeometry,
    displacement,
    conflictKeys
  } = report
  return {
    status,
    reason,
    baselineScope,
    movableCount,
    positionedMovableCount,
    newlyPositionedCount,
    iterationBudget,
    iterationsCompleted,
    budgetEnded,
    verificationChecks,
    regionGeometry,
    displacement: displacement && {
      max: displacement.max,
      median: displacement.median,
      observedMax: displacement.observedMax,
      observedMedian: displacement.observedMedian,
      checked: displacement.checked,
      examplesTruncated: displacement.examplesTruncated
    },
    conflictKeys
  }
}

export async function inspectLayoutStability(
  mode: 'bounded' | 'compare' | 'ranks' | 'routes',
  limited: boolean,
  document: Document
) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: 0, y: 30 } },
        { id: 'worker', label: 'Worker', position: { x: 55, y: 250 } },
        { id: 'storage', label: 'Storage', position: { x: 360, y: 80 } },
        { id: 'rack', label: 'Rack', position: { x: 180, y: 55 } }
      ],
      edges: [
        { id: 'upload', source: 'gateway', target: 'storage' },
        { id: 'replicate', source: 'worker', target: 'storage' }
      ]
    },
    viewId: 'equipment-layout',
    viewFilters: [
      { kind: 'node-filter', id: 'all-equipment', predicate: () => true }
    ],
    theme: { node: { radius: 18 } }
  })
  const before = engine.viewSnapshot()
  const context = document.createElement('canvas').getContext('2d')
  if (!context) throw new Error('The layout needs Canvas text measurements.')
  const styleRevision: LayoutRevision = 'equipment-v1'
  const geometry = engine.createLayoutGeometry({
    padding: { top: 4, right: 6, bottom: 4, left: 6 },
    styleRevision,
    metricsRevision: 'labels-v1',
    measureLabels(label) {
      context.font = label.style.fontSize + 'px ' + label.style.fontFamily
      return {
        width: context.measureText(label.text).width,
        height: label.style.fontSize
      }
    }
  })
  try {
    if (mode === 'ranks') {
      const first = new ConstrainedDagLayout({ rankSpacing: 75 })
      first.run(before, { geometry })
      const diagnostics = first.getDiagnostics()
      if (!diagnostics)
        throw new Error('The initial hierarchy did not publish ranks.')
      const baseline = captureHierarchyBaseline(before, diagnostics)
      const stability: HierarchyStabilityOptions = {
        baseline,
        rankPolicy: limited ? 'prefer' : 'exact'
      }
      const options: ConstrainedDagLayoutOptions = {
        rankSpacing: limited ? 115 : 160,
        direction: limited ? 'LR' : 'TB',
        stability
      }
      const layout = new StableHierarchyLayout({
        ...stability,
        rankSpacing: options.rankSpacing,
        direction: options.direction
      })
      const result = layout.run(before, { geometry })
      const constrained = new ConstrainedDagLayout(options)
      const beforeCleanup = constrained.run(before, { geometry })
      return {
        name: layout.name,
        geometry: layout.capabilities.nodeGeometry,
        baseline: {
          retainedLayers: baseline.nodes,
          view: baseline.view && {
            id: baseline.view.id,
            version: baseline.view.version
          }
        },
        next: layout.getDiagnostics()?.ranks,
        constrainedRanks: constrained.getDiagnostics()?.ranks,
        constrainedPositions: beforeCleanup.positions.length,
        positions: result.positions
      }
    }
    if (mode === 'routes') {
      const layout = new ObstacleRouter({
        clearance: 12,
        laneSpacing: 14,
        maxGridPoints: 400,
        maxVisited: 800,
        maxSegmentChecks: limited ? 1 : 1200
      })
      const controller = new AbortController()
      try {
        const first = await layout.run(before, {
          geometry,
          signal: controller.signal,
          output: { edgeRoutes: 'if-supported' }
        })
        const diagnostics = layout.getDiagnostics()
        const again = await layout.run(before, {
          geometry,
          signal: controller.signal
        })
        const {
          clearance,
          laneSpacing,
          maxGridPoints,
          maxVisited,
          maxSegmentChecks
        } = layout.options
        return {
          name: layout.name,
          routesSupported: layout.capabilities.edgeRoutes,
          options: {
            clearance,
            laneSpacing,
            maxGridPoints,
            maxVisited,
            maxSegmentChecks
          },
          first: {
            visited: diagnostics?.visited,
            checks: diagnostics?.segmentChecks,
            decisions: diagnostics?.edges.map(({ id, key, status }) => ({
              id,
              key,
              status
            })),
            routes: first.edgeRoutes
          },
          repeated: layout
            .getDiagnostics()
            ?.edges.map(({ id, status }) => ({ id, status })),
          routesAfterRepeat: again.edgeRoutes
        }
      } finally {
        controller.abort()
        layout.dispose()
      }
    }
    const movable = ['gateway', 'worker', 'storage']
    const fixed = ['gateway']
    const controlled = ['worker']
    const options = {
      movableNodeKeys: movable,
      fixedNodeKeys: fixed,
      controlledNodeKeys: controlled,
      iterations: 12,
      linkDistance: 130,
      collisionRadius: 14,
      stabilityStrength: 0.18,
      origin: { x: 0, y: 0 },
      regions: [
        {
          nodeKeys: ['storage'],
          bounds: {
            minX: 300,
            minY: -60,
            maxX: 425,
            maxY: 140,
            width: 125,
            height: 200
          }
        }
      ]
    }
    const retained = new StableIncrementalLayout({
      ...options,
      allowedAxes: 'y',
      maxDisplacement: 30,
      baseline: {
        positions: before.nodes.flatMap(({ id, key, position }) =>
          position ? [{ id, key, position }] : []
        ),
        view: before.view
      },
      limits: { nodes: 12, edges: 12, movableNodes: limited ? 0 : 1 }
    })
    try {
      const run = await retained.run(before, { geometry })
      const moved = run.positions[0]
      const previous = before.nodes.find(({ id }) => id === moved?.id)?.position
      const report = {
        name: retained.name,
        abortable: retained.capabilities.abortSignal,
        unchangedX: moved?.position.x === previous?.x,
        movedBy:
          moved &&
          previous &&
          Math.hypot(
            moved.position.x - previous.x,
            moved.position.y - previous.y
          ),
        positions: run.positions,
        diagnostics: readStable(retained.getReport())
      }
      if (mode !== 'compare') return report
      const ordinary = new IncrementalLayout({
        movableNodeKeys: movable,
        fixedNodeKeys: fixed,
        controlledNodeKeys: controlled,
        iterations: 12,
        linkDistance: 130,
        collisionRadius: 14,
        stabilityStrength: 0.18,
        origin: { x: 0, y: 0 },
        regions: options.regions
      })
      try {
        const result = await ordinary.run(before, { geometry })
        return {
          report,
          ordinary: {
            name: ordinary.name,
            abortable: ordinary.capabilities.abortSignal,
            positions: result.positions
          }
        }
      } finally {
        ordinary.cancel()
        ordinary.dispose()
      }
    } catch (error) {
      if (!(error instanceof StableIncrementalFailure) || !limited) throw error
      const received = new StableIncrementalFailure(
        structuredClone(error.report)
      )
      return {
        name: retained.name,
        diagnostics: readStable(received.report),
        reason: error.reason,
        message: received.message
      }
    } finally {
      retained.dispose()
    }
  } finally {
    engine.destroy()
  }
}
