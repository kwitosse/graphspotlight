import { createGraphStore } from '@graphspotlight/core'
import {
  applyComponentPacking,
  CircularLayout,
  ConcentricLayout,
  ConstrainedDagLayout,
  DagConstraintError,
  DEFAULT_CIRCULAR_LAYOUT_RADIUS,
  freezeLayoutGeometrySnapshot,
  GridLayout,
  HierarchicalLayout,
  RadialLayout,
  TreeLayout,
  type LayoutCapabilities,
  type LayoutResult,
  type RadialLayoutDiagnostics,
  type StructuralLayoutOptions
} from '@graphspotlight/layouts'

const snapshot = createGraphStore({
  nodes: [
    { id: 'gateway', position: { x: -180, y: 10 }, data: 10 },
    { id: 'orders', data: 6 },
    { id: 'invoice', data: 6 },
    { id: 'archive', data: 2 },
    { id: 'audit', position: { x: -100, y: 140 }, data: 1 },
    { id: 'monitor', data: 3 }
  ],
  edges: [
    { id: 'accept', source: 'gateway', target: 'orders' },
    { id: 'bill', source: 'gateway', target: 'invoice' },
    { id: 'archive-orders', source: 'orders', target: 'archive' },
    { id: 'metrics', source: 'audit', target: 'monitor' }
  ]
}).snapshot()

const measured = freezeLayoutGeometrySnapshot({
  units: 'world',
  provenance: {
    graphVersion: snapshot.version,
    styleRevision: 1,
    metricsRevision: 1
  },
  nodes: snapshot.nodes.map(({ id, key }) => ({
    id,
    key,
    size: { width: id === 'gateway' ? 74 : 48, height: 30 },
    padding: { left: 6, right: 6, top: 4, bottom: 4 }
  })),
  labels: []
})

function capability({
  abortSignal,
  nodeGeometry,
  edgeRoutes,
  labelPlacements
}: LayoutCapabilities) {
  return { abortSignal, nodeGeometry, edgeRoutes, labelPlacements }
}

function rings(report: RadialLayoutDiagnostics | null) {
  if (!report) return null
  return {
    fixed: report.fixedNodeKeys,
    pointNodes: report.pointNodeKeys,
    unreachable: report.unreachableNodeKeys,
    components: report.components.map(
      ({ nodeKeys, rootKey, rootId, center, rings }) => ({
        nodeKeys,
        rootKey,
        rootId,
        center,
        rings: rings.map(
          ({ level, radius, unreachable, distance, metric, nodeKeys }) => ({
            level,
            radius,
            unreachable,
            distance,
            metric,
            nodeKeys
          })
        )
      })
    )
  }
}

export type LayoutSetting =
  | 'grid'
  | 'circular'
  | 'hierarchical'
  | 'tree'
  | 'radial'
  | 'concentric'
  | 'dag'

export function configureLayout(
  setting: LayoutSetting,
  expanded: boolean,
  separateComponents: boolean,
  constrainedBudget: boolean,
  conflictingRanks = false
) {
  const direction = expanded ? 'LR' : 'TB'
  const center = { x: 12, y: -8 }
  const common: StructuralLayoutOptions = {
    origin: center,
    nodeGap: expanded ? 36 : 16,
    componentGap: expanded ? 84 : 44,
    maxNodes: 20,
    maxEdges: 30,
    maxComponentChecks: 300,
    fixedNodeKeys: [],
    controlledNodeKeys: []
  }
  const angle = expanded ? Math.PI / 2 : 0
  const rotation = expanded ? 'clockwise' : 'counterclockwise'
  let result: LayoutResult
  let report: Record<string, unknown>
  try {
    switch (setting) {
      case 'grid': {
        const layout = new GridLayout({
          columns: expanded ? 3 : 2,
          cellWidth: expanded ? 160 : 100,
          cellHeight: expanded ? 125 : 75,
          center
        })
        const {
          columns,
          cellWidth,
          cellHeight,
          center: gridCenter
        } = layout.options
        report = {
          name: layout.name,
          columns,
          cellWidth,
          cellHeight,
          center: gridCenter
        }
        result = layout.run(snapshot)
        break
      }
      case 'circular': {
        const layout = new CircularLayout({
          radius: expanded ? 180 : DEFAULT_CIRCULAR_LAYOUT_RADIUS,
          center,
          startAngle: angle,
          direction: rotation,
          preserveExistingPositions: expanded
        })
        const {
          radius,
          center: circleCenter,
          startAngle,
          direction,
          preserveExistingPositions,
          circles
        } = layout.options
        report = {
          name: layout.name,
          radius,
          center: circleCenter,
          startAngle,
          direction,
          preserveExistingPositions,
          circles
        }
        result = layout.run(snapshot)
        break
      }
      case 'hierarchical': {
        const layout = new HierarchicalLayout({
          direction,
          rankSpacing: expanded ? 140 : 90,
          nodeSpacing: expanded ? 104 : 75,
          edgeSpacing: expanded ? 32 : 14,
          edgeRouting: expanded ? 'orthogonal' : 'direct',
          packComponents: !expanded,
          center
        })
        const {
          rankSpacing,
          nodeSpacing,
          edgeSpacing,
          edgeRouting,
          packComponents,
          direction: axis
        } = layout.options
        report = {
          name: layout.name,
          rankSpacing,
          nodeSpacing,
          edgeSpacing,
          edgeRouting,
          packComponents,
          axis,
          capabilities: capability(layout.capabilities)
        }
        result = layout.run(snapshot, { geometry: measured })
        break
      }
      case 'tree': {
        const layout = new TreeLayout({
          ...common,
          mode: expanded ? 'spanning' : 'strict',
          traversal: 'outgoing',
          rootIds: ['gateway', 'audit'],
          direction,
          levelGap: expanded ? 104 : 66
        })
        result = layout.run(snapshot, { geometry: measured })
        const details = layout.getDiagnostics()
        report = {
          name: layout.name,
          capabilities: capability(layout.capabilities),
          mode: details?.mode,
          traversal: details?.traversal,
          direction: details?.direction,
          pointNodes: details?.pointNodeKeys,
          fixed: details?.fixedNodeKeys,
          references: details?.referenceEdgeKeys,
          components: details?.components.map(
            ({ nodeKeys, rootKeys, levels }) => ({ nodeKeys, rootKeys, levels })
          )
        }
        break
      }
      case 'radial': {
        const layout = new RadialLayout({
          ...common,
          rootId: 'gateway',
          traversal: expanded ? 'incoming' : 'outgoing',
          ringGap: expanded ? 82 : 48,
          startAngle: angle,
          direction: rotation
        })
        result = layout.run(snapshot, { geometry: measured })
        report = {
          name: layout.name,
          capabilities: capability(layout.capabilities),
          rings: rings(layout.getDiagnostics())
        }
        break
      }
      case 'concentric': {
        const layout = new ConcentricLayout<number>({
          ...common,
          metric: (node, input) =>
            (node.data ?? 0) +
            input.edges.filter((edge) => edge.sourceKey === node.key).length,
          order: expanded ? 'ascending' : 'descending',
          ringGap: expanded ? 82 : 48,
          startAngle: angle,
          direction: rotation
        })
        result = layout.run(snapshot, { geometry: measured })
        report = {
          name: layout.name,
          capabilities: capability(layout.capabilities),
          rings: rings(layout.getDiagnostics())
        }
        break
      }
      case 'dag': {
        const layout = new ConstrainedDagLayout({
          center,
          direction,
          rankSpacing: expanded ? 120 : 90,
          nodeSpacing: expanded ? 108 : 78,
          maxNodes: 20,
          maxEdges: 30,
          maxConstraints: 20,
          maxLayers: constrainedBudget ? 2 : 8,
          fixedNodeKeys: [],
          controlledNodeKeys: [],
          constraints: {
            roots: ['gateway', 'audit'],
            sinks: ['archive', 'monitor'],
            layers: [
              { nodeId: 'gateway', layer: 0 },
              { nodeId: 'orders', layer: 1 },
              { nodeId: 'invoice', layer: 1 },
              ...(conflictingRanks ? [{ nodeId: 'orders', layer: 2 }] : [])
            ],
            order: [{ before: 'orders', after: 'invoice' }],
            edgeSpans: [{ edgeId: 'archive-orders', minLayers: 2 }]
          }
        })
        result = layout.run(snapshot, { geometry: measured })
        const details = layout.getDiagnostics()
        report = {
          name: layout.name,
          capabilities: capability(layout.capabilities),
          ranks: details?.ranks,
          roots: details?.rootKeys,
          sinks: details?.sinkKeys,
          pointNodes: details?.pointNodeKeys
        }
        break
      }
    }
    if (separateComponents) {
      const packed = applyComponentPacking(snapshot, result, measured, {
        gap: expanded ? 84 : 44,
        rowWidth: expanded ? 640 : 460,
        origin: { x: -220, y: -125 },
        fixedNodeKeys: ['gateway'],
        maxPairChecks: 80
      })
      report.packing = {
        diagnostics: packed.diagnostics,
        components: packed.components.map(
          ({ fixed, translation, nodeKeys, bounds }) => ({
            fixed,
            translation,
            nodeKeys,
            bounds
          })
        )
      }
      result = packed.result
    }
    return { result, report, edges: snapshot.edges }
  } catch (error) {
    if (error instanceof RangeError && setting === 'dag' && constrainedBudget)
      return {
        result: null,
        report: { status: 'rank-budget', message: error.message },
        edges: snapshot.edges
      }
    if (!(error instanceof DagConstraintError)) throw error
    const report = structuredClone({
      kind: error.kind,
      message: error.message,
      nodes: error.nodeKeys,
      edges: error.edgeKeys
    })
    const received = new DagConstraintError(
      report.kind,
      report.message,
      report.nodes,
      report.edges
    )
    return {
      result: null,
      report: {
        status: received.kind,
        message: received.message,
        nodeKeys: received.nodeKeys,
        edgeKeys: received.edgeKeys
      },
      edges: snapshot.edges
    }
  }
}
