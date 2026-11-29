import type {
  CanvasGraphLayer,
  GraphLayerContext,
  GraphSvgPrimitive
} from '@graphspotlight/renderer'
import type { GraphViewSnapshot } from './view.js'

/** Non-interactive group backgrounds; reads current positions on every draw. */
export function createGroupBackgroundLayer<N, E>(options: {
  readonly id?: string
  readonly snapshot: () => GraphViewSnapshot<N, E>
  readonly padding?: number
  readonly fill?: string
  readonly stroke?: string
}): CanvasGraphLayer<N, E> {
  const padding = options.padding ?? 16
  if (!Number.isFinite(padding) || padding < 0)
    throw new Error('Group padding must be finite and nonnegative.')
  const rectangles = (layer: GraphLayerContext<N, E>) => {
    const result: Array<{
      x: number
      y: number
      width: number
      height: number
    }> = []
    for (const group of options.snapshot().groups ?? []) {
      if (group.collapsed) continue
      const keys = new Set(group.visibleNodeKeys)
      let left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity
      for (const node of layer.snapshot.nodes) {
        if (
          !keys.has(node.key) ||
          !node.style.visible ||
          node.style.opacity <= 0
        )
          continue
        left = Math.min(left, node.position.x - node.size.width / 2)
        right = Math.max(right, node.position.x + node.size.width / 2)
        top = Math.min(top, node.position.y - node.size.height / 2)
        bottom = Math.max(bottom, node.position.y + node.size.height / 2)
      }
      if (left !== Infinity)
        result.push({
          x: left - padding,
          y: top - padding,
          width: right - left + padding * 2,
          height: bottom - top + padding * 2
        })
    }
    return result
  }
  return {
    id: options.id ?? 'graphora-group-backgrounds',
    type: 'canvas',
    coordinates: 'world',
    order: 'underlay',
    svg(layer): readonly GraphSvgPrimitive[] {
      return rectangles(layer).map((rect) => ({
        type: 'rect',
        ...rect,
        fill: options.fill ?? 'rgba(80,120,200,0.08)',
        stroke: options.stroke ?? 'rgba(80,120,200,0.45)',
        strokeWidth: 1 / layer.viewport.zoom
      }))
    },
    draw(context, layer) {
      for (const rect of rectangles(layer)) {
        context.fillStyle = options.fill ?? 'rgba(80,120,200,0.08)'
        context.strokeStyle = options.stroke ?? 'rgba(80,120,200,0.45)'
        context.lineWidth = 1 / layer.viewport.zoom
        context.fillRect(rect.x, rect.y, rect.width, rect.height)
        context.strokeRect(rect.x, rect.y, rect.width, rect.height)
      }
    }
  }
}
