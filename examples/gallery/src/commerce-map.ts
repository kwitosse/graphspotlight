import type { CanvasGraphLayer } from '@graphspotlight/renderer'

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
    path: dark ? '#9bb2ff' : '#324fe5',
    hover: dark ? '#6fe9fb' : '#035ca0',
    focus: dark ? '#ffd05f' : '#922769',
    outline: dark ? '#e2eaff' : '#fff'
  }
}

export interface Service {
  readonly id: string
  readonly label: string
  readonly about: string
  readonly fill: string
  readonly radius: number
  /** Place in the wide and in the tall frame, and where the name stands. */
  readonly wide: Place
  readonly tall: Place
  /** A line symbol, drawn in a box of 12 by 12 around the middle. */
  readonly symbol: string
}
type Place = readonly [x: number, y: number, name: 'above' | 'below' | 'left']

/** World units that must stay visible, so names and rings never touch the edge. */
export const frames = {
  wide: { width: 640, height: 490 },
  tall: { width: 430, height: 550 }
}

// A request runs from the shop to checkout, which branches into the services.
export const services: readonly Service[] = [
  {
    id: 'storefront',
    label: 'Storefront',
    about: 'The shop in the browser. It sends the basket to the API.',
    fill: '#485c85',
    radius: 32,
    wide: [-256, -112, 'above'],
    tall: [-92, -188, 'above'],
    symbol:
      'M-6 -1L-4 -5H4L6 -1Q6 2 3 0Q1 2 0 0Q-1 2 -3 0Q-6 2 -6 -1ZM-5 1V5H5V1M-1 5V2H2V5'
  },
  {
    id: 'mobile',
    label: 'Mobile app',
    about: 'The shop on the phone. It uses the same API.',
    fill: '#485c85',
    radius: 32,
    wide: [-256, 92, 'below'],
    tall: [92, -188, 'above'],
    symbol: 'M-3 -6H3Q4 -6 4 -5V5Q4 6 3 6H-3Q-4 6 -4 5V-5Q-4 -6 -3 -6ZM-1 3.6H1'
  },
  {
    id: 'api',
    label: 'API',
    about: 'Passes every request to the right service.',
    fill: '#008572',
    radius: 32,
    wide: [-128, -10, 'below'],
    tall: [14, -118, 'left'],
    symbol: 'M-3 -3L-6 0L-3 3M3 -3L6 0L3 3M1 -5L-1 5'
  },
  {
    id: 'search',
    label: 'Search',
    about: 'Finds products while the customer types.',
    fill: '#0b7793',
    radius: 32,
    wide: [-76, -160, 'above'],
    tall: [150, -100, 'below'],
    symbol: 'M3 -1A4 4 0 1 1 -5 -1A4 4 0 1 1 3 -1M2 2L5.4 5.4'
  },
  {
    id: 'checkout',
    label: 'Checkout',
    about: 'Turns a basket into a paid order.',
    fill: '#324fe5',
    radius: 46,
    wide: [36, -2, 'below'],
    tall: [14, 12, 'below'],
    symbol: 'M-6 -5H-4L-2 2H4L6 -3H-3M-1 5h.2M3.3 5h.2'
  },
  {
    id: 'orders',
    label: 'Orders',
    about: 'Records the order and starts the delivery.',
    fill: '#7951dc',
    radius: 32,
    wide: [152, -150, 'above'],
    tall: [146, 62, 'above'],
    symbol: 'M-4 -6H2L5 -3V6H-4ZM1 -5V-2H4M-2 1H3M-2 4H2'
  },
  {
    id: 'payments',
    label: 'Payments',
    about: 'Charges the card.',
    fill: '#176ebe',
    radius: 32,
    wide: [-112, 158, 'below'],
    tall: [-152, 28, 'below'],
    symbol:
      'M-5 -4H5Q6 -4 6 -3V3Q6 4 5 4H-5Q-6 4 -6 3V-3Q-6 -4 -5 -4ZM-6 -1H6M-3 2H-1'
  },
  {
    id: 'inventory',
    label: 'Inventory',
    about: 'Reserves the items in stock.',
    fill: '#c25a17',
    radius: 32,
    wide: [170, 160, 'below'],
    tall: [-142, 178, 'below'],
    symbol: 'M0 -6L6 -3V3L0 6L-6 3V-3ZM-6 -3L0 0L6 -3M0 0V6'
  },
  {
    id: 'shipping',
    label: 'Shipping',
    about: 'Books the parcel and tracks it.',
    fill: '#a4530f',
    radius: 32,
    wide: [258, 92, 'below'],
    tall: [24, 180, 'below'],
    symbol:
      'M-6 -4H1.5V3H-6ZM1.5 -1.5H4L6 1V3H1.5M-2.4 3.4A1.4 1.4 0 1 1 -5.2 3.4A1.4 1.4 0 1 1 -2.4 3.4M4.8 3.4A1.4 1.4 0 1 1 2 3.4A1.4 1.4 0 1 1 4.8 3.4'
  },
  {
    id: 'notify',
    label: 'Notify',
    about: 'Sends the confirmation and the tracking link.',
    fill: '#b74570',
    radius: 32,
    wide: [264, -64, 'above'],
    tall: [152, 180, 'below'],
    symbol: 'M-6 -4H6V4H-6ZM-6 -4L0 1L6 -4'
  }
]
const connections = [
  ['storefront', 'api'],
  ['mobile', 'api'],
  ['api', 'search'],
  ['api', 'checkout'],
  ['checkout', 'payments'],
  ['checkout', 'inventory'],
  ['checkout', 'orders'],
  ['orders', 'shipping'],
  ['orders', 'notify'],
  ['shipping', 'notify']
] as const
export const edges = connections.map(([source, target]) => ({
  id: `${source}-${target}`,
  source,
  target,
  directed: true
}))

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
