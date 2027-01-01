import type { GraphEdge, GraphNode, GraphSnapshot } from '@graphspotlight/core'
import { GROUP_COLORS, OTHER_COLOR } from '@graphspotlight/core/internal'
import type { NodeStyleInput } from '@graphspotlight/renderer'
import {
  DEFAULT_RENDER_THEME,
  GRAPHORA_DARK_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  renderColorScheme
} from '@graphspotlight/renderer/internal'

import { isObject } from './data-update.js'
import type { EngineState } from './engine-state.js'
import { isGroupViewNode } from './group-node-id.js'
import { showsOverview } from './overview.js'
import type {
  EvaluatedStyles,
  NodeAppearance,
  ResolvedGraphStyleRules
} from './style-rules.js'
import type { GraphViewSnapshot } from './view.js'

/** Fields of `data` that say what kind of thing a node is, the best first. */
const KIND_FIELDS = ['type', 'kind', 'category', 'group', 'class', 'role']
/** With more different values, a field does not tell kinds apart. */
const MOST_KINDS = 20
/** That many nodes are enough to find the field. */
const MOST_SAMPLES = 5000
/** In larger graphs, no single node stands out, and each costs memory. */
const MOST_NODES = 10_000
/** A node with up to this many links has the normal size. */
const USUAL_LINKS = 4
/** How much larger the best connected nodes can be. */
const MOST_GROWTH = 1.8
/** Sizes change in steps, so that one more link rarely changes a picture. */
const GROWTH_STEP = 0.1

const NO_RULES = {}

/** What a graph without a look of its own gets. Kept while its data changes. */
export interface AutomaticLook {
  /** Which color a kind has, so that it keeps it when others come and go. */
  readonly colors: Map<unknown, number>
  readonly field: string | undefined
  /** The edges that were counted, and what came out. */
  readonly edges: readonly GraphEdge[]
  readonly growth: ReadonlyMap<string, number>
  /** By what the rules said, so that nodes with the same look share it. */
  readonly shared: WeakMap<object, Map<string, NodeAppearance>>
}

/**
 * Colors nodes by their type and enlarges the best connected ones. That is the
 * base which everything else covers. Nothing gets a color when rules, the theme
 * or the data give a node one, because then colors already have a meaning. The
 * same is true for sizes.
 */
export function withAutomaticLook<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  styles: EvaluatedStyles,
  rules: ResolvedGraphStyleRules<NodeData, EdgeData>
): EvaluatedStyles {
  const { theme } = state
  const source = state.engine.store.snapshot()
  if (source.nodes.length > MOST_NODES) return styles
  const isOwn = (key: 'fill' | 'radius') =>
    theme.node[key] !== DEFAULT_RENDER_THEME.node[key] &&
    theme.node[key] !== GRAPHORA_DARK_THEME.node[key]
  const ownSize = ({
    radius,
    shape
  }: { readonly radius?: unknown; readonly shape?: unknown } = {}) =>
    radius !== undefined || shape !== undefined
  // Whether a rule applies can change at any time, but not the meaning of colors.
  const canSet = (sets: (style: NodeStyleInput | undefined) => boolean) =>
    rules.nodes.some(
      ({ appearance }) =>
        typeof appearance === 'function' || sets(appearance.node)
    )
  let hasColors =
    isOwn('fill') ||
    showsOverview(state) ||
    canSet((style) => style?.fill !== undefined)
  let hasSizes =
    isOwn('radius') ||
    theme.node.shape !== DEFAULT_RENDER_THEME.node.shape ||
    canSet(ownSize)
  let [colored, sized] = [0, 0]
  for (const { attributes } of source.nodes) {
    const own = attributes[GRAPHORA_STYLE_ATTRIBUTE]
    if (!isObject(own)) continue
    if (own.fill !== undefined) colored++
    if (ownSize(own)) sized++
  }
  hasColors ||= colored * 2 > source.nodes.length
  hasSizes ||= sized * 2 > source.nodes.length
  const look = (state.look = readLook(source, state.look))
  if (hasColors && hasSizes) return styles

  const scheme = renderColorScheme(theme)
  const kinds = hasColors ? undefined : look.field
  const growth = hasSizes ? undefined : look.growth
  if (kinds === undefined && !growth?.size) return styles
  const nodes = new Map<string, NodeAppearance>()
  const list = view.nodes.map((node) => {
    const own = styles.nodes.get(node.key)
    if (isGroupViewNode(node.key)) {
      if (own) nodes.set(node.key, own)
      return own
    }
    // A node without a type is gray, or it would look like one of the types.
    const color = kinds && colorOf(kindOf(node, kinds), look.colors, scheme)
    const factor = growth?.get(node.key)
    if (!color && !factor) {
      if (own) nodes.set(node.key, own)
      return own
    }
    let known = look.shared.get(own ?? NO_RULES)
    if (!known) look.shared.set(own ?? NO_RULES, (known = new Map()))
    const key = `${color}|${factor}`
    let shown = known.get(key)
    if (!shown) {
      shown = Object.freeze({
        ...own,
        node: Object.freeze({
          ...(color && { fill: color }),
          ...(factor && { radius: theme.node.radius * factor }),
          ...own?.node
        })
      })
      known.set(key, shown)
    }
    nodes.set(node.key, shown)
    return shown
  })
  return {
    ...styles,
    ofRules: styles,
    nodes,
    evaluated: { ...styles.evaluated, nodes: { byKey: nodes, list } }
  }
}

function readLook(
  source: GraphSnapshot<unknown, unknown>,
  before: AutomaticLook | null
): AutomaticLook {
  const { nodes, edges } = source
  const sample = nodes.slice(0, MOST_SAMPLES)
  const fields = before?.field ? [before.field, ...KIND_FIELDS] : KIND_FIELDS
  let field: string | undefined
  let counts = new Map<unknown, number>()
  for (const name of fields) {
    counts = countKinds(sample, name)
    if (counts.size < (name === before?.field ? 1 : 2)) continue
    field = name
    break
  }
  const isSame = field === before?.field
  const colors = (isSame && before?.colors) || new Map<unknown, number>()
  // The most common kinds get a color first.
  if (field)
    for (const [kind] of [...counts].sort((a, b) => b[1] - a[1]))
      if (!colors.has(kind)) colors.set(kind, colors.size)
  return {
    colors,
    field,
    edges,
    growth:
      before?.edges === edges ? before.growth : countLinks(edges, nodes.length),
    shared: before?.shared ?? new WeakMap<object, Map<string, NodeAppearance>>()
  }
}

/** Empty when the field says nothing about most nodes, or too much. */
function countKinds(
  nodes: readonly GraphNode[],
  field: string
): Map<unknown, number> {
  const counts = new Map<unknown, number>()
  let known = 0
  for (const node of nodes) {
    const kind = kindOf(node, field)
    if (kind === undefined) continue
    known++
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
    if (counts.size > MOST_KINDS) return new Map()
  }
  return known * 2 > nodes.length ? counts : new Map()
}

function kindOf(
  { attributes, data }: Pick<GraphNode, 'attributes' | 'data'>,
  field: string
): string | number | undefined {
  const own = field === 'type' ? attributes.type : undefined
  const value = own ?? (isObject(data) ? data[field] : undefined)
  return (typeof value === 'string' && value !== '') ||
    typeof value === 'number'
    ? value
    : undefined
}

function colorOf(
  kind: unknown,
  places: Map<unknown, number>,
  scheme: 'light' | 'dark'
): string {
  return (
    GROUP_COLORS[scheme][places.get(kind) ?? Infinity] ?? OTHER_COLOR[scheme]
  )
}

/** How much larger than others the nodes with many links are. */
function countLinks(
  edges: readonly GraphEdge[],
  nodeCount: number
): ReadonlyMap<string, number> {
  const links = new Map<string, number>()
  const add = (key: string) => links.set(key, (links.get(key) ?? 0) + 1)
  for (const { sourceKey, targetKey } of edges) {
    add(sourceKey)
    if (targetKey !== sourceKey) add(targetKey)
  }
  // Where all nodes have many links, none of them stands out.
  const average = (2 * edges.length) / Math.max(1, nodeCount)
  let usual = USUAL_LINKS
  while (usual < 1.5 * average) usual *= 2
  const growth = new Map<string, number>()
  for (const [key, count] of links) {
    const factor =
      Math.round(
        Math.min(MOST_GROWTH, Math.sqrt(count / usual)) / GROWTH_STEP
      ) * GROWTH_STEP
    if (factor > 1) growth.set(key, factor)
  }
  return growth
}
