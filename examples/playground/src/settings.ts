import type { Parsed } from './parse'

export type LayoutName = 'free' | 'layers' | 'rings' | 'circle' | 'grid'
export type Direction = 'LR' | 'TB' | 'RL' | 'BT'
export type Shape = 'circle' | 'rounded-rect' | 'diamond'
/** Shapes or colors as the diagram or file has them. */
export const OWN = '#own'

/** Choices of the reader. A missing entry means "decide from the data". */
export interface Settings {
  layout?: LayoutName
  direction?: Direction
  spacing?: number
  shape?: Shape | typeof OWN
  color?: string
  /** A field name, GROUPS, OWN, or an empty string for one color. */
  colorBy?: string
  /** A field name, CONNECTIONS, ROUTES, or an empty string for one size. */
  sizeBy?: string
  curved?: boolean
  edgeLabels?: boolean
}

export type Resolved = Required<Settings>

export const CONNECTIONS = '#connections'
/** Groups that emerge from the connections, and the routes through each node. */
export const GROUPS = '#groups'
export const ROUTES = '#routes'
/** The fields that hold these results. */
export const FOUND = {
  [GROUPS]: 'Found group',
  [ROUTES]: 'Shortest routes through it (%)'
} as const
export const fieldOf = (setting: string): string =>
  setting === GROUPS || setting === ROUTES ? FOUND[setting] : setting
export const isFound = ({ name }: Field) =>
  Object.values<string>(FOUND).includes(name)
export const SPACING = { min: 0.6, max: 2, step: 0.1 }
export const COLORS = [
  '#3455ef',
  '#101932',
  '#0f766e',
  '#b4235a',
  '#c2570c',
  '#6a4ce2'
]
/** At most this many values get a color of their own. The rest is gray. */
export const MAX_COLORS = 8

export interface Field {
  name: string
  /** Distinct values, most frequent first. */
  values: string[]
  /** Set when every value is a number. */
  range?: { min: number; max: number }
}

export function listFields(nodes: Parsed['nodes']): Field[] {
  const found = new Map<
    string,
    { counts: Map<string, number>; numbers: number[]; total: number }
  >()
  for (const { data } of nodes)
    for (const [name, value] of Object.entries(data)) {
      let entry = found.get(name)
      if (!entry)
        found.set(name, (entry = { counts: new Map(), numbers: [], total: 0 }))
      const text = String(value)
      entry.counts.set(text, (entry.counts.get(text) ?? 0) + 1)
      if (typeof value === 'number') entry.numbers.push(value)
      entry.total++
    }
  return [...found].map(([name, { counts, numbers, total }]) => ({
    name,
    values: [...counts]
      .sort(
        (a, b) =>
          b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true })
      )
      .map(([value]) => value),
    ...(numbers.length === total
      ? {
          range: numbers.reduce(
            ({ min, max }, n) => ({
              min: Math.min(min, n),
              max: Math.max(max, n)
            }),
            { min: Infinity, max: -Infinity }
          )
        }
      : {})
  }))
}

export const canColor = ({ values }: Field) =>
  values.length > 1 && values.length <= 24
export const canSize = ({ range }: Field) =>
  range !== undefined && range.max > range.min && range.max > 0

const GROUP_NAMES =
  /^(group|team|type|category|kind|class|cluster|community|department|status|role|area|layer|color)$/i

export function resolveSettings(
  settings: Settings,
  parsed: Parsed,
  fields: readonly Field[],
  portrait: boolean
): Resolved {
  const colorFields = fields.filter(canColor)
  const has = (list: readonly Field[], name: string | undefined) =>
    name !== undefined &&
    (name === '' || list.some((field) => field.name === name))
  const layout = settings.layout ?? suggestLayout(parsed)
  const ownShapes = hasOwn(parsed, 'shape')
  const ownColors = hasOwn(parsed, 'fill')
  return {
    layout,
    direction:
      settings.direction ?? parsed.direction ?? (portrait ? 'TB' : 'LR'),
    spacing: settings.spacing ?? 1,
    shape:
      settings.shape && (settings.shape !== OWN || ownShapes)
        ? settings.shape
        : ownShapes
          ? OWN
          : 'circle',
    color: settings.color ?? COLORS[0]!,
    colorBy:
      settings.colorBy === GROUPS ||
      (settings.colorBy === OWN && ownColors) ||
      has(colorFields, settings.colorBy)
        ? settings.colorBy!
        : ownColors
          ? OWN
          : (colorFields.find(
              ({ name, values }) =>
                GROUP_NAMES.test(name) && values.length <= MAX_COLORS
            )?.name ?? ''),
    sizeBy:
      settings.sizeBy === CONNECTIONS ||
      settings.sizeBy === ROUTES ||
      has(fields.filter(canSize), settings.sizeBy)
        ? settings.sizeBy!
        : '',
    curved: settings.curved ?? layout === 'layers',
    edgeLabels: settings.edgeLabels ?? parsed.edges.length <= 60
  }
}

/** Whether the file itself gives at least one node this property. */
export const hasOwn = ({ nodes }: Parsed, name: 'shape' | 'fill') =>
  nodes.some(({ look }) => look?.[name] !== undefined)

/** Layers suit small directed graphs without cycles, such as flows and trees. */
function suggestLayout({ nodes, edges, format }: Parsed): LayoutName {
  if (format === 'mermaid' && edges.length > 0) return 'layers'
  if (
    edges.length === 0 ||
    nodes.length > 80 ||
    edges.length > nodes.length * 1.8 ||
    edges.some(({ directed }) => !directed)
  )
    return edges.length === 0 ? 'grid' : 'free'
  const open = new Map(nodes.map(({ id }) => [id, 0]))
  const next = new Map<string, string[]>()
  for (const { source, target } of edges) {
    open.set(target, open.get(target)! + 1)
    next.set(source, [...(next.get(source) ?? []), target])
  }
  const ready = [...open].filter(([, count]) => count === 0).map(([id]) => id)
  for (let at = 0; at < ready.length; at++)
    for (const target of next.get(ready[at]!) ?? []) {
      const count = open.get(target)! - 1
      open.set(target, count)
      if (count === 0) ready.push(target)
    }
  return ready.length === nodes.length ? 'layers' : 'free'
}

/** Accepts settings from a link. Anything unknown is dropped. */
export function readSettings(value: unknown): Settings {
  if (typeof value !== 'object' || value === null) return {}
  const input = value as Record<string, unknown>
  const out: Settings = {}
  const pick = <T extends string>(entry: unknown, allowed: readonly T[]) =>
    allowed.find((item) => item === entry)
  const layout = pick(input.layout, [
    'free',
    'layers',
    'rings',
    'circle',
    'grid'
  ])
  if (layout) out.layout = layout
  const direction = pick(input.direction, ['LR', 'TB', 'RL', 'BT'])
  if (direction) out.direction = direction
  const shape = pick(input.shape, ['circle', 'rounded-rect', 'diamond', OWN])
  if (shape) out.shape = shape
  if (typeof input.color === 'string' && /^#[0-9a-f]{6}$/i.test(input.color))
    out.color = input.color
  if (typeof input.spacing === 'number' && Number.isFinite(input.spacing))
    out.spacing = Math.min(SPACING.max, Math.max(SPACING.min, input.spacing))
  if (typeof input.colorBy === 'string') out.colorBy = input.colorBy
  if (typeof input.sizeBy === 'string') out.sizeBy = input.sizeBy
  if (typeof input.curved === 'boolean') out.curved = input.curved
  if (typeof input.edgeLabels === 'boolean') out.edgeLabels = input.edgeLabels
  return out
}
