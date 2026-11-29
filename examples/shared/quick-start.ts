import type { GraphId, RawGraph } from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

const services = [
  {
    id: 'gateway',
    label: 'Gateway',
    data: { kind: 'service' },
    position: { x: -135, y: 55 }
  },
  {
    id: 'orders',
    label: 'Orders',
    data: { kind: 'service' },
    position: { x: 0, y: -65 }
  },
  {
    id: 'database',
    label: 'Database',
    data: { kind: 'storage' },
    position: { x: 135, y: 55 }
  }
]

export const firstDependency = 'gateway-orders'
export const graph = {
  nodes: services.map((service) => ({
    ...service,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill: service.data.kind === 'storage' ? '#0f766e' : '#2563eb'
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
} satisfies RawGraph

export const withPayments: RawGraph = {
  nodes: [
    ...graph.nodes,
    {
      id: 'payments',
      label: 'Payments',
      data: { kind: 'service' },
      position: { x: 0, y: 55 }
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

export const colors = {
  backgroundColor: '#f4f4f1',
  node: { fill: '#2563eb', radius: 18 },
  edge: { stroke: '#707069', strokeWidth: 2.5, arrow: { end: true } },
  label: { visible: true }
}

// Node fills stay in the data; a light outline keeps them distinct on dark.
export const darkColors = {
  backgroundColor: '#171d29',
  node: { fill: '#2563eb', radius: 18, stroke: '#e3e9f3', strokeWidth: 2 },
  edge: { stroke: '#9ba9bf', strokeWidth: 2.5, arrow: { end: true } },
  label: { visible: true, fill: '#f1f5fb' }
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

export function dependencyText(data: RawGraph, id: GraphId): string {
  const edge = data.edges?.find((item) => item.id === id)
  if (!edge) return 'Select a dependency.'
  const label = (id: GraphId) =>
    data.nodes.find((node) => node.id === id)?.label ?? id
  return `${label(edge.source)} → ${label(edge.target)}`
}
