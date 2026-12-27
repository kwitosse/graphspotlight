import type {
  CanvasImageAsset,
  CanvasNodeVisual,
  RenderNode,
  RenderSnapshot
} from '@graphspotlight/renderer'
import { NODE_SHAPE_OUTLINES } from '@graphspotlight/renderer/internal'
import type {
  MinimapNode,
  MinimapNodeShape,
  ResolvedMinimapModel
} from './model.js'

export interface MinimapPalette {
  readonly panelBackground?: string
  readonly panelText?: string
  readonly panelBorder?: string
  readonly buttonBackground?: string
  readonly buttonText?: string
  readonly buttonBorder?: string
  readonly background?: string
  readonly nodeFill?: string
  readonly edgeStroke?: string
  readonly viewportFill?: string
  readonly viewportStroke?: string
}

export interface MinimapNodeStyle {
  readonly fill?: string
  readonly shape?: MinimapNodeShape
}

/** A Canvas visual's node-local bounds and drawing methods. */
export type MinimapNodeVisual<N = unknown, E = unknown> = Pick<
  CanvasNodeVisual<N, E>,
  'bounds' | 'draw'
>

export interface MinimapAppearance<N = unknown, E = unknown> {
  /** Canvas colors take literal CSS color values. */
  readonly palette?: MinimapPalette
  /** Defaults to dots. A custom visual or node style resolver uses graph mode. */
  readonly nodeMode?: 'dots' | 'graph'
  /** CSS pixels per axis for graph-mode fallback bodies. Default 3. */
  readonly minNodeSize?: number
  /** Resolve graph-mode overrides from the current rendered node. */
  readonly nodeStyle?: (node: RenderNode<N>) => MinimapNodeStyle | null
  /** Resolve a custom visual for sufficiently large nodes, or null for a graph body. */
  readonly nodeVisual?: (node: RenderNode<N>) => MinimapNodeVisual<N, E> | null
  /** Minimum CSS pixels on the shorter measured side for custom visuals. Default 12. */
  readonly minCustomNodeSize?: number
  /** App-owned assets to observe for redraws while the minimap is mounted. */
  readonly imageAssets?: readonly CanvasImageAsset[]
}

export function captureAppearance<N, E>(
  appearance: MinimapAppearance<N, E>
): MinimapAppearance<N, E> {
  for (const value of [appearance.minNodeSize, appearance.minCustomNodeSize]) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0))
      throw new RangeError('Minimap node sizes must be finite and nonnegative.')
  }
  return {
    ...appearance,
    palette: { ...appearance.palette },
    imageAssets: [...new Set(appearance.imageAssets)]
  }
}

export function useGraphNodes<N, E>(
  appearance: MinimapAppearance<N, E>
): boolean {
  return (
    appearance.nodeMode === 'graph' ||
    appearance.nodeStyle !== undefined ||
    appearance.nodeVisual !== undefined
  )
}

export function paintMinimapContent<N, E>(
  context: CanvasRenderingContext2D,
  model: ResolvedMinimapModel,
  snapshot: RenderSnapshot<N, E>,
  appearance: MinimapAppearance<N, E>,
  detailed: boolean,
  invalidate: () => void
): void {
  const palette = appearance.palette
  context.clearRect(0, 0, model.width, model.height)
  context.fillStyle = palette?.background ?? '#f8fafc'
  context.fillRect(0, 0, model.width, model.height)
  context.strokeStyle = palette?.edgeStroke ?? '#94a3b8'
  context.lineWidth = 1
  for (const edge of model.edges) {
    context.beginPath()
    context.moveTo(edge.source.x, edge.source.y)
    context.lineTo(edge.target.x, edge.target.y)
    context.stroke()
  }

  if (!detailed) {
    context.fillStyle = palette?.nodeFill ?? '#0f766e'
    for (const node of model.nodes) {
      context.beginPath()
      context.arc(node.x, node.y, 2.5, 0, Math.PI * 2)
      context.fill()
    }
    return
  }
  if (!model.transform) return
  const { center, scale } = model.transform
  const visualSnapshot = Object.freeze({
    ...snapshot,
    displayDetail: undefined,
    viewport: Object.freeze({
      ...snapshot.viewport,
      center,
      zoom: scale,
      width: model.width,
      height: model.height
    })
  })
  const minNodeSize = appearance.minNodeSize ?? 3
  const minCustomNodeSize = appearance.minCustomNodeSize ?? 12
  let index = 0
  for (const source of snapshot.nodes) {
    if (!source.style.visible) continue
    const node = model.nodes[index++]
    if (node.opacity <= 0) continue
    const override = appearance.nodeStyle?.(source)
    const shape = override?.shape ?? node.shape
    const fill = override?.fill ?? node.fill
    const shorterSide = Math.min(node.width, node.height)
    const visual =
      shorterSide > 0 && shorterSide >= minCustomNodeSize
        ? appearance.nodeVisual?.(source)
        : null
    if (visual) {
      const bounds = visual.bounds(source)
      const left = Math.max(-source.size.width / 2, bounds.minX)
      const top = Math.max(-source.size.height / 2, bounds.minY)
      const right = Math.min(source.size.width / 2, bounds.maxX)
      const bottom = Math.min(source.size.height / 2, bounds.maxY)
      if (
        [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(
          Number.isFinite
        ) &&
        left < right &&
        top < bottom
      ) {
        context.save()
        try {
          context.transform(scale, 0, 0, scale, node.x, node.y)
          context.beginPath()
          context.rect(left, top, right - left, bottom - top)
          context.clip()
          context.beginPath()
          context.globalAlpha = node.opacity
          context.fillStyle = fill
          context.strokeStyle = source.style.stroke
          if (source.style.strokeWidth > 0)
            context.lineWidth = source.style.strokeWidth / scale
          visual.draw(context, {
            node: source,
            bounds,
            snapshot: visualSnapshot,
            invalidate
          })
        } finally {
          context.restore()
          context.beginPath()
        }
        continue
      }
    }
    context.fillStyle = fill
    context.globalAlpha = node.opacity
    paintNodeBody(context, node, shape, minNodeSize)
  }
  context.globalAlpha = 1
}

function paintNodeBody(
  context: CanvasRenderingContext2D,
  node: MinimapNode,
  shape: MinimapNodeShape,
  minimum: number
): void {
  const { x, y } = node
  const w = Math.max(node.width, minimum) / 2
  const h = Math.max(node.height, minimum) / 2
  if (w === 0 || h === 0) return
  context.beginPath()
  switch (shape) {
    case 'circle':
    case 'ellipse':
      context.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
      break
    case 'diamond':
      context.moveTo(x, y - h)
      context.lineTo(x + w, y)
      context.lineTo(x, y + h)
      context.lineTo(x - w, y)
      context.closePath()
      break
    case 'triangle':
    case 'pentagon':
    case 'hexagon':
    case 'octagon':
      for (const point of NODE_SHAPE_OUTLINES[shape])
        context.lineTo(x + point.x * w, y + point.y * h)
      context.closePath()
      break
    case 'pill':
      context.roundRect(x - w, y - h, 2 * w, 2 * h, Math.min(w, h))
      break
    case 'rounded-rect':
      context.roundRect(x - w, y - h, 2 * w, 2 * h, Math.min(w, h) / 4)
      break
    default:
      context.rect(x - w, y - h, 2 * w, 2 * h)
  }
  context.fill()
}
