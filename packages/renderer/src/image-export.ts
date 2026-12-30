import type { GraphId } from '@graphspotlight/core'
import type { GraphImageExportOptions, RenderSnapshot } from './contract.js'
import { OWN_LINE_STROKE } from './styles.js'
import { screenToWorld, createViewport } from './viewport.js'
import type { ScreenBounds } from './spatial-scene.js'

export const MAX_BITMAP_EXPORT_DIMENSION = 8192
export const MAX_BITMAP_EXPORT_PIXELS = 32_000_000
/** A drawing of shapes takes no memory for its pixels. */
export const MAX_VECTOR_EXPORT_DIMENSION = 1_000_000
export interface ResolvedImageExportOptions extends GraphImageExportOptions {
  readonly scope: 'viewport' | 'graph' | 'selection'
  readonly pixelRatio: number
  readonly padding: number
  readonly layers: 'all' | 'none' | readonly string[]
  readonly assets: 'fallback' | 'error'
  readonly maxDimension: number
  readonly maxPixels: number
}
export function resolveImageExportOptions(
  options: GraphImageExportOptions,
  ratio: number,
  largestSide = MAX_BITMAP_EXPORT_DIMENSION,
  mostPixels = MAX_BITMAP_EXPORT_PIXELS
): ResolvedImageExportOptions {
  const scope = options.scope ?? 'viewport',
    pixelRatio = options.pixelRatio ?? ratio,
    padding = options.padding ?? (scope === 'viewport' ? 0 : 24),
    layers = options.layers ?? 'all',
    assets = options.assets ?? 'fallback',
    maxDimension = options.maxDimension ?? 4096,
    maxPixels = options.maxPixels ?? 16_000_000
  if (
    !['viewport', 'graph', 'selection'].includes(scope) ||
    !['fallback', 'error'].includes(assets)
  )
    throw new Error('Unknown image export scope or asset policy.')
  if (options.scale !== undefined) {
    if (scope === 'viewport')
      throw new TypeError('Export scale requires graph or selection scope.')
    if (
      options.scale !== 'fit' &&
      (!Number.isFinite(options.scale) || options.scale <= 0)
    )
      throw new RangeError("Export scale must be 'fit' or finite and positive.")
  }
  if (
    !Number.isFinite(pixelRatio) ||
    pixelRatio <= 0 ||
    pixelRatio > 8 ||
    !Number.isFinite(padding) ||
    padding < 0
  )
    throw new RangeError(
      'Export pixel ratio must be in (0,8] and padding finite/nonnegative.'
    )
  if (
    !Number.isSafeInteger(maxDimension) ||
    maxDimension < 1 ||
    maxDimension > largestSide ||
    !Number.isSafeInteger(maxPixels) ||
    maxPixels < 1 ||
    maxPixels > mostPixels
  )
    throw new RangeError('Export limits are too large for a picture.')
  if (
    layers !== 'all' &&
    layers !== 'none' &&
    (!Array.isArray(layers) ||
      layers.some((id) => typeof id !== 'string' || id.trim() === ''))
  )
    throw new Error('Export layers must be all, none or a list of IDs.')
  if (
    options.backgroundColor !== undefined &&
    (typeof options.backgroundColor !== 'string' ||
      options.backgroundColor.trim() === '')
  )
    throw new Error('Export background must be a nonempty CSS color.')
  for (const ids of [options.nodeIds, options.edgeIds])
    if (
      ids !== undefined &&
      (!Array.isArray(ids) ||
        ids.some(
          (id) =>
            (typeof id !== 'number' && typeof id !== 'string') ||
            (typeof id === 'number' && !Number.isFinite(id))
        ))
    )
      throw new Error('Export selection IDs must be finite numbers or strings.')
  return Object.freeze({
    ...options,
    scope,
    pixelRatio,
    padding,
    layers:
      typeof layers === 'string' ? layers : Object.freeze([...new Set(layers)]),
    assets,
    maxDimension,
    maxPixels
  })
}

/** The Canvas layers that this export draws, in paint order. */
export function exportedLayerIds(
  info: readonly {
    readonly id: string
    readonly type: string
    readonly enabled: boolean
    readonly mounted: boolean
  }[],
  { layers }: ResolvedImageExportOptions
): string[] {
  if (Array.isArray(layers))
    for (const id of layers)
      if (!info.some((layer) => layer.id === id && layer.enabled))
        throw new Error('Requested export layer is unavailable: ' + id)
  return info
    .filter(
      ({ id, type, enabled, mounted }) =>
        enabled &&
        mounted &&
        type === 'canvas' &&
        layers !== 'none' &&
        (layers === 'all' || layers.includes(id))
    )
    .map(({ id }) => id)
}

const isOwnLine = ({ style }: RenderSnapshot['edges'][number]) =>
  style.stroke === OWN_LINE_STROKE

/** Selection is limited to current visible records; explicit hidden IDs reject. */
export function selectImageExportSnapshot<N, E>(
  live: RenderSnapshot<N, E>,
  options: ResolvedImageExportOptions
): RenderSnapshot<N, E> {
  // Lines that the app draws are elements of the page, so an ordinary line
  // takes their place.
  const { stroke } = live.theme.edge
  const snapshot = live.edges.some(isOwnLine)
    ? {
        ...live,
        edges: live.edges.map((edge) =>
          isOwnLine(edge) ? { ...edge, style: { ...edge.style, stroke } } : edge
        )
      }
    : live
  if (options.scope !== 'selection') return snapshot
  const byNodeId = new Map(
      snapshot.nodes
        .filter((node) => node.style.visible && node.style.opacity > 0)
        .map((node) => [String(node.id), node])
    ),
    byEdgeId = new Map(
      snapshot.edges
        .filter((edge) => edge.style.visible && edge.style.opacity > 0)
        .map((edge) => [String(edge.id), edge])
    )
  const ids = (
    requested: readonly GraphId[] | undefined,
    current: readonly GraphId[],
    records: ReadonlyMap<string, unknown>
  ): Set<string> => {
    const selected = new Set((requested ?? current).map(String))
    for (const id of selected)
      if (!records.has(id)) {
        if (requested !== undefined)
          throw new Error(
            `Export selection ID ${JSON.stringify(id)} is not in the visible snapshot.`
          )
        selected.delete(id)
      }
    return selected
  }
  const nodeIds = ids(
      options.nodeIds,
      snapshot.interaction.selectedNodeIds,
      byNodeId
    ),
    edgeIds = ids(
      options.edgeIds,
      snapshot.interaction.selectedEdgeIds,
      byEdgeId
    )
  if (nodeIds.size === 0 && edgeIds.size === 0)
    throw new Error('Cannot export an empty visible selection.')
  const nodesSelected = new Set([...nodeIds].map((id) => byNodeId.get(id)!.key))
  const edges = snapshot.edges.filter(
    (edge) =>
      byEdgeId.has(String(edge.id)) &&
      (edgeIds.has(String(edge.id)) ||
        (nodesSelected.has(edge.sourceKey) &&
          nodesSelected.has(edge.targetKey)))
  )
  const nodesIncluded = new Set(nodesSelected)
  for (const edge of edges) {
    nodesIncluded.add(edge.sourceKey)
    nodesIncluded.add(edge.targetKey)
  }
  const nodes = snapshot.nodes.filter((node) => nodesIncluded.has(node.key)),
    edgeKeys = new Set(edges.map((edge) => edge.key))
  return Object.freeze({
    ...snapshot,
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    labels: Object.freeze(
      snapshot.labels.filter((label) =>
        label.ownerType === 'node'
          ? nodesIncluded.has(label.ownerKey)
          : edgeKeys.has(label.ownerKey)
      )
    )
  })
}

/** Finds the largest scale up to 1 whose measured crop fits the limits. */
export function fitImageExportScale(
  boundsAt: (scale: number) => ScreenBounds | null,
  options: ResolvedImageExportOptions
): number {
  let scale = 1
  // Labels and strokes do not shrink with the graph, so measure again.
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const bounds = boundsAt(scale)
    if (bounds === null) break
    const width =
      (Math.ceil(bounds.maxX - bounds.minX + options.padding * 2) + 1) *
      options.pixelRatio
    const height =
      (Math.ceil(bounds.maxY - bounds.minY + options.padding * 2) + 1) *
      options.pixelRatio
    const factor = Math.min(
      options.maxDimension / width,
      options.maxDimension / height,
      Math.sqrt(options.maxPixels / (width * height))
    )
    if (factor >= 1) break
    scale *= factor * 0.99
  }
  return scale
}

export function planImageExport<N, E>(
  snapshot: RenderSnapshot<N, E>,
  bounds: ScreenBounds | null,
  options: ResolvedImageExportOptions,
  limitError = "Bitmap export exceeds dimension/pixel allocation limits; reduce pixelRatio, choose a smaller scope or export the graph with scale: 'fit'."
) {
  const graph = options.scope !== 'viewport'
  const displayWidth = graph
    ? Math.max(
        1,
        Math.ceil(
          (bounds === null ? 1 : bounds.maxX - bounds.minX) +
            options.padding * 2
        )
      )
    : snapshot.viewport.width + options.padding * 2
  const displayHeight = graph
    ? Math.max(
        1,
        Math.ceil(
          (bounds === null ? 1 : bounds.maxY - bounds.minY) +
            options.padding * 2
        )
      )
    : snapshot.viewport.height + options.padding * 2
  const width = Math.max(1, Math.ceil(displayWidth * options.pixelRatio)),
    height = Math.max(1, Math.ceil(displayHeight * options.pixelRatio))
  if (
    !Number.isFinite(displayWidth) ||
    !Number.isFinite(displayHeight) ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width > options.maxDimension ||
    height > options.maxDimension ||
    width * height > options.maxPixels
  )
    throw new RangeError(limitError)
  const center =
    bounds === null
      ? snapshot.viewport.center
      : screenToWorld(snapshot.viewport, {
          x: bounds.minX / 2 + bounds.maxX / 2,
          y: bounds.minY / 2 + bounds.maxY / 2
        })
  const viewport = graph
    ? createViewport({
        ...snapshot.viewport,
        width: displayWidth,
        height: displayHeight,
        center
      })
    : snapshot.viewport
  return Object.freeze({
    snapshot: Object.freeze({
      ...snapshot,
      viewport,
      theme:
        options.backgroundColor === undefined
          ? snapshot.theme
          : Object.freeze({
              ...snapshot.theme,
              backgroundColor: options.backgroundColor
            })
    }),
    width,
    height,
    displayWidth,
    displayHeight,
    offset: graph ? 0 : options.padding
  })
}
