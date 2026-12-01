import {
  GRAPHORA_STYLE_ATTRIBUTE,
  type CanvasGraphLayer
} from '@graphspotlight/renderer'

// Positions follow the call sequence. The checkout branches into three services.
export const services = [
  service(
    'storefront',
    'Storefront',
    -244,
    32,
    13,
    '#597d70',
    'Accepts a basket and sends the request to the API.'
  ),
  service(
    'gateway',
    'API',
    -139,
    -35,
    16,
    '#297668',
    'Routes incoming storefront requests to checkout.'
  ),
  service(
    'checkout',
    'Checkout',
    -32,
    14,
    23,
    '#bc613c',
    'Coordinates payment, stock checks and order creation.'
  ),
  service(
    'orders',
    'Orders',
    111,
    -52,
    17,
    '#297668',
    'Records the order and requests a confirmation.'
  ),
  service(
    'inventory',
    'Inventory',
    155,
    62,
    14,
    '#597d70',
    'Reserves available items and updates the order.'
  ),
  service(
    'payments',
    'Payments',
    -85,
    122,
    14,
    '#597d70',
    'Authorizes the payment for this basket.'
  ),
  service(
    'notify',
    'Notify',
    239,
    -9,
    12,
    '#597d70',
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
      storefront: 'M-6 -1L-4 -5H4L6 -1ZM-5 0V5H5V0M-1 5V2H2V5',
      gateway: 'M-6 0H-2L2 -4H6M-2 0L2 4H6',
      checkout: 'M-6 -5H-4L-2 2H4L6 -3H-3M-2 5H-1M3 5H4',
      orders: 'M-4 -6H2L5 -3V6H-4ZM1 -5V-2H4M-2 1H3M-2 4H2',
      inventory: 'M0 -6L6 -3V3L0 6L-6 3V-3ZM-6 -3L0 0L6 -3M0 0V6',
      payments: 'M-6 -4H6V4H-6ZM-6 -1H6M-3 2H0',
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
        const scale = node.radius / 9
        context.scale(scale, scale)
        context.globalAlpha = node.style.opacity
        context.strokeStyle = '#fff'
        context.lineWidth = 1.1
        context.lineJoin = context.lineCap = 'round'
        context.stroke(path)
        context.restore()
      }
    }
  }
}
