import { createRawGraphFromRecords } from '@graphspotlight/core'
import {
  addServiceMarks,
  networkTheme,
  darkNetwork,
  storageTeal
} from './quick-start.js'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE
} from '@graphspotlight/renderer'
import type { GraphId } from '@graphspotlight/core'

export const initialRecords = {
  services: [
    { key: 'gateway', name: 'Gateway' },
    { key: 'orders', name: 'Orders' },
    { key: 'database', name: 'Database' }
  ],
  dependencies: [
    { from: 'gateway', to: 'orders' },
    { from: 'orders', to: 'database' }
  ]
}

// These are application/domain fields, not Graphora's raw graph format.
export function graphFromText(text: string) {
  const input: unknown = JSON.parse(text)
  if (typeof input !== 'object' || input === null) {
    throw new Error('Expected an object with services and dependencies arrays.')
  }
  const { services, dependencies } = input as Record<string, unknown>
  if (!Array.isArray(services) || !Array.isArray(dependencies)) {
    throw new Error('Expected services and dependencies arrays.')
  }
  function record(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('Every service and dependency must be an object.')
    }
    return value as Record<string, unknown>
  }
  function id(value: unknown): GraphId {
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error('IDs and endpoints must be strings or finite numbers.')
    }
    return value // The public mapper validates finite numbers and endpoints.
  }
  return createRawGraphFromRecords({
    nodes: services.map(record),
    edges: dependencies.map(record),
    node: {
      id: (service) => id(service.key),
      label: (service) => {
        if (typeof service.name !== 'string') {
          throw new Error('Every service needs a string name.')
        }
        return service.name
      },
      data: (service) => service,
      attributes: (service) =>
        typeof service.name === 'string' &&
        service.name.trim().toLowerCase() === 'database'
          ? { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: storageTeal } }
          : undefined
    },
    edge: {
      source: (dependency) => id(dependency.from),
      target: (dependency) => id(dependency.to),
      directed: () => true
    }
  })
}

export function graphMessage(nodeCount: number): string {
  return nodeCount === 0
    ? 'No services loaded. Add services to draw a graph.'
    : `Loaded ${nodeCount} services. Click a node or connection.`
}

export const themes = {
  blue: networkTheme,
  teal: { ...networkTheme, node: { ...networkTheme.node, fill: storageTeal } }
}

export function themeFor(theme: typeof networkTheme, dark: boolean) {
  if (!dark) return theme
  return {
    ...darkNetwork,
    node: { ...darkNetwork.node, fill: theme.node.fill }
  }
}

export function createServiceRenderer() {
  const renderer = new CanvasGraphRenderer({
    labels: {
      mode: 'placement',
      minZoom: 0,
      maxPlacementMs: 65,
      placementGap: 3,
      collisionPadding: 1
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
