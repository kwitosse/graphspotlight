import { getSourceNodeSize } from '@graphspotlight/core'
import type { GraphSnapshot, InternalGraphId } from '@graphspotlight/core'
import type {
  LayoutGeometryProvenance,
  LayoutGeometrySnapshot,
  LayoutPadding,
  LayoutRevision,
  LayoutViewIdentity
} from '@graphspotlight/layouts'
import { freezeLayoutGeometrySnapshot } from '@graphspotlight/layouts/runtime'
import type {
  LabelBoundsMeasurer,
  NodeStyleInput,
  ResolvedTheme
} from '@graphspotlight/renderer'
import { resolveNodeStyle } from '@graphspotlight/renderer/internal'

const ZERO_PADDING: LayoutPadding = Object.freeze({
  top: 0,
  right: 0,
  bottom: 0,
  left: 0
})

export interface CreateLayoutGeometryOptions {
  /** Reference-zoom-1 label box measurements, including backing. */
  readonly measureLabels?: LabelBoundsMeasurer

  readonly styleRevision?: LayoutRevision
  readonly metricsRevision?: LayoutRevision
  /** Caller-owned clearance outside the resolved fill body. */
  readonly padding?: number | LayoutPadding
}

/** Create stable fill-body measurements from the engine theme and node attributes. */
export function createBaseLayoutGeometry<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  theme: ResolvedTheme,
  options: CreateLayoutGeometryOptions = {},
  view?: LayoutViewIdentity,
  getBaseStyle?: (key: InternalGraphId) => NodeStyleInput | undefined,
  getMeasurement?: (
    key: InternalGraphId
  ) => { readonly width: number; readonly height: number } | undefined
): LayoutGeometrySnapshot {
  const padding = normalizePadding(options.padding)
  return freezeLayoutGeometrySnapshot({
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      ...(view === undefined ? {} : { view }),
      styleRevision: options.styleRevision ?? 0,
      metricsRevision: options.metricsRevision ?? 0
    },
    nodes: snapshot.nodes.map((node) => {
      // Interaction state is deliberately absent: hover/focus/selection/drag
      // emphasis is transient and cannot change stable layout measurement.
      const style = resolveNodeStyle({
        id: node.id,
        theme,
        baseStyle: getBaseStyle?.(node.key),
        attributes: node.attributes
      })
      const diameter = Math.max(0, style.radius) * 2
      const measurement =
        getSourceNodeSize(node.attributes) ?? getMeasurement?.(node.key)
      return {
        id: node.id,
        key: node.key,
        size: measurement
          ? { width: measurement.width, height: measurement.height }
          : { width: diameter, height: diameter },
        padding
      }
    }),
    // Canvas text measurement and font readiness belong to GAP-L03.
    labels: []
  })
}

export function validateGeometryForSnapshot<NodeData, EdgeData>(
  geometry: LayoutGeometrySnapshot,
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  view?: LayoutViewIdentity,
  additionalLabels: readonly {
    readonly id: string
    readonly ownerType: 'node' | 'edge'
    readonly ownerId: import('@graphspotlight/core').GraphId
  }[] = []
): LayoutGeometrySnapshot {
  const frozen = freezeLayoutGeometrySnapshot(geometry)
  if (frozen.provenance.graphVersion !== snapshot.version) {
    throw new Error(
      `Layout geometry graph version ${frozen.provenance.graphVersion} does not match current graph version ${snapshot.version}.`
    )
  }
  if (!layoutViewIdentityEquals(frozen.provenance.view, view)) {
    throw new Error(
      'Layout geometry view provenance does not match the current graph view.'
    )
  }

  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  for (const geometryNode of frozen.nodes) {
    const node = nodes.get(geometryNode.key)
    if (node === undefined || node.id !== geometryNode.id) {
      throw new Error(
        `Layout geometry references unknown node ${JSON.stringify(geometryNode.id)}.`
      )
    }
  }

  const nodeLabels = new Map(
    snapshot.nodes
      .filter((node) => node.label !== undefined)
      .map((node) => [`node:${node.key}:label`, node])
  )
  const edgeLabels = new Map(
    snapshot.edges
      .filter((edge) => edge.label !== undefined)
      .map((edge) => [`edge:${edge.key}:label`, edge])
  )
  const nodesById = new Map(snapshot.nodes.map((node) => [node.id, node]))
  const edgesById = new Map(snapshot.edges.map((edge) => [edge.id, edge]))
  for (const label of additionalLabels) {
    if (label.ownerType === 'node') {
      const owner = nodesById.get(label.ownerId)
      if (owner) nodeLabels.set(label.id, owner)
    } else {
      const owner = edgesById.get(label.ownerId)
      if (owner) edgeLabels.set(label.id, owner)
    }
  }
  for (const label of frozen.labels) {
    const owner =
      label.ownerType === 'node'
        ? nodeLabels.get(label.id)
        : edgeLabels.get(label.id)
    if (
      owner === undefined ||
      owner.id !== label.ownerId ||
      owner.key !== label.ownerKey
    ) {
      throw new Error(
        `Layout geometry references unknown or mismatched label ${JSON.stringify(label.id)}.`
      )
    }
  }
  return frozen
}

export function rebaseLayoutGeometry(
  geometry: LayoutGeometrySnapshot,
  graphVersion: number
): LayoutGeometrySnapshot {
  return freezeLayoutGeometrySnapshot({
    ...geometry,
    provenance: { ...geometry.provenance, graphVersion }
  })
}

export function layoutProvenanceEquals(
  left: LayoutGeometryProvenance,
  right: LayoutGeometryProvenance
): boolean {
  return (
    left.graphVersion === right.graphVersion &&
    left.styleRevision === right.styleRevision &&
    left.metricsRevision === right.metricsRevision &&
    left.view?.id === right.view?.id &&
    left.view?.version === right.view?.version
  )
}

function layoutViewIdentityEquals(
  left: LayoutViewIdentity | undefined,
  right: LayoutViewIdentity | undefined
): boolean {
  return (
    left === right ||
    (left !== undefined &&
      right !== undefined &&
      left.id === right.id &&
      left.version === right.version)
  )
}

export function hasCompleteNodeGeometry<NodeData, EdgeData>(
  geometry: LayoutGeometrySnapshot,
  snapshot: GraphSnapshot<NodeData, EdgeData>
): boolean {
  if (geometry.nodes.length !== snapshot.nodes.length) return false
  const keys = new Set<InternalGraphId>(geometry.nodes.map((node) => node.key))
  return snapshot.nodes.every((node) => keys.has(node.key))
}

export function normalizePadding(
  padding: number | LayoutPadding | undefined
): LayoutPadding {
  if (padding === undefined) return ZERO_PADDING
  const resolved =
    typeof padding === 'number'
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : padding
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    if (!Number.isFinite(resolved[side]) || resolved[side] < 0) {
      throw new RangeError(
        `Layout geometry ${side} padding must be a finite non-negative number.`
      )
    }
  }
  return Object.freeze({ ...resolved })
}
