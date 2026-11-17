import type { CanvasGraphLayer } from '@graphora/renderer'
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
  return {
    id: options.id ?? 'graphora-group-backgrounds',
    type: 'canvas',
    coordinates: 'world',
    order: 'underlay',
    draw(context, layer) {
      const view = options.snapshot()
      for (const group of view.groups ?? []) {
        if (group.collapsed) continue
        const nodes = layer.snapshot.nodes.filter((n) =>
          group.visibleNodeKeys.includes(n.key)
        )
        if (nodes.length === 0) continue
        const left =
          Math.min(...nodes.map((n) => n.position.x - n.size.width / 2)) -
          padding
        const right =
          Math.max(...nodes.map((n) => n.position.x + n.size.width / 2)) +
          padding
        const top =
          Math.min(...nodes.map((n) => n.position.y - n.size.height / 2)) -
          padding
        const bottom =
          Math.max(...nodes.map((n) => n.position.y + n.size.height / 2)) +
          padding
        context.fillStyle = options.fill ?? 'rgba(80,120,200,0.08)'
        context.strokeStyle = options.stroke ?? 'rgba(80,120,200,0.45)'
        context.lineWidth = 1 / layer.viewport.zoom
        context.fillRect(left, top, right - left, bottom - top)
        context.strokeRect(left, top, right - left, bottom - top)
      }
    }
  }
}
