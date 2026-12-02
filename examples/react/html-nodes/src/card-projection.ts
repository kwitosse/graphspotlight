import type { CanvasNodeVisual, RenderNode } from '@graphspotlight/renderer'

const colors = {
  healthy: '#14654e',
  degraded: '#865422',
  offline: '#5c6070'
} as const

function content(node: RenderNode) {
  const data = node.data
  if (
    typeof data !== 'object' ||
    data === null ||
    !('status' in data) ||
    (data.status !== 'healthy' &&
      data.status !== 'degraded' &&
      data.status !== 'offline') ||
    !node.label ||
    !/^[A-Za-z][A-Za-z0-9 -]{0,19}$/.test(node.label)
  )
    return null

  return { title: node.label, color: colors[data.status] }
}

// A shared template for measured cards. Its inputs are plain text and a
// fixed status palette. Form state, markup and resource URLs have no slot.
const bounds = { minX: -64, minY: -16, maxX: 64, maxY: 16 }
const cardVisual: CanvasNodeVisual = {
  bounds: () => bounds,
  hitTest: ({ x, y }) =>
    x >= bounds.minX &&
    x <= bounds.maxX &&
    y >= bounds.minY &&
    y <= bounds.maxY,
  draw(ctx, { node }) {
    const card = content(node)
    if (!card) return
    ctx.fillStyle = card.color
    ctx.fillRect(-64, -16, 128, 32)
    ctx.fillStyle = '#ffffff'
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(card.title, -54, 5)
  },
  svg({ node }) {
    const card = content(node)
    if (!card) return []
    return [
      {
        type: 'rect',
        x: -64,
        y: -16,
        width: 128,
        height: 32,
        fill: card.color
      },
      {
        type: 'text',
        text: card.title,
        x: -54,
        y: 5,
        fontSize: 14,
        fontFamily: 'sans-serif',
        fill: '#ffffff'
      }
    ]
  }
}

export function projectedCard(node: RenderNode): CanvasNodeVisual | null {
  return node.boundary === 'rectangle' &&
    node.size.width >= 128 &&
    node.size.height >= 32 &&
    content(node)
    ? cardVisual
    : null
}
