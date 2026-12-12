import type { GraphId, RawEdge, RawGraph } from '@graphspotlight/core'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE
} from '@graphspotlight/renderer'

// Each inspector action uses the same stable ID as the selected graph edge.
export type StarterGraph = Omit<RawGraph, 'edges'> & {
  edges: (RawEdge & { id: GraphId })[]
}

const services = [
  {
    id: 'gateway',
    label: 'Gateway',
    data: { kind: 'service' },
    position: { x: -146, y: 60 }
  },
  {
    id: 'orders',
    label: 'Orders',
    data: { kind: 'service' },
    position: { x: 0, y: -83 }
  },
  {
    id: 'database',
    label: 'Database',
    data: { kind: 'storage' },
    position: { x: 146, y: 60 }
  }
]

export const firstDependency = 'gateway-orders'
export const graph = {
  nodes: services.map((service) => ({
    ...service,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill: service.data.kind === 'storage' ? '#008572' : '#3455ef',
        radius: service.id === 'orders' ? 30 : 25
      }
    }
  })),
  edges: [
    {
      id: firstDependency,
      source: 'gateway',
      target: 'orders',
      directed: true,
      data: { protocol: 'HTTP' }
    },
    {
      id: 'orders-database',
      source: 'orders',
      target: 'database',
      directed: true,
      data: { protocol: 'SQL' }
    }
  ]
} satisfies StarterGraph

export const withPayments: StarterGraph = {
  nodes: [
    ...graph.nodes,
    {
      id: 'payments',
      label: 'Payments',
      data: { kind: 'service' },
      position: { x: 0, y: 60 }
    }
  ],
  edges: [
    ...graph.edges,
    {
      id: 'orders-payments',
      source: 'orders',
      target: 'payments',
      directed: true,
      data: { protocol: 'HTTP' }
    }
  ]
}

// Reserve space above Orders for its label when Payments is added.
export const starterFit = {
  padding: { top: 42, bottom: 20, left: 8, right: 8 },
  extent: 'rendered'
} as const

// A wider selected line remains distinct from both idle and hovered calls.
export const interactionStyles = {
  selection: { edge: { strokeWidth: 5 } }
}

export const colors = {
  backgroundColor: '#f8faff',
  node: { fill: '#3455ef', radius: 25, stroke: '#fff', strokeWidth: 3 },
  edge: { stroke: '#707069', strokeWidth: 2.5, arrow: { end: true, size: 11 } },
  label: { visible: true, fill: '#152440', fontSize: 13, fontWeight: '600' }
}

// Keep the node fills and adjust contrast against the dark background.
export const darkColors = {
  backgroundColor: '#171d29',
  node: { ...colors.node, stroke: '#e3e9f3' },
  edge: { ...colors.edge, stroke: '#aebfdf' },
  label: { ...colors.label, fill: '#f1f5fb' }
}

// Placement keeps labels clear of the new Orders → Payments edge.
// One decoration layer adds service icons without changing hit testing.
export function createServiceRenderer() {
  const renderer = new CanvasGraphRenderer({
    labels: {
      mode: 'placement',
      minZoom: 0,
      maxPlacementMs: 65,
      collisionPadding: 2
    }
  })
  const icons = new Map([
    ['gateway', new Path2D('M-3 -3L-6 0L-3 3M3 -3L6 0L3 3M1 -5L-1 5')],
    ['orders', new Path2D('M-4 -6H2L5 -3V6H-4ZM1 -5V-2H4M-2 1H3M-2 4H2')],
    [
      'database',
      new Path2D(
        'M-5 -4a5 2 0 1 0 10 0a5 2 0 1 0 -10 0V4a5 2 0 0 0 10 0V-4M-5 0a5 2 0 0 0 10 0'
      )
    ],
    ['payments', new Path2D('M-6 -4H6V4H-6ZM-6 -1H6M-3 2H-1')]
  ])
  renderer.addLayer({
    id: 'service-icons',
    type: 'canvas',
    coordinates: 'world',
    order: 'decoration',
    draw(context, { snapshot, viewport }) {
      for (const node of snapshot.nodes) {
        const icon = icons.get(String(node.id))
        if (!icon || node.radius * viewport.zoom < 8) continue
        context.save()
        context.translate(node.position.x, node.position.y)
        const scale = node.radius / 11
        context.scale(scale, scale)
        context.strokeStyle = '#fff'
        context.lineWidth = 1.15
        context.lineJoin = context.lineCap = 'round'
        context.stroke(icon)
        context.restore()
      }
    }
  })
  return renderer
}

/** True when the page shows a dark color scheme, set by the page or the system. */
export function prefersDark(root = document.documentElement): boolean {
  const scheme = root.style.colorScheme || getComputedStyle(root).colorScheme
  if (scheme === 'dark' || scheme === 'light') return scheme === 'dark'
  return matchMedia('(prefers-color-scheme: dark)').matches
}

/** Calls onChange when the page switches between light and dark. */
export function watchColorScheme(onChange: (dark: boolean) => void) {
  const root = document.documentElement
  const media = matchMedia('(prefers-color-scheme: dark)')
  let dark = prefersDark(root)
  const update = () => {
    if (prefersDark(root) === dark) return
    dark = !dark
    onChange(dark)
  }
  const observer = new MutationObserver(update)
  observer.observe(root, { attributeFilter: ['style', 'class'] })
  media.addEventListener('change', update)
  return () => {
    observer.disconnect()
    media.removeEventListener('change', update)
  }
}

export function dependencyGraphLabel(data: RawGraph): string {
  return data === withPayments
    ? 'Gateway connects to Orders, which connects to Database and Payments'
    : 'Gateway connects to Orders, which connects to Database'
}

export function dependencyText(data: RawGraph, id: GraphId): string {
  const edge = data.edges?.find((item) => item.id === id)
  if (!edge) return 'Select a dependency.'
  const label = (id: GraphId) =>
    data.nodes.find((node) => node.id === id)?.label ?? id
  return `${label(edge.source)} → ${label(edge.target)}`
}
