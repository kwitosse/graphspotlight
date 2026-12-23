import type { GraphId, RawEdge, RawGraph } from '@graphspotlight/core'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE
} from '@graphspotlight/renderer'

// These values belong to the teaching fixtures, independent of SDK defaults.
// Keep graph direction in the data, including undirected GraphML peers.
export const serviceBlue = '#3455ef'
export const diagramOutline = '#315ac5'
export const storageTeal = '#00796b'
export const networkTheme = {
  backgroundColor: '#f8faff',
  node: { fill: serviceBlue, radius: 22, stroke: '#ffffff', strokeWidth: 2 },
  edge: { stroke: '#536586', strokeWidth: 2, arrow: { size: 10 } },
  label: { visible: true, fill: '#152440', fontSize: 14, fontWeight: '600' }
}
export const darkNetwork = {
  backgroundColor: '#171d29',
  node: { ...networkTheme.node, stroke: '#d5e1ff' },
  edge: { ...networkTheme.edge, stroke: '#aebfdf' },
  label: { ...networkTheme.label, fill: '#f1f5fb' }
}

export const networkStates = {
  hover: {
    node: { stroke: '#02759f', strokeWidth: 3 },
    edge: { stroke: '#02759f', strokeWidth: 3 }
  },
  selection: {
    node: { stroke: '#8450de', strokeWidth: 5 },
    edge: { strokeWidth: 5 }
  },
  focus: {
    node: { stroke: '#ab6112', strokeWidth: 4 },
    edge: { stroke: '#ab6112', strokeWidth: 4 }
  }
}

// Use the displayed service name, never the ID of a user-imported record.
// No extra hit regions. Hide marks before the strokes become illegible.
export function addServiceMarks<N, E>(renderer: CanvasGraphRenderer<N, E>) {
  const icons = new Map([
    ['gateway', new Path2D('M-3 -3L-6 0L-3 3M3 -3L6 0L3 3M1 -5L-1 5')],
    ['api', new Path2D('M-3 -3L-6 0L-3 3M3 -3L6 0L3 3M1 -5L-1 5')],
    ['core', new Path2D('M-6 0H-1L3 -4H6M-1 0L3 4H6')],
    [
      'wan',
      new Path2D(
        'M-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M-6 0H6M0 -6C-4 -3 -4 3 0 6C4 3 4 -3 0 -6Z'
      )
    ],
    ['access', new Path2D('M-6 -4H6V4H-6ZM-3 -1V1M0 -1V1M3 -1V1')],
    ['queue', new Path2D('M-5 -5H5V-2H-5ZM-5 2H5V5H-5Z')],
    ['worker', new Path2D('M-5 -5H5V5H-5ZM-3 -2L-1 0L-3 2M0 2H3')],
    ['web', new Path2D('M-6 -5H6V5H-6ZM-6 -2H6M-4 -3.5H-3')],
    ['docs', new Path2D('M-4 -6H2L5 -3V6H-4ZM1 -5V-2H4M-2 1H3M-2 4H2')],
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
        if (node.radius * viewport.zoom < 8) continue
        const label = node.label?.trim()
        if (!label) continue
        const icon = icons.get(label.toLowerCase())
        context.save()
        context.translate(node.position.x, node.position.y)
        const scale = node.radius / 11
        context.scale(scale, scale)
        context.strokeStyle = '#fff'
        context.lineWidth = 1.15
        context.lineJoin = context.lineCap = 'round'
        if (icon) context.stroke(icon)
        else {
          context.fillStyle = '#fff'
          context.font = '600 10px system-ui'
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillText(Array.from(label)[0]!.toUpperCase(), 0, 0, 14)
        }
        context.restore()
      }
    }
  })
}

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
        fill: service.data.kind === 'storage' ? storageTeal : serviceBlue,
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
  extent: 'rendered',
  maxZoom: 1.6
} as const

export const interactionStyles = networkStates
export const colors = {
  ...networkTheme,
  node: { ...networkTheme.node, radius: 25 }
}
export const darkColors = {
  ...darkNetwork,
  node: { ...darkNetwork.node, radius: 25 }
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
  addServiceMarks(renderer)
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
