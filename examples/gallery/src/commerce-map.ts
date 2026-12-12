import {
  GRAPHORA_STYLE_ATTRIBUTE,
  type CanvasGraphLayer
} from '@graphspotlight/renderer'

import { productMode } from '../../shared/product-paint.js'

export function mapPalette() {
  const dark = productMode() === 'dark'
  return {
    grid: dark ? '#293551' : '#d4ddef',
    halo: dark ? '#293d78' : '#dbe4ff',
    page: dark ? '#10182b' : '#f8faff',
    text: dark ? '#f1f5fb' : '#152440',
    muted: dark ? '#c1cde3' : '#485c78',
    edge: dark ? '#929fba' : '#74829f',
    path: dark ? '#91acff' : '#3455ef',
    hover: dark ? '#6fe9fb' : '#035ca0',
    focus: dark ? '#ffd05f' : '#922769',
    outline: dark ? '#e2eaff' : '#fff'
  }
}

// Positions follow the call sequence. The checkout branches into three services.
export const services = [
  service(
    'storefront',
    'Storefront',
    -213,
    -3,
    21,
    '#485c85',
    'Accepts a basket and sends the request to the API.'
  ),
  service(
    'gateway',
    'API',
    -111,
    -100,
    24,
    '#008572',
    'Routes incoming storefront requests to checkout.'
  ),
  service(
    'checkout',
    'Checkout',
    -8,
    -5,
    35,
    '#3455ef',
    'Coordinates payment, stock checks and order creation.'
  ),
  service(
    'orders',
    'Orders',
    89,
    -109,
    24,
    '#7951dc',
    'Records the order and requests a confirmation.'
  ),
  service(
    'inventory',
    'Inventory',
    156,
    94,
    24,
    '#d2651b',
    'Reserves available items and updates the order.'
  ),
  service(
    'payments',
    'Payments',
    -145,
    104,
    24,
    '#176ebe',
    'Authorizes the payment for this basket.'
  ),
  service(
    'notify',
    'Notify',
    222,
    -26,
    21,
    '#b74570',
    'Delivers the order confirmation.'
  )
]
const connections = [
  ['storefront', 'gateway'],
  ['gateway', 'checkout'],
  ['checkout', 'orders'],
  ['checkout', 'inventory'],
  ['checkout', 'payments'],
  ['orders', 'notify'],
  ['inventory', 'orders']
] as const
export const edges = connections.map(([source, target]) => ({
  id: source + '-' + target,
  source,
  target,
  directed: true
}))
function service(
  id: string,
  label: string,
  x: number,
  y: number,
  radius: number,
  fill: string,
  description: string
) {
  return {
    id,
    label,
    position: { x, y },
    data: { description },
    attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { radius, fill } }
  }
}

// Original line symbols, all drawn into the SDK canvas in node coordinates.
export function serviceSymbols(): CanvasGraphLayer {
  const paths = new Map(
    Object.entries({
      storefront:
        'M-6 -1L-4 -5H4L6 -1Q6 2 3 0Q1 2 0 0Q-1 2 -3 0Q-6 2 -6 -1ZM-5 1V5H5V1M-1 5V2H2V5',
      gateway: 'M-3 -3L-6 0L-3 3M3 -3L6 0L3 3M1 -5L-1 5',
      checkout: 'M-6 -5H-4L-2 2H4L6 -3H-3M-1 5h.2M3.3 5h.2',
      orders: 'M-4 -6H2L5 -3V6H-4ZM1 -5V-2H4M-2 1H3M-2 4H2',
      inventory: 'M0 -6L6 -3V3L0 6L-6 3V-3ZM-6 -3L0 0L6 -3M0 0V6',
      payments:
        'M-5 -4H5Q6 -4 6 -3V3Q6 4 5 4H-5Q-6 4 -6 3V-3Q-6 -4 -5 -4ZM-6 -1H6M-3 2H-1',
      notify: 'M-6 -4H6V4H-6ZM-6 -4L0 1L6 -4'
    }).map(([id, path]) => [id, new Path2D(path)])
  )
  return {
    id: 'commerce-service-symbols',
    type: 'canvas',
    order: 'decoration',
    coordinates: 'world',
    draw(context, { snapshot, viewport }) {
      for (const node of snapshot.nodes) {
        const path = paths.get(String(node.id))
        if (!path || !node.style.visible || node.radius * viewport.zoom < 8)
          continue
        context.save()
        context.translate(node.position.x, node.position.y)
        const scale = node.radius / 11
        context.scale(scale, scale)
        context.globalAlpha = node.style.opacity
        context.strokeStyle = '#fff'
        context.lineWidth = 1.15
        context.lineJoin = context.lineCap = 'round'
        context.stroke(path)
        context.restore()
      }
    }
  }
}

// Paint the grid in CSS pixels and the rings around projected node centers so
// panning never shifts the background or changes the width of the selection.
export function serviceBackdrop(): CanvasGraphLayer {
  const ring = new Path2D()
  ring.arc(0, 0, 1, 0, 2 * Math.PI)
  return {
    id: 'commerce-backdrop',
    type: 'canvas',
    order: 'background',
    coordinates: 'screen',
    draw(context, { snapshot, viewport, worldToScreen }) {
      const paint = mapPalette()
      context.fillStyle = paint.grid
      context.beginPath()
      for (let x = 10; x < viewport.width; x += 20) {
        for (let y = 10; y < viewport.height; y += 20) {
          context.moveTo(x + 1, y)
          context.arc(x, y, 0.9, 0, 2 * Math.PI)
        }
      }
      context.fill()
      for (const node of snapshot.nodes) {
        if (!node.style.visible) continue
        const { x, y } = worldToScreen(node.position)
        const selected = snapshot.interaction.selectedNodeIds.includes(node.id)
        const radius = node.radius * viewport.zoom + (selected ? 9 : 4)
        context.save()
        context.translate(x, y)
        context.scale(radius, radius)
        context.fillStyle = selected ? paint.halo : node.style.fill + '1a'
        context.shadowBlur = selected ? 18 : 8
        context.shadowColor = selected ? '#3455ef40' : '#20335a29'
        context.shadowOffsetY = 3
        context.fill(ring)
        context.shadowColor = 'transparent'
        if (selected) {
          context.strokeStyle = paint.path
          context.lineWidth = 1.5 / radius
          context.stroke(ring)
        }
        context.restore()
      }
    }
  }
}
