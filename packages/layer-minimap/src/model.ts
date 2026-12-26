import type { GraphBounds, GraphId, Point } from '@graphspotlight/core'
import type {
  BuiltInNodeShape,
  RenderNode,
  RenderSnapshot,
  ViewportState
} from '@graphspotlight/renderer'
import { paintedNodeShape } from '@graphspotlight/renderer/internal'

function minimapShape(node: RenderNode): MinimapNodeShape {
  const shape = paintedNodeShape(node) ?? 'circle'
  return node.boundary && shape === 'square' ? node.boundary : shape
}

export interface MinimapModelOptions {
  readonly width?: number
  readonly height?: number
  readonly padding?: number
  readonly bounds?: GraphBounds
}
export interface MinimapRectangle {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}
/** Measured rectangular bodies and the standard Canvas node shapes. */
export type MinimapNodeShape = BuiltInNodeShape | 'rectangle'

export interface MinimapNode {
  readonly id: GraphId
  readonly key: string
  readonly x: number
  readonly y: number
  /** Measured size at the overview scale, before any minimum display size. */
  readonly width: number
  readonly height: number
  readonly shape: MinimapNodeShape
  readonly fill: string
  readonly opacity: number
}

export interface MinimapModel {
  readonly width: number
  readonly height: number
  readonly empty: boolean
  readonly worldBounds: GraphBounds | null
  readonly transform: {
    readonly center: Readonly<Point>
    readonly scale: number
  } | null
  readonly nodes: readonly (Pick<MinimapNode, 'id' | 'key' | 'x' | 'y'> &
    Partial<MinimapNode>)[]
  readonly edges: readonly {
    readonly id: GraphId
    readonly key: string
    readonly source: Readonly<Point>
    readonly target: Readonly<Point>
  }[]
  readonly viewportRect: MinimapRectangle | null
  readonly viewportIndicator: MinimapRectangle | null
  readonly viewportOutside: boolean
}

/** A model produced by createMinimapModel, including resolved node appearance. */
export interface ResolvedMinimapModel extends MinimapModel {
  readonly nodes: readonly MinimapNode[]
}

type MinimapContent = Omit<
  ResolvedMinimapModel,
  'viewportRect' | 'viewportIndicator' | 'viewportOutside'
>

export function createMinimapModel<N, E>(
  snapshot: RenderSnapshot<N, E>,
  options: MinimapModelOptions = {}
): ResolvedMinimapModel {
  return positionMinimapViewport(
    createMinimapContent(snapshot, options),
    snapshot.viewport
  )
}

export function createMinimapContent<N, E>(
  snapshot: Pick<RenderSnapshot<N, E>, 'nodes' | 'edges'>,
  options: MinimapModelOptions
): MinimapContent {
  const width = options.width ?? 200,
    height = options.height ?? 140,
    padding = options.padding ?? 12
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(padding) ||
    padding < 0 ||
    padding * 2 >= Math.min(width, height)
  )
    throw new Error(
      'Minimap dimensions must be finite, positive and larger than twice the padding.'
    )
  const nodes = snapshot.nodes.filter((node) => node.style.visible)
  if (nodes.length === 0)
    return Object.freeze({
      width,
      height,
      empty: true,
      worldBounds: null,
      transform: null,
      nodes: Object.freeze([]),
      edges: Object.freeze([])
    })
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const node of nodes) {
    finitePoint(node.position)
    if (
      !Number.isFinite(node.size.width) ||
      !Number.isFinite(node.size.height) ||
      node.size.width < 0 ||
      node.size.height < 0
    )
      throw new Error('Minimap node sizes must be finite and nonnegative.')
    minX = Math.min(minX, node.position.x - node.size.width / 2)
    maxX = Math.max(maxX, node.position.x + node.size.width / 2)
    minY = Math.min(minY, node.position.y - node.size.height / 2)
    maxY = Math.max(maxY, node.position.y + node.size.height / 2)
  }
  const worldBounds = Object.freeze(
    options.bounds === undefined
      ? { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
      : { ...options.bounds }
  )
  if (
    Object.values(worldBounds).some((value) => !Number.isFinite(value)) ||
    worldBounds.minX > worldBounds.maxX ||
    worldBounds.minY > worldBounds.maxY ||
    worldBounds.width !== worldBounds.maxX - worldBounds.minX ||
    worldBounds.height !== worldBounds.maxY - worldBounds.minY
  )
    throw new Error('Minimap bounds must be finite and consistent.')
  const center = Object.freeze({
    x: worldBounds.minX / 2 + worldBounds.maxX / 2,
    y: worldBounds.minY / 2 + worldBounds.maxY / 2
  })
  const scale = Math.min(
    (width - padding * 2) / Math.max(1, worldBounds.width),
    (height - padding * 2) / Math.max(1, worldBounds.height)
  )
  if (!Number.isFinite(scale) || scale <= 0)
    throw new Error('Minimap scale is not representable.')
  const mappedNodes = Object.freeze(
    nodes.map((node): MinimapNode => {
      const x = width / 2 + (node.position.x - center.x) * scale
      const y = height / 2 + (node.position.y - center.y) * scale
      const nodeWidth = node.size.width * scale
      const nodeHeight = node.size.height * scale
      if (!Number.isFinite(x) || !Number.isFinite(y))
        throw new Error('Minimap coordinates must be finite.')
      if (!Number.isFinite(nodeWidth) || !Number.isFinite(nodeHeight))
        throw new Error('Minimap node size is not representable.')
      return Object.freeze({
        id: node.id,
        key: node.key,
        x,
        y,
        width: nodeWidth,
        height: nodeHeight,
        shape: minimapShape(node),
        fill: node.style.fill,
        opacity: node.style.opacity
      })
    })
  )
  const byKey = new Map(mappedNodes.map((node) => [node.key, node]))
  const edges: MinimapModel['edges'][number][] = []
  for (const edge of snapshot.edges) {
    if (!edge.style.visible) continue
    const source = byKey.get(edge.sourceKey)
    const target = byKey.get(edge.targetKey)
    if (!source || !target) continue
    edges.push(
      Object.freeze({
        id: edge.id,
        key: edge.key,
        source: Object.freeze({ x: source.x, y: source.y }),
        target: Object.freeze({ x: target.x, y: target.y })
      })
    )
  }
  return Object.freeze({
    width,
    height,
    empty: false,
    worldBounds,
    transform: Object.freeze({ center, scale }),
    nodes: mappedNodes,
    edges: Object.freeze(edges)
  })
}

export function positionMinimapViewport(
  content: MinimapContent,
  viewport: ViewportState
): ResolvedMinimapModel {
  const { width, height, transform } = content
  if (!transform)
    return Object.freeze({
      ...content,
      viewportRect: null,
      viewportIndicator: null,
      viewportOutside: false
    })
  const { scale, center } = transform
  finitePoint(viewport.center)
  if (
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom <= 0 ||
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  )
    throw new Error(
      'Minimap viewport must have finite positive dimensions and zoom.'
    )
  const mappedCenter = {
    x: width / 2 + (viewport.center.x - center.x) * scale,
    y: height / 2 + (viewport.center.y - center.y) * scale
  }
  finitePoint(mappedCenter)
  const viewWidth = (viewport.width / viewport.zoom) * scale,
    viewHeight = (viewport.height / viewport.zoom) * scale
  const viewportRect = Object.freeze({
    x: mappedCenter.x - viewWidth / 2,
    y: mappedCenter.y - viewHeight / 2,
    width: viewWidth,
    height: viewHeight
  })
  if (Object.values(viewportRect).some((value) => !Number.isFinite(value)))
    throw new Error('Minimap viewport rectangle is not representable.')
  const left = Math.max(0, viewportRect.x),
    right = Math.min(width, viewportRect.x + viewWidth),
    top = Math.max(0, viewportRect.y),
    bottom = Math.min(height, viewportRect.y + viewHeight)
  const viewportOutside =
    right < 0 || left > width || bottom < 0 || top > height
  const indicatorWidth = viewportOutside
    ? Math.min(4, width)
    : Math.max(0, right - left)
  const indicatorHeight = viewportOutside
    ? Math.min(4, height)
    : Math.max(0, bottom - top)
  const viewportIndicator = Object.freeze({
    x: viewportOutside
      ? Math.max(0, Math.min(width - indicatorWidth, mappedCenter.x))
      : left,
    y: viewportOutside
      ? Math.max(0, Math.min(height - indicatorHeight, mappedCenter.y))
      : top,
    width: indicatorWidth,
    height: indicatorHeight
  })
  return Object.freeze({
    ...content,
    viewportRect,
    viewportIndicator,
    viewportOutside
  })
}

export function minimapToWorld(
  model: MinimapModel,
  point: Readonly<Point>
): Readonly<Point> | null {
  finitePoint(point)
  if (model.transform === null) return null
  const result = Object.freeze({
    x:
      model.transform.center.x +
      (point.x - model.width / 2) / model.transform.scale,
    y:
      model.transform.center.y +
      (point.y - model.height / 2) / model.transform.scale
  })
  finitePoint(result)
  return result
}
export function worldToMinimap(
  model: MinimapModel,
  point: Readonly<Point>
): Readonly<Point> | null {
  finitePoint(point)
  if (model.transform === null) return null
  const result = Object.freeze({
    x:
      model.width / 2 +
      (point.x - model.transform.center.x) * model.transform.scale,
    y:
      model.height / 2 +
      (point.y - model.transform.center.y) * model.transform.scale
  })
  finitePoint(result)
  return result
}
function finitePoint(point: Readonly<Point>): void {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
    throw new Error('Minimap coordinates must be finite.')
}
