import type { RawGraph } from '@graphspotlight/core'
import type { GraphLayout } from '@graphspotlight/layouts'
import {
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  createRadialLayout
} from '@graphspotlight/layouts'
import type { DataEdge, DataNode, Fields, Parsed } from './parse'
import {
  CONNECTIONS,
  fieldOf,
  MAX_COLORS,
  type Field,
  type Resolved
} from './settings'

// Two sets with the same order of hues, each checked for color blindness
// against its background.
const PALETTE = {
  light: [
    '#257de0',
    '#f47230',
    '#00b894',
    '#f2a600',
    '#ee7fac',
    '#008a17',
    '#6a4ce2',
    '#ec4647'
  ],
  dark: [
    '#338ced',
    '#e76624',
    '#00a888',
    '#d28e05',
    '#e24d8b',
    '#0aac23',
    '#9887ef',
    '#eb6263'
  ]
}
const OTHER = { light: '#8a94a8', dark: '#77839a' }
const RADIUS = 15
const SIZE = { min: 9, max: 30 }

export type Graph = RawGraph<Fields, Fields>

/** The layouts by the name of the function that creates them. */
const factories = {
  createForceLayout,
  createHierarchicalLayout,
  createRadialLayout,
  createCircularLayout,
  createGridLayout
}
type FactoryName = keyof typeof factories

/**
 * Everything that decides how the graph looks, as plain values. The preview
 * and the generated code both read it, so they show the same picture.
 */
export interface Presentation {
  layout: { factory: FactoryName; options: Record<string, string | number> }
  theme: {
    backgroundColor: string
    node: {
      fill: string
      stroke: string
      strokeWidth: number
      radius: number
      shape: Resolved['shape']
    }
    edge: {
      stroke: string
      strokeWidth: number
      shape: 'line' | 'curve' | 'curve-horizontal' | 'curve-vertical'
      arrow: { end: boolean; size: number }
    }
    label: {
      fill: string
      fontSize: number
      fontWeight: string
      maxWidth: number
      maxLines: number
    }
  }
  colors: {
    field: string
    values: Record<string, string>
    other: string | null
  } | null
  size:
    | { by: 'connections'; max: number }
    | { by: 'field'; field: string; max: number }
    | null
}

/** Names stay visible when a whole graph has to fit on a phone. */
export const LABELS = {
  mode: 'placement',
  minZoom: 0.25,
  edgeLabelPlacement: 'on-path',
  edgeMinZoom: 0.6
} as const
export const FIT = { padding: 40, extent: 'rendered', maxZoom: 1.4 } as const

export function present(
  parsed: Parsed,
  fields: readonly Field[],
  settings: Resolved,
  dark: boolean
): Presentation {
  const mode = dark ? 'dark' : 'light'
  const colorField = fields.find(
    ({ name }) => name === fieldOf(settings.colorBy)
  )
  const sizeField = fields.find(({ name }) => name === fieldOf(settings.sizeBy))
  return {
    layout: layoutFor(parsed, settings),
    theme: {
      backgroundColor: dark ? '#0d1426' : '#fafbfe',
      node: {
        fill: dark ? lighten(settings.color) : settings.color,
        stroke: dark ? '#0d1426' : '#ffffff',
        strokeWidth: 2,
        radius: RADIUS,
        shape: settings.shape
      },
      edge: {
        stroke: dark ? '#64738f' : '#a3aec3',
        strokeWidth: isLarge(parsed) ? 1 : 1.5,
        shape: !settings.curved
          ? 'line'
          : settings.layout !== 'layers'
            ? 'curve'
            : settings.direction === 'LR'
              ? 'curve-horizontal'
              : 'curve-vertical',
        // Hundreds of arrowheads would hide the nodes.
        arrow: { end: !isLarge(parsed), size: 7 }
      },
      label: {
        fill: dark ? '#e8edf7' : '#1b2540',
        fontSize: 12,
        fontWeight: '500',
        maxWidth: 130,
        maxLines: 2
      }
    },
    colors: colorField
      ? {
          field: colorField.name,
          values: defineEntries(
            // Sorted, so that a new row does not repaint the other groups.
            colorField.values
              .slice(0, MAX_COLORS)
              .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
              .map((value, index) => [value, PALETTE[mode][index]!])
          ),
          other:
            colorField.values.length > MAX_COLORS ||
            parsed.nodes.some(({ data }) => data[colorField.name] === undefined)
              ? OTHER[mode]
              : null
        }
      : null,
    size:
      settings.sizeBy === CONNECTIONS
        ? {
            by: 'connections',
            max: Math.max(1, ...countConnections(parsed.edges).values())
          }
        : sizeField?.range
          ? { by: 'field', field: sizeField.name, max: sizeField.range.max }
          : null
  }
}

const isLarge = ({ nodes }: Parsed) => nodes.length > 250

function layoutFor(parsed: Parsed, settings: Resolved): Presentation['layout'] {
  const scaled = (value: number) => Math.round(value * settings.spacing)
  const count = parsed.nodes.length
  // Nodes of different sizes can be twice as large.
  const extra = settings.sizeBy ? 34 : 0
  switch (settings.layout) {
    case 'layers': {
      const across = settings.direction === 'LR'
      return {
        factory: 'createHierarchicalLayout',
        options: {
          direction: settings.direction,
          rankSpacing: scaled(across ? 160 : 86),
          nodeSpacing: scaled((across ? 76 : 105) + extra)
        }
      }
    }
    case 'rings':
      return {
        factory: 'createRadialLayout',
        options: {
          rootId: mostConnected(parsed),
          ringGap: scaled(120),
          nodeGap: scaled(60 + extra)
        }
      }
    case 'circle':
      return {
        factory: 'createCircularLayout',
        options: {
          radius: Math.max(
            scaled(110),
            scaled((count * (76 + extra)) / (2 * Math.PI))
          )
        }
      }
    case 'grid':
      return {
        factory: 'createGridLayout',
        options: {
          columns: Math.max(1, Math.ceil(Math.sqrt(count))),
          cellWidth: scaled(140),
          cellHeight: scaled(90 + extra)
        }
      }
    case 'free': {
      // Many nodes move together, so that they stay visible in the overview.
      const near = isLarge(parsed) ? 0.5 : 1
      return {
        factory: 'createForceLayout',
        options: {
          linkDistance: scaled((100 + extra) * near),
          chargeStrength: -scaled(isLarge(parsed) ? 150 : 520),
          collisionRadius: scaled((40 + extra / 3) * near),
          iterations: count > 600 ? 160 : 240
        }
      }
    }
  }
}

export function createLayout({
  layout
}: Presentation): GraphLayout<Fields, Fields> {
  return factories[layout.factory](layout.options as never) as GraphLayout<
    Fields,
    Fields
  >
}

export function nodeStyle(
  view: Presentation,
  node: { data?: Fields },
  connections: number
): { fill?: string; radius?: number } {
  const { colors, size } = view
  const value = colors ? node.data?.[colors.field] : undefined
  const amount =
    size?.by === 'connections'
      ? connections
      : size
        ? Number(node.data?.[size.field] ?? 0)
        : 0
  return {
    ...(colors
      ? {
          fill:
            (value !== undefined && Object.hasOwn(colors.values, String(value))
              ? colors.values[String(value)]
              : null) ?? colors.other!
        }
      : {}),
    ...(size ? { radius: radiusFor(amount, size.max) } : {})
  }
}

/** The area grows with the value, because people compare areas. */
export function radiusFor(value: number, max: number): number {
  const share = Math.sqrt(Math.min(1, Math.max(0, value) / max)) || 0
  return Math.round(SIZE.min + (SIZE.max - SIZE.min) * share)
}
export { SIZE }

export function countConnections(
  edges: readonly DataEdge[]
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { source, target } of edges) {
    counts.set(source, (counts.get(source) ?? 0) + 1)
    if (target !== source) counts.set(target, (counts.get(target) ?? 0) + 1)
  }
  return counts
}

function mostConnected({ nodes, edges }: Parsed): string {
  const counts = countConnections(edges)
  // An organization starts at the top, everything else at its busiest node.
  const targets = new Set(edges.map(({ target }) => target))
  const roots = nodes.filter(({ id }) => !targets.has(id) && counts.has(id))
  if (roots.length === 1) return roots[0]!.id
  return nodes.reduce(
    (best, { id }) =>
      (counts.get(id) ?? 0) > (counts.get(best) ?? 0) ? id : best,
    nodes[0]?.id ?? ''
  )
}

/** The graph as the library takes it, without empty fields. */
export function toGraph(
  { nodes, edges }: { nodes: readonly DataNode[]; edges: readonly DataEdge[] },
  edgeLabels: boolean
): Graph {
  const filled = (data: Fields) => (Object.keys(data).length ? { data } : {})
  return {
    nodes: nodes.map(({ id, label, data }) => ({ id, label, ...filled(data) })),
    edges: edges.map(({ id, source, target, directed, label, data }) => ({
      id,
      source,
      target,
      directed,
      ...(label && edgeLabels ? { label } : {}),
      ...filled(data)
    }))
  }
}

function defineEntries(entries: [string, string][]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of entries)
    Object.defineProperty(out, key, { value, enumerable: true })
  return out
}

/** Mixes the color with white, so that it stays visible on a dark page. */
function lighten(hex: string): string {
  const mixed = [1, 3, 5].map((at) =>
    Math.round(parseInt(hex.slice(at, at + 2), 16) * 0.55 + 255 * 0.45)
      .toString(16)
      .padStart(2, '0')
  )
  return `#${mixed.join('')}`
}
