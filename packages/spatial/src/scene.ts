import type {
  GraphAttributes,
  GraphId,
  GraphNode,
  GraphSnapshot,
  InternalGraphId
} from '@graphspotlight/core'
import { isFiniteVec3, type Vec3 } from './vector.js'

/**
 * Human-readable meaning of one world axis, shown in legends and status.
 *
 * @experimental
 */
export interface SpatialAxis {
  readonly label: string
  readonly unit?: string
}

/** @experimental */
export interface SpatialAxes {
  readonly x: SpatialAxis
  readonly y: SpatialAxis
  readonly z: SpatialAxis
}

/**
 * Domain coordinates supplied by the application, for example a device
 * position in metres. The accessor reads source data; the scene never writes
 * these values back.
 *
 * @experimental
 */
export interface XyzSpatialBinding<NodeData = unknown> {
  readonly kind: 'xyz'
  /** Return `{ x, y, z }`, or `null`/`undefined` when the node has no position. */
  readonly coordinates: (node: GraphNode<NodeData>) => unknown
  /** Required so that depth is never an unlabeled number. */
  readonly units: string
  readonly axes?: Partial<SpatialAxes>
  /** Where the coordinate values come from, e.g. "Floor plan survey 2026-10". */
  readonly origin?: string
}

/** @experimental */
export interface SpatialLayerDefinition {
  readonly id: string
  readonly label: string
}

/**
 * Named, ordered layers stacked along Z. X/Y come from the node's existing 2D
 * graph position (layout output or source position), Z from the layer order.
 *
 * @experimental
 */
export interface LayerSpatialBinding<NodeData = unknown> {
  readonly kind: 'layers'
  /** Bottom to top. Ids must be unique. */
  readonly layers: readonly SpatialLayerDefinition[]
  readonly layerOf: (node: GraphNode<NodeData>) => string | null | undefined
  /** World distance between layers. Defaults to 40% of the larger 2D extent. */
  readonly spacing?: number
  readonly axes?: Partial<SpatialAxes>
  readonly origin?: string
}

/** @experimental */
export type SpatialBinding<NodeData = unknown> =
  XyzSpatialBinding<NodeData> | LayerSpatialBinding<NodeData>

/** @experimental */
export type SpatialCoordinateProvenance =
  /** Read unchanged from the binding's coordinate accessor. */
  | 'source-coordinates'
  /** Copied from the node's 2D graph position (Y flipped so that top-down matches 2D). */
  | 'graph-position'
  /** Derived from the node's named layer index and the layer spacing. */
  | 'layer-index'

/** @experimental */
export interface SpatialSceneNode {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly label: string
  readonly position: Vec3
  readonly layerId?: string
  readonly provenance: {
    readonly xy: SpatialCoordinateProvenance
    readonly z: SpatialCoordinateProvenance
  }
  readonly attributes: Readonly<GraphAttributes>
}

/** @experimental */
export interface SpatialSceneEdge {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly source: GraphId
  readonly target: GraphId
  readonly sourceKey: InternalGraphId
  readonly targetKey: InternalGraphId
  readonly directed: boolean
  readonly label?: string
}

/** @experimental */
export type SpatialExclusionReason =
  | 'missing-coordinates'
  | 'invalid-coordinates'
  | 'missing-layer'
  | 'unknown-layer'
  | 'missing-graph-position'

/** @experimental */
export interface SpatialExclusion {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly label: string
  readonly reason: SpatialExclusionReason
}

/** @experimental */
export interface SpatialSceneLayer extends SpatialLayerDefinition {
  readonly index: number
  readonly z: number
  readonly nodeCount: number
}

/** @experimental */
export interface SpatialBounds {
  readonly min: Vec3
  readonly max: Vec3
  readonly center: Vec3
  /** Half of the bounding-box diagonal; at least 1 so a fit is always defined. */
  readonly radius: number
}

/**
 * Immutable spatial snapshot derived from one graph snapshot version. It is
 * a presentation of the canonical store, not a second store.
 *
 * @experimental
 */
export interface SpatialScene {
  readonly kind: SpatialBinding['kind']
  readonly sourceVersion: number
  readonly axes: SpatialAxes
  readonly units: string
  readonly origin?: string
  readonly nodes: readonly SpatialSceneNode[]
  readonly edges: readonly SpatialSceneEdge[]
  readonly excludedNodes: readonly SpatialExclusion[]
  /** Edges hidden because at least one endpoint has no spatial position. */
  readonly excludedEdgeCount: number
  readonly layers: readonly SpatialSceneLayer[]
  readonly bounds: SpatialBounds | null
  readonly nodeByKey: ReadonlyMap<InternalGraphId, SpatialSceneNode>
}

const defaultXyzAxes = (units: string): SpatialAxes => ({
  x: { label: 'X', unit: units },
  y: { label: 'Y', unit: units },
  z: { label: 'Z', unit: units }
})

const defaultLayerAxes: SpatialAxes = {
  x: { label: 'Graph X' },
  y: { label: 'Graph Y' },
  z: { label: 'Layer' }
}

function mergeAxes(
  base: SpatialAxes,
  override?: Partial<SpatialAxes>
): SpatialAxes {
  return Object.freeze({
    x: Object.freeze({ ...base.x, ...override?.x }),
    y: Object.freeze({ ...base.y, ...override?.y }),
    z: Object.freeze({ ...base.z, ...override?.z })
  })
}

function nodeLabel(node: GraphNode<unknown>): string {
  return node.label ?? String(node.id)
}

/**
 * Validates a binding up front so that configuration errors are reported
 * once, not as per-node exclusions.
 *
 * @experimental
 */
export function validateSpatialBinding(binding: SpatialBinding<never>): void {
  if (binding.kind === 'xyz') {
    if (typeof binding.coordinates !== 'function')
      throw new TypeError(
        'An xyz spatial binding needs a coordinates accessor.'
      )
    if (typeof binding.units !== 'string' || binding.units.trim() === '')
      throw new TypeError(
        'An xyz spatial binding needs non-empty units so depth is never unlabeled.'
      )
    return
  }
  if (binding.kind === 'layers') {
    if (!Array.isArray(binding.layers) || binding.layers.length === 0)
      throw new TypeError('A layer spatial binding needs at least one layer.')
    const ids = new Set<string>()
    for (const layer of binding.layers) {
      if (typeof layer.id !== 'string' || layer.id === '')
        throw new TypeError('Spatial layer ids must be non-empty strings.')
      if (typeof layer.label !== 'string' || layer.label.trim() === '')
        throw new TypeError(`Spatial layer "${layer.id}" needs a label.`)
      if (ids.has(layer.id))
        throw new TypeError(`Spatial layer id "${layer.id}" is not unique.`)
      ids.add(layer.id)
    }
    if (typeof binding.layerOf !== 'function')
      throw new TypeError('A layer spatial binding needs a layerOf accessor.')
    if (
      binding.spacing !== undefined &&
      (!Number.isFinite(binding.spacing) || binding.spacing <= 0)
    )
      throw new TypeError(
        'Spatial layer spacing must be a positive finite number.'
      )
    return
  }
  throw new TypeError(
    `Unknown spatial binding kind "${String((binding as { kind?: unknown }).kind)}".`
  )
}

/**
 * Reads `{ x, y, z }` from three node attributes. Returns `null` when all
 * three are absent; partially present or non-numeric values are reported as
 * `invalid-coordinates` by {@link createSpatialScene}.
 *
 * @experimental
 */
export function attributeCoordinates(
  xKey: string,
  yKey: string,
  zKey: string
): (node: GraphNode<unknown>) => unknown {
  return (node) => {
    const x = node.attributes[xKey],
      y = node.attributes[yKey],
      z = node.attributes[zKey]
    if ([x, y, z].every((value) => value === undefined || value === null))
      return null
    return { x, y, z }
  }
}

function computeBounds(
  nodes: readonly SpatialSceneNode[]
): SpatialBounds | null {
  if (nodes.length === 0) return null
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity
  for (const { position: p } of nodes) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    minZ = Math.min(minZ, p.z)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
    maxZ = Math.max(maxZ, p.z)
  }
  const min = Object.freeze({ x: minX, y: minY, z: minZ })
  const max = Object.freeze({ x: maxX, y: maxY, z: maxZ })
  return Object.freeze({
    min,
    max,
    center: Object.freeze({
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      z: (minZ + maxZ) / 2
    }),
    radius: Math.max(1, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2)
  })
}

/**
 * Derives a spatial scene from a graph snapshot. Pure: the snapshot and the
 * nodes' 2D positions are never modified. Nodes that cannot be placed are
 * listed in `excludedNodes` with a reason instead of being guessed.
 *
 * @experimental
 */
export function createSpatialScene<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  binding: SpatialBinding<NodeData>
): SpatialScene {
  validateSpatialBinding(binding as SpatialBinding<never>)
  const placed: SpatialSceneNode[] = []
  const excluded: SpatialExclusion[] = []
  const exclude = (node: GraphNode<NodeData>, reason: SpatialExclusionReason) =>
    excluded.push(
      Object.freeze({
        id: node.id,
        key: node.key,
        label: nodeLabel(node),
        reason
      })
    )
  let layers: SpatialSceneLayer[] = []
  let axes: SpatialAxes
  let units: string

  if (binding.kind === 'xyz') {
    units = binding.units
    axes = mergeAxes(defaultXyzAxes(units), binding.axes)
    for (const node of snapshot.nodes) {
      const value = binding.coordinates(node)
      if (value === null || value === undefined) {
        exclude(node, 'missing-coordinates')
        continue
      }
      if (!isFiniteVec3(value)) {
        exclude(node, 'invalid-coordinates')
        continue
      }
      placed.push(
        Object.freeze({
          id: node.id,
          key: node.key,
          label: nodeLabel(node),
          position: Object.freeze({ x: value.x, y: value.y, z: value.z }),
          provenance: Object.freeze({
            xy: 'source-coordinates' as const,
            z: 'source-coordinates' as const
          }),
          attributes: node.attributes
        })
      )
    }
  } else {
    units = 'layer'
    axes = mergeAxes(defaultLayerAxes, binding.axes)
    const positioned = snapshot.nodes.filter((node) => node.position !== null)
    let spacing = binding.spacing
    if (spacing === undefined) {
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity
      for (const node of positioned) {
        minX = Math.min(minX, node.position!.x)
        maxX = Math.max(maxX, node.position!.x)
        minY = Math.min(minY, node.position!.y)
        maxY = Math.max(maxY, node.position!.y)
      }
      const extent = positioned.length ? Math.max(maxX - minX, maxY - minY) : 0
      spacing = Math.max(1, extent * 0.4)
    }
    const indexById = new Map(
      binding.layers.map((layer, index) => [layer.id, index])
    )
    const counts = new Array<number>(binding.layers.length).fill(0)
    for (const node of snapshot.nodes) {
      const layerId = binding.layerOf(node)
      if (layerId === null || layerId === undefined || layerId === '') {
        exclude(node, 'missing-layer')
        continue
      }
      const index = indexById.get(layerId)
      if (index === undefined) {
        exclude(node, 'unknown-layer')
        continue
      }
      const position = node.position
      if (
        position === null ||
        !Number.isFinite(position.x) ||
        !Number.isFinite(position.y)
      ) {
        exclude(node, 'missing-graph-position')
        continue
      }
      counts[index]! += 1
      placed.push(
        Object.freeze({
          id: node.id,
          key: node.key,
          label: nodeLabel(node),
          // 2D graph Y grows downwards; spatial Y grows "north", so a top-down
          // camera shows the same arrangement as the 2D view.
          position: Object.freeze({
            x: position.x,
            y: position.y === 0 ? 0 : -position.y,
            z: index * spacing
          }),
          layerId,
          provenance: Object.freeze({
            xy: 'graph-position' as const,
            z: 'layer-index' as const
          }),
          attributes: node.attributes
        })
      )
    }
    const resolvedSpacing = spacing
    layers = binding.layers.map((layer, index) =>
      Object.freeze({
        id: layer.id,
        label: layer.label,
        index,
        z: index * resolvedSpacing,
        nodeCount: counts[index]!
      })
    )
  }

  const nodeByKey = new Map(placed.map((node) => [node.key, node]))
  const edges: SpatialSceneEdge[] = []
  let excludedEdgeCount = 0
  for (const edge of snapshot.edges) {
    if (!nodeByKey.has(edge.sourceKey) || !nodeByKey.has(edge.targetKey)) {
      excludedEdgeCount += 1
      continue
    }
    edges.push(
      Object.freeze({
        id: edge.id,
        key: edge.key,
        source: edge.source,
        target: edge.target,
        sourceKey: edge.sourceKey,
        targetKey: edge.targetKey,
        directed: edge.directed,
        ...(edge.label === undefined ? {} : { label: edge.label })
      })
    )
  }

  return Object.freeze({
    kind: binding.kind,
    sourceVersion: snapshot.version,
    axes,
    units,
    ...(binding.origin === undefined ? {} : { origin: binding.origin }),
    nodes: Object.freeze(placed),
    edges: Object.freeze(edges),
    excludedNodes: Object.freeze(excluded),
    excludedEdgeCount,
    layers: Object.freeze(layers),
    bounds: computeBounds(placed),
    nodeByKey
  })
}
