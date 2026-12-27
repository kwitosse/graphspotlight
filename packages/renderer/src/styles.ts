import type {
  GraphAttributes,
  GraphAttributeValue,
  GraphId
} from '@graphspotlight/core'

import {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type DenseEdgeStyle,
  type InteractionRenderState,
  type NodeBadge,
  type RenderArrowStyle,
  type RenderItemKind,
  type ResolvedEdgeStyle,
  type ResolvedLabelStyle,
  type ResolvedNodeStyle,
  type ResolvedTheme
} from './contract.js'

import { isBuiltInNodeShape, isBuiltInEdgeShape } from './node-shapes.js'
import { normalizeLabelInsets } from './label-layout.js'

import { warnOnce } from './color-warning.js'
import { parseOpaqueColor } from './opaque-color.js'
import { normalizeNodeBadges } from './node-decorations.js'
import { normalizeLabelFit } from './fitted-nodes.js'
import { normalizeStrokeDash, normalizeEdgeMarker } from './edge-decorations.js'

/**
 * The attribute key for the style of a single node or edge, as in `attributes:
 * { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#f00' } }`.
 */
export const GRAPHORA_STYLE_ATTRIBUTE = 'graphora:style'

export type NodeStyleInput = Partial<ResolvedNodeStyle>

export interface EdgeStyleInput extends Partial<
  Omit<ResolvedEdgeStyle, 'arrow' | 'startMarker' | 'endMarker'>
> {
  readonly arrow?: Partial<RenderArrowStyle>
  readonly startMarker?: Partial<
    import('./contract.js').ResolvedEdgeMarkerStyle
  >
  readonly endMarker?: Partial<import('./contract.js').ResolvedEdgeMarkerStyle>
}

export type LabelStyleInput = Partial<ResolvedLabelStyle>

export interface RenderThemeInput {
  readonly backgroundColor?: string
  /** Use a straight centerline for odd bundles of unrouted parallel edges. Default `offset`. */
  readonly parallelEdges?: ResolvedTheme['parallelEdges']
  readonly node?: NodeStyleInput
  readonly edge?: EdgeStyleInput
  readonly label?: LabelStyleInput
  /** Labels on edges. Fields you omit follow `label`, then the defaults. */
  readonly edgeLabel?: LabelStyleInput
  /**
   * Fades edges and shrinks their arrows step by step in graphs with more than
   * 150 edges. `false` turns this off. An `edge.opacity` or `edge.arrow.size`
   * of your own turns off that part.
   */
  readonly denseEdge?: Partial<DenseEdgeStyle> | false
  /**
   * The marker on pinned nodes, by default a small pin at the top left. Fields
   * that you leave out keep their default. `false` draws none.
   */
  readonly pin?: NodeBadge | false
}

export interface InteractionItemStyleInput {
  readonly node?: NodeStyleInput
  readonly edge?: EdgeStyleInput
  readonly label?: LabelStyleInput
}

export interface InteractionStyleInput {
  readonly dimmed?: InteractionItemStyleInput
  readonly highlight?: InteractionItemStyleInput
  readonly hover?: InteractionItemStyleInput
  readonly focus?: InteractionItemStyleInput
  readonly selection?: InteractionItemStyleInput
  readonly drag?: InteractionItemStyleInput
}

/** Use the built-in interaction defaults as a base, or only the supplied overlays. `replace` keeps the built-in focus style until you supply your own. */
export type InteractionStyleMode = 'merge' | 'replace'

export interface ResolvedInteractionStyleSet {
  readonly dimmed: InteractionItemStyleInput
  readonly highlight: InteractionItemStyleInput
  readonly hover: InteractionItemStyleInput
  readonly focus: InteractionItemStyleInput
  readonly selection: InteractionItemStyleInput
  readonly drag: InteractionItemStyleInput
}

export interface InteractionRenderStateInput {
  readonly hoveredNodeId?: GraphId | null
  readonly hoveredEdgeId?: GraphId | null
  readonly selectedNodeIds?: readonly GraphId[]
  readonly selectedEdgeIds?: readonly GraphId[]
  readonly focusedNodeId?: GraphId | null
  readonly focusedEdgeId?: GraphId | null
  readonly highlightedNodeIds?: readonly GraphId[]
  readonly highlightedEdgeIds?: readonly GraphId[]
  readonly draggingNodeId?: GraphId | null
}

export interface ResolveNodeStyleInput {
  readonly id: GraphId
  readonly theme?: ResolvedTheme
  readonly attributes?: Readonly<GraphAttributes>
  /** Rule-derived base appearance, below item attributes and explicit style. */
  readonly baseStyle?: NodeStyleInput
  readonly style?: NodeStyleInput
  readonly interaction?: InteractionRenderState
  readonly interactionStyles?: ResolvedInteractionStyleSet
}

export interface ResolveEdgeStyleInput {
  readonly id: GraphId
  readonly theme?: ResolvedTheme
  readonly attributes?: Readonly<GraphAttributes>
  /** Rule-derived base appearance, below item attributes and explicit style. */
  readonly baseStyle?: EdgeStyleInput
  readonly style?: EdgeStyleInput
  readonly interaction?: InteractionRenderState
  readonly interactionStyles?: ResolvedInteractionStyleSet
  /** Number of edges in the drawing, for `denseEdge` of the theme. */
  readonly edgeCount?: number
}

export interface ResolveLabelStyleInput {
  readonly ownerType: RenderItemKind
  readonly ownerId: GraphId
  readonly theme?: ResolvedTheme
  readonly attributes?: Readonly<GraphAttributes>
  /** Rule-derived base appearance, below item attributes and explicit style. */
  readonly baseStyle?: LabelStyleInput
  readonly style?: LabelStyleInput
  readonly interaction?: InteractionRenderState
  readonly interactionStyles?: ResolvedInteractionStyleSet
}

// Identity is only a proof for label records constructed and frozen here.
const ownedLabelStyles = new WeakSet<object>([
  DEFAULT_RENDER_THEME.label,
  DEFAULT_RENDER_THEME.edgeLabel!
])
const labelStyleMerges = new WeakMap<
  ResolvedLabelStyle,
  WeakMap<LabelStyleInput, ResolvedLabelStyle>
>()

/**
 * Lets later merges with a plain label style be reused. Only for objects made
 * by this SDK, because others could have getters.
 *
 * @hidden
 */
export function rememberLabelTokens<T extends LabelStyleInput>(tokens: T): T {
  if (
    Object.values(tokens).every(
      (value) =>
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        (typeof value === 'number' && Number.isFinite(value))
    )
  ) {
    Object.freeze(tokens)
    ownedLabelStyles.add(tokens)
  }
  return tokens
}

/**
 * Overlays whose stroke width is a built-in default. It is a minimum there, so
 * that a line which is wide because of its data does not shrink when active.
 */
const minimumWidthOverlays = new WeakSet<object>()

function withMinimumWidth<T extends object | undefined>(overlay: T): T {
  if (overlay !== undefined) minimumWidthOverlays.add(overlay)
  return overlay
}

/** The width that an overlay paints on an item with its own width. */
function overlayWidth(
  overlay: { readonly strokeWidth?: number } | undefined,
  own: number,
  painted: number
): number {
  return overlay?.strokeWidth !== undefined && minimumWidthOverlays.has(overlay)
    ? Math.max(own, painted)
    : painted
}

interface InteractionColors {
  readonly highlight: string
  readonly focus: string
  readonly selection: string
  readonly dimmedLabel: string
  readonly activeLabel: string
}

function interactionPalette(
  colors: InteractionColors
): ResolvedInteractionStyleSet {
  const active = (stroke: string, haloWidth: number) => ({
    node: { stroke, strokeWidth: 3, haloWidth },
    edge: { stroke, strokeWidth: 2.5, haloWidth: haloWidth - 1 }
  })
  const bold = rememberLabelTokens({ fontWeight: '600' })
  const styles = deepFreeze<ResolvedInteractionStyleSet>({
    dimmed: {
      node: { opacity: 0.3 },
      edge: { opacity: 0.26 },
      label: rememberLabelTokens({ fill: colors.dimmedLabel })
    },
    highlight: {
      node: { stroke: colors.highlight, strokeWidth: 2, opacity: 1 },
      edge: { stroke: colors.highlight, strokeWidth: 2.25, opacity: 1 },
      label: rememberLabelTokens({
        fill: colors.activeLabel,
        fontWeight: '600'
      })
    },
    hover: {
      node: { stroke: colors.highlight, strokeWidth: 2, haloWidth: 5 },
      edge: { stroke: colors.highlight, strokeWidth: 2, haloWidth: 3 }
    },
    // These keep the color of the label, which can lie inside a dark node.
    focus: { ...active(colors.focus, 6), label: bold },
    selection: { ...active(colors.selection, 4), label: bold },
    drag: {
      node: { stroke: colors.highlight, strokeWidth: 2, haloWidth: 8 }
    }
  })
  for (const { node, edge } of Object.values(styles)) {
    withMinimumWidth(node)
    withMinimumWidth(edge)
  }
  return styles
}

const DEFAULT_INTERACTION_STYLES = interactionPalette({
  highlight: '#1d3fc4',
  focus: '#9a3412',
  selection: '#6d28d9',
  dimmedLabel: '#667287',
  activeLabel: '#0f172a'
})

let darkInteractionStyles: ResolvedInteractionStyleSet | undefined

export type RenderColorScheme = 'light' | 'dark'

/** Built-in interaction colors that stay readable on the background. */
function defaultInteractionStyles(
  scheme: RenderColorScheme
): ResolvedInteractionStyleSet {
  if (scheme !== 'dark') return DEFAULT_INTERACTION_STYLES
  return (darkInteractionStyles ??= interactionPalette({
    highlight: '#b9c7ff',
    focus: '#fbbf24',
    selection: '#d8b4fe',
    dimmedLabel: '#7a879c',
    activeLabel: '#ffffff'
  }))
}

/**
 * Whether a theme is light or dark, judged by its background. A see-through
 * background says nothing, but the label color on it does.
 */
export function renderColorScheme(
  theme: Pick<ResolvedTheme, 'backgroundColor' | 'label'>
): RenderColorScheme {
  return backgroundLightness(theme) < 0.45 ? 'dark' : 'light'
}

function lightness(color: string): number | null {
  const rgb = parseOpaqueColor(color)
  return rgb && (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) / 255
}

function backgroundLightness(
  theme: Pick<ResolvedTheme, 'backgroundColor' | 'label'>
): number {
  return (
    lightness(theme.backgroundColor) ??
    ((lightness(theme.label.fill) ?? 0) > 0.6 ? 0 : 1)
  )
}

/** Fills closer than this to the background need an outline to be seen. */
const MIN_FILL_DIFFERENCE = 0.2

/**
 * The default outline has the color of the background. A node with its own pale
 * fill would disappear with it, so that node gets the edge color instead.
 */
function visibleStroke(fill: string, theme: ResolvedTheme): string {
  const value = lightness(fill)
  return value !== null &&
    Math.abs(value - backgroundLightness(theme)) >= MIN_FILL_DIFFERENCE
    ? theme.node.stroke
    : theme.edge.stroke
}

interface InteractionMembership {
  readonly selectedNodeIds: ReadonlySet<GraphId>
  readonly selectedEdgeIds: ReadonlySet<GraphId>
  readonly highlightedNodeIds: ReadonlySet<GraphId>
  readonly highlightedEdgeIds: ReadonlySet<GraphId>
}

const interactionMembershipCache = new WeakMap<
  InteractionRenderState,
  InteractionMembership
>()

export function resolveRenderTheme(input?: RenderThemeInput): ResolvedTheme {
  if (typeof input === 'string')
    warnOnce(
      `ignores the theme ${JSON.stringify(input)}. Pass an object such as GRAPHORA_DARK_THEME from @graphspotlight/renderer.`
    )
  const backgroundColor =
    typeof input?.backgroundColor === 'string'
      ? input.backgroundColor
      : DEFAULT_RENDER_THEME.backgroundColor
  const edge = mergeEdgeStyle(DEFAULT_RENDER_THEME.edge, input?.edge)
  const denseEdge = resolveDenseEdge(input, edge)
  const label = mergeLabelStyle(DEFAULT_RENDER_THEME.label, input?.label)
  return deepFreeze({
    backgroundColor,
    ...(denseEdge && { denseEdge }),
    pin: resolvePin(input?.pin, label.fill),
    ...(input?.parallelEdges === 'symmetric' ||
    input?.parallelEdges === 'offset'
      ? { parallelEdges: input.parallelEdges }
      : {}),
    node: mergeNodeStyle(
      { ...DEFAULT_RENDER_THEME.node, stroke: backgroundColor },
      input?.node
    ),
    edge,
    label: rememberLabelTokens(label),
    edgeLabel: rememberLabelTokens(
      mergeLabelStyle(
        mergeLabelStyle(DEFAULT_RENDER_THEME.edgeLabel!, input?.label),
        input?.edgeLabel
      )
    )
  })
}

function resolvePin(
  input: RenderThemeInput['pin'],
  color: string
): NodeBadge | false {
  if (input === false) return false
  const own = input ? normalizeNodeBadges([input])?.[0] : undefined
  // The color of the labels stands out from the background in every theme.
  return { ...(DEFAULT_RENDER_THEME.pin || {}), color, ...own }
}

/** Complete themes repeat the default edge style, which is no choice. */
function resolveDenseEdge(
  input: RenderThemeInput | undefined,
  edge: ResolvedEdgeStyle
): DenseEdgeStyle | undefined {
  const { denseEdge: wanted, edge: own } = input ?? {}
  if (wanted === false) return undefined
  const base = DEFAULT_RENDER_THEME
  const dense = (
    key: keyof DenseEdgeStyle,
    chosen: number | undefined,
    normal: number,
    unchanged: number
  ) =>
    chosen === undefined || (wanted !== undefined && chosen === normal)
      ? Math.min(
          unchanged,
          numberProp(wanted, key)[key] ?? base.denseEdge![key]
        )
      : unchanged
  return {
    opacity: dense('opacity', own?.opacity, base.edge.opacity, edge.opacity),
    arrowSize: dense(
      'arrowSize',
      own?.arrow?.size,
      base.edge.arrow.size,
      edge.arrow.size
    )
  }
}

/** Up to this many edges nothing changes. */
const DENSE_EDGES_FROM = 150
const DENSE_EDGES_FULL = 4000
// Few steps, so that adding an edge rarely restyles the others.
const DENSE_EDGE_STEPS = 8
const denseEdgeStyles = new WeakMap<ResolvedTheme, ResolvedEdgeStyle[]>()

/** How far the default edges of a drawing give way, in steps from zero. */
export function denseEdgeStep(edgeCount: number): number {
  if (!(edgeCount > DENSE_EDGES_FROM)) return 0
  const share =
    Math.log(edgeCount / DENSE_EDGES_FROM) /
    Math.log(DENSE_EDGES_FULL / DENSE_EDGES_FROM)
  return Math.min(DENSE_EDGE_STEPS, Math.ceil(share * DENSE_EDGE_STEPS))
}

function denseEdgeTheme(
  theme: ResolvedTheme,
  edgeCount: number
): ResolvedEdgeStyle {
  const step = denseEdgeStep(edgeCount)
  if (step === 0 || theme.denseEdge === undefined) return theme.edge
  let styles = denseEdgeStyles.get(theme)
  if (styles === undefined) denseEdgeStyles.set(theme, (styles = []))
  if (styles[step] === undefined) {
    const { edge, denseEdge } = theme
    // Most of the change comes early, where edges begin to pile up.
    const share = Math.sqrt(step / DENSE_EDGE_STEPS)
    const between = (from: number, to: number) => from + (to - from) * share
    styles[step] = deepFreeze({
      ...edge,
      opacity: between(edge.opacity, denseEdge.opacity),
      arrow: {
        ...edge.arrow,
        size: between(edge.arrow.size, denseEdge.arrowSize)
      }
    })
  }
  return styles[step]
}

/** Opacity of dimmed edges, relative to the others in a dense graph. */
const DIMMED_DENSE_SHARE = 0.4

const EDGE_EMPHASIS = [
  'stroke',
  'strokeWidth',
  'opacity',
  'strokeDash',
  'haloWidth',
  'arrow',
  'startMarker',
  'endMarker'
] as const

function emphasizesEdge(style: object | undefined): boolean {
  return (
    style !== undefined &&
    EDGE_EMPHASIS.some((key) => (style as EdgeStyleInput)[key] !== undefined)
  )
}

export function resolveInteractionStyles(
  input?: InteractionStyleInput,
  mode: InteractionStyleMode = 'merge',
  /** Background that the built-in colors have to suit. */
  scheme: RenderColorScheme = 'light'
): ResolvedInteractionStyleSet {
  if (mode !== 'merge' && mode !== 'replace')
    throw new TypeError('Interaction style mode must be merge or replace.')
  const defaults = defaultInteractionStyles(scheme)
  const base = mode === 'merge' ? defaults : undefined
  return deepFreeze({
    dimmed: mergeInteractionItemStyle(base?.dimmed, input?.dimmed),
    highlight: mergeInteractionItemStyle(base?.highlight, input?.highlight),
    hover: mergeInteractionItemStyle(base?.hover, input?.hover),
    // Without any focus style, keyboard users cannot see where they are.
    focus: mergeInteractionItemStyle(
      base?.focus ?? (input?.focus === undefined ? defaults.focus : undefined),
      input?.focus
    ),
    selection: mergeInteractionItemStyle(base?.selection, input?.selection),
    drag: mergeInteractionItemStyle(base?.drag, input?.drag)
  })
}

export function mergeInteractionRenderState(
  input?: InteractionRenderStateInput
): InteractionRenderState {
  return Object.freeze({
    hoveredNodeId:
      input?.hoveredNodeId === undefined
        ? DEFAULT_INTERACTION_RENDER_STATE.hoveredNodeId
        : input.hoveredNodeId,
    hoveredEdgeId:
      input?.hoveredEdgeId === undefined
        ? DEFAULT_INTERACTION_RENDER_STATE.hoveredEdgeId
        : input.hoveredEdgeId,
    selectedNodeIds: Object.freeze([...(input?.selectedNodeIds ?? [])]),
    selectedEdgeIds: Object.freeze([...(input?.selectedEdgeIds ?? [])]),
    focusedNodeId:
      input?.focusedNodeId === undefined
        ? DEFAULT_INTERACTION_RENDER_STATE.focusedNodeId
        : input.focusedNodeId,
    focusedEdgeId:
      input?.focusedEdgeId === undefined
        ? DEFAULT_INTERACTION_RENDER_STATE.focusedEdgeId
        : input.focusedEdgeId,
    highlightedNodeIds: Object.freeze([...(input?.highlightedNodeIds ?? [])]),
    highlightedEdgeIds: Object.freeze([...(input?.highlightedEdgeIds ?? [])]),
    draggingNodeId:
      input?.draggingNodeId === undefined
        ? DEFAULT_INTERACTION_RENDER_STATE.draggingNodeId
        : input.draggingNodeId
  })
}

export function resolveNodeStyle(
  input: ResolveNodeStyleInput
): ResolvedNodeStyle {
  const theme = input.theme ?? DEFAULT_RENDER_THEME
  const overlays = nodeInteractionOverlays(input)
  const attribute: NodeStyleInput | undefined = styleAttributeObject(
    input.attributes
  )
  const memo = styleMemoEntry(nodeStyleMemo, [
    theme,
    input.baseStyle,
    attribute,
    input.style,
    ...overlays
  ])
  if (memo?.value !== undefined) return memo.value as ResolvedNodeStyle
  let style = mergeNodeStyle(
    input.baseStyle === undefined
      ? theme.node
      : mergeNodeStyle(theme.node, input.baseStyle),
    attribute
  )
  if (input.style !== undefined) style = mergeNodeStyle(style, input.style)
  if (
    theme.node.stroke === theme.backgroundColor &&
    input.baseStyle?.stroke === undefined &&
    attribute?.stroke === undefined &&
    input.style?.stroke === undefined
  )
    style = { ...style, stroke: visibleStroke(style.fill, theme) }

  const shape = style.shape
  const own = style.strokeWidth
  for (const overlay of overlays) {
    if (overlay === undefined) continue
    const next = mergeNodeStyle(style, overlay)
    style = {
      ...next,
      shape,
      strokeWidth: overlayWidth(overlay, own, next.strokeWidth)
    }
  }

  const resolved = Object.freeze(style)
  if (memo !== undefined) memo.value = resolved
  return resolved
}

const MAX_DEFAULT_ARROW_SIZE = 24

/** Arrows of a default size stay clearly wider than their line. */
function arrowSizeFor(strokeWidth: number): number {
  return Math.min(MAX_DEFAULT_ARROW_SIZE, strokeWidth * 3)
}

export function resolveEdgeStyle(
  input: ResolveEdgeStyleInput
): ResolvedEdgeStyle {
  const theme = input.theme ?? DEFAULT_RENDER_THEME
  const overlays = edgeInteractionOverlays(input)
  const attribute = styleAttributeObject(input.attributes)
  const [dimmed, ...active] = overlays
  let base = theme.edge
  if (
    input.edgeCount !== undefined &&
    input.edgeCount > DENSE_EDGES_FROM &&
    active.every((overlay) => overlay === undefined) &&
    !emphasizesEdge(input.baseStyle) &&
    !emphasizesEdge(attribute) &&
    !emphasizesEdge(input.style)
  )
    base = denseEdgeTheme(theme, input.edgeCount)
  const memo = styleMemoEntry(edgeStyleMemo, [
    base,
    input.baseStyle,
    attribute,
    input.style,
    ...overlays
  ])
  if (memo?.value !== undefined) return memo.value as ResolvedEdgeStyle
  const ownStyle = edgeStyleFromAttributes(input.attributes)
  let style = mergeEdgeStyle(
    input.baseStyle === undefined
      ? base
      : mergeEdgeStyle(base, input.baseStyle),
    ownStyle
  )
  if (input.style !== undefined) style = mergeEdgeStyle(style, input.style)
  if (
    theme.edge.arrow.size === DEFAULT_RENDER_THEME.edge.arrow.size &&
    [input.baseStyle, ownStyle, input.style].every(
      (chosen) => chosen?.arrow?.size === undefined
    )
  )
    style = {
      ...style,
      arrow: {
        ...style.arrow,
        size: Math.max(style.arrow.size, arrowSizeFor(style.strokeWidth))
      }
    }

  const shape = style.shape
  const { curved, cornerRadius } = style
  const own = style.strokeWidth
  for (const overlay of overlays) {
    if (overlay === undefined) continue
    const next = mergeEdgeStyle(style, overlay)
    style = {
      ...next,
      shape,
      curved,
      cornerRadius,
      strokeWidth: overlayWidth(overlay, own, next.strokeWidth)
    }
  }
  // Faded edges have to stay behind the ones that are thin only by number.
  if (base !== theme.edge && dimmed?.opacity !== undefined)
    style = {
      ...style,
      opacity: Math.min(style.opacity, base.opacity * DIMMED_DENSE_SHARE)
    }

  Object.freeze(style.arrow)
  const resolved = Object.freeze(style)
  if (memo !== undefined) memo.value = resolved
  return resolved
}

// Immutable style inputs can reuse the previous frozen result by reference.
interface StyleMemoEntry {
  readonly next: WeakMap<object, StyleMemoEntry>
  value?: object
}

const ABSENT_STYLE_INPUT = Object.freeze({})
const nodeStyleMemo: StyleMemoEntry = { next: new WeakMap() }
const edgeStyleMemo: StyleMemoEntry = { next: new WeakMap() }
const deeplyFrozenStyleInputs = new WeakSet<object>()

function styleMemoEntry(
  root: StyleMemoEntry,
  keys: readonly (object | undefined)[]
): StyleMemoEntry | undefined {
  let entry = root
  for (const candidate of keys) {
    const key = candidate ?? ABSENT_STYLE_INPUT
    if (!isDeeplyFrozenData(key)) return undefined
    let child = entry.next.get(key)
    if (child === undefined) {
      child = { next: new WeakMap() }
      entry.next.set(key, child)
    }
    entry = child
  }
  return entry
}

function isDeeplyFrozenData(value: object): boolean {
  if (deeplyFrozenStyleInputs.has(value)) return true
  if (!Object.isFrozen(value)) return false
  for (const descriptor of Object.values(
    Object.getOwnPropertyDescriptors(value)
  )) {
    if (!('value' in descriptor)) return false
    const nested: unknown = descriptor.value
    if (
      typeof nested === 'object' &&
      nested !== null &&
      !isDeeplyFrozenData(nested)
    )
      return false
    if (typeof nested === 'function') return false
  }
  deeplyFrozenStyleInputs.add(value)
  return true
}

function mergeRenderLabelStyle(
  base: ResolvedLabelStyle,
  input: LabelStyleInput | undefined
): ResolvedLabelStyle {
  if (
    !ownedLabelStyles.has(base) ||
    (input !== undefined && !ownedLabelStyles.has(input))
  )
    return mergeLabelStyle(base, input)
  if (input === undefined) return base

  let byOverlay = labelStyleMerges.get(base)
  if (byOverlay === undefined) {
    byOverlay = new WeakMap()
    labelStyleMerges.set(base, byOverlay)
  }
  let resolved = byOverlay.get(input)
  if (resolved === undefined) {
    resolved = Object.freeze(mergeLabelStyle(base, input))
    ownedLabelStyles.add(resolved)
    byOverlay.set(input, resolved)
  }
  return resolved
}

export function resolveLabelStyle(
  input: ResolveLabelStyleInput
): ResolvedLabelStyle {
  const theme = input.theme ?? DEFAULT_RENDER_THEME
  let style = mergeRenderLabelStyle(
    input.ownerType === 'edge' ? (theme.edgeLabel ?? theme.label) : theme.label,
    input.baseStyle
  )
  const attribute = styleAttributeObject(input.attributes)?.label
  style = mergeRenderLabelStyle(
    style,
    isRecord(attribute) ? attribute : undefined
  )
  style = mergeRenderLabelStyle(style, input.style)
  const visible = style.visible

  for (const overlay of labelInteractionOverlays(input)) {
    style = mergeRenderLabelStyle(style, overlay)
  }

  if (!visible && style.visible)
    return Object.freeze({ ...style, visible: false })
  return ownedLabelStyles.has(style) ? style : Object.freeze(style)
}

function mergeInteractionItemStyle(
  base: InteractionItemStyleInput | undefined,
  input?: InteractionItemStyleInput
): InteractionItemStyleInput {
  const node = mergeOptionalNodeStyle(base?.node, input?.node)
  const edge = mergeOptionalEdgeStyle(base?.edge, input?.edge)
  return {
    node:
      input?.node?.strokeWidth === undefined ? withMinimumWidth(node) : node,
    edge:
      input?.edge?.strokeWidth === undefined ? withMinimumWidth(edge) : edge,
    label: mergeOptionalLabelStyle(base?.label, input?.label)
  }
}

function nonemptyOverlay<T extends object>(overlay: T): T | undefined {
  return Object.keys(overlay).length === 0 ? undefined : overlay
}

function mergeOptionalNodeStyle(
  base?: NodeStyleInput,
  input?: NodeStyleInput
): NodeStyleInput | undefined {
  if (base === undefined && input === undefined) {
    return undefined
  }

  return nonemptyOverlay(mergeNodeStyle(base ?? {}, input))
}

function mergeOptionalEdgeStyle(
  base?: EdgeStyleInput,
  input?: EdgeStyleInput
): EdgeStyleInput | undefined {
  if (base === undefined && input === undefined) {
    return undefined
  }

  // Legacy arrows are partial overrides. Endpoint markers, in contrast,
  // already carry their resolved geometry even when authored as {}.
  const { arrow, ...edge } = mergeEdgeStyle(base ?? {}, input)
  const arrowOverlay = arrow && nonemptyOverlay(arrow)
  return nonemptyOverlay(arrowOverlay ? { ...edge, arrow: arrowOverlay } : edge)
}

function mergeOptionalLabelStyle(
  base?: LabelStyleInput,
  input?: LabelStyleInput
): LabelStyleInput | undefined {
  if (base === undefined && input === undefined) {
    return undefined
  }

  const { backgroundInsets, ...style } = mergeLabelStyle(base ?? {}, input)
  const insets = backgroundInsets && nonemptyOverlay(backgroundInsets)
  const label = nonemptyOverlay(
    insets ? { ...style, backgroundInsets: insets } : style
  )
  return label === undefined ? undefined : rememberLabelTokens(label)
}

// These run once per styled node and edge of a graph, so they fill one result
// instead of spreading a small object for every property.
function mergeNodeStyle<TBase extends NodeStyleInput>(
  base: TBase,
  input?: NodeStyleInput
): TBase & NodeStyleInput {
  const result: Mutable<NodeStyleInput> = { ...base }
  if (input !== undefined) {
    if (input.shape !== undefined)
      result.shape = isBuiltInNodeShape(input.shape) ? input.shape : 'circle'
    assignString(result, input, 'fill')
    assignString(result, input, 'stroke')
    assignSize(result, input, 'strokeWidth')
    assignSize(result, input, 'radius')
    assignSize(result, input, 'minSize')
    assignSize(result, input, 'haloWidth')
    assignNumber(result, input, 'opacity')
    assignBoolean(result, input, 'visible')
    assignString(result, input, 'icon')
    assignString(result, input, 'iconColor')
    assignString(result, input, 'image')
    if (input.imageFit === 'cover' || input.imageFit === 'contain')
      result.imageFit = input.imageFit
    const badges =
      input.badges === undefined ? undefined : normalizeNodeBadges(input.badges)
    if (badges) result.badges = badges
    const fitLabel =
      input.fitLabel === undefined
        ? undefined
        : normalizeLabelFit(input.fitLabel)
    if (fitLabel !== undefined) result.fitLabel = fitLabel
  }
  return result as TBase & NodeStyleInput
}

function mergeEdgeStyle<TBase extends EdgeStyleInput>(
  base: TBase,
  input?: EdgeStyleInput
): TBase & EdgeStyleInput {
  const result: Mutable<EdgeStyleInput> = { ...base }
  const dash =
    input?.strokeDash === undefined ? base.strokeDash : input.strokeDash
  if (dash !== undefined) result.strokeDash = normalizeStrokeDash(dash)
  const offset =
    input?.strokeDashOffset === undefined
      ? base.strokeDashOffset
      : input.strokeDashOffset
  if (offset !== undefined) result.strokeDashOffset = finiteDashOffset(offset)
  for (const marker of ['startMarker', 'endMarker'] as const)
    if (input?.[marker] !== undefined || base[marker] !== undefined)
      result[marker] = normalizeEdgeMarker(
        input?.[marker] === undefined ? {} : input[marker],
        base[marker]
      )
  const arrow: Mutable<NonNullable<EdgeStyleInput['arrow']>> = { ...base.arrow }
  if (input !== undefined) {
    assignString(result, input, 'stroke')
    assignSize(result, input, 'haloWidth')
    assignSize(result, input, 'cornerRadius')
    assignSize(result, input, 'strokeWidth')
    assignNumber(result, input, 'opacity')
    assignBoolean(result, input, 'visible')
    if (input.shape !== undefined || typeof input.curved === 'boolean')
      Object.assign(result, edgeShapeProps(input))
    if (input.arrow) {
      assignBoolean(arrow, input.arrow, 'end')
      assignSize(arrow, input.arrow, 'size')
    }
  }
  result.arrow = arrow
  return result as TBase & EdgeStyleInput
}

function mergeLabelStyle<TBase extends LabelStyleInput>(
  base: TBase,
  input?: LabelStyleInput
): TBase & LabelStyleInput {
  const insets = input?.backgroundInsets
  return {
    ...base,
    ...stringProp(input, 'fill'),
    ...stringProp(input, 'fontFamily'),
    ...numberProp(input, 'fontSize'),
    ...stringProp(input, 'fontWeight'),
    ...numberProp(input, 'priority'),
    ...numberProp(input, 'maxWidth'),
    ...numberProp(input, 'maxLines'),
    ...numberProp(input, 'lineHeight'),
    ...numberProp(input, 'backgroundPadding'),
    ...(insets === undefined
      ? {}
      : {
          backgroundInsets: normalizeLabelInsets({
            ...base.backgroundInsets,
            ...normalizeLabelInsets(insets)
          })
        }),
    ...numberProp(input, 'backgroundStrokeWidth'),
    ...stringProp(input, 'ellipsis'),
    ...stringProp(input, 'backgroundStroke'),
    ...stringProp(input, 'backgroundFill'),
    ...(input?.rotation === 'along-edge' || input?.rotation === 'none'
      ? { rotation: input.rotation }
      : {}),
    ...(input?.placement === 'inside' ||
    input?.placement === 'below' ||
    input?.placement === 'outside'
      ? { placement: input.placement }
      : {}),
    ...(input?.pathLabelOverlap === 'allow' ||
    input?.pathLabelOverlap === 'avoid'
      ? { pathLabelOverlap: input.pathLabelOverlap }
      : {}),
    ...(typeof input?.backgroundStrokeWidth === 'number' &&
    Number.isFinite(input.backgroundStrokeWidth) &&
    input.backgroundStrokeWidth >= 0
      ? { backgroundStrokeWidth: input.backgroundStrokeWidth }
      : {}),
    ...(input?.direction === 'ltr' || input?.direction === 'rtl'
      ? { direction: input.direction }
      : {}),
    ...booleanProp(input, 'visible')
  }
}

function finiteDashOffset(value: number): number {
  if (!Number.isFinite(value))
    throw new RangeError('strokeDashOffset must be finite.')
  return value
}

function edgeStyleFromAttributes(
  attributes: Readonly<GraphAttributes> | undefined
): EdgeStyleInput | undefined {
  const value: EdgeStyleInput | undefined = styleAttributeObject(attributes)
  // A marker authored as an attribute is complete on its own. It takes missing
  // fields from the defaults, not from the theme's marker.
  return value?.startMarker === undefined && value?.endMarker === undefined
    ? value
    : mergeEdgeStyle({}, value)
}

function styleAttributeObject(
  attributes: Readonly<GraphAttributes> | undefined
): Record<string, GraphAttributeValue> | undefined {
  const value = attributes?.[GRAPHORA_STYLE_ATTRIBUTE]

  return isRecord(value) ? value : undefined
}

function nodeInteractionOverlays(
  input: ResolveNodeStyleInput
): readonly (NodeStyleInput | undefined)[] {
  const interaction = input.interaction ?? DEFAULT_INTERACTION_RENDER_STATE
  const styles = input.interactionStyles ?? DEFAULT_INTERACTION_STYLES
  const hasHighlight = hasProgrammaticHighlight(interaction)
  const membership = interactionMembership(interaction)
  const highlighted = includesInteractionId(
    interaction.highlightedNodeIds,
    membership?.highlightedNodeIds,
    input.id
  )
  const selected = includesInteractionId(
    interaction.selectedNodeIds,
    membership?.selectedNodeIds,
    input.id
  )

  return [
    hasHighlight &&
    !highlighted &&
    interaction.hoveredNodeId !== input.id &&
    interaction.focusedNodeId !== input.id &&
    !selected &&
    interaction.draggingNodeId !== input.id
      ? styles.dimmed.node
      : undefined,
    highlighted ? styles.highlight.node : undefined,
    interaction.hoveredNodeId === input.id ? styles.hover.node : undefined,
    selected ? styles.selection.node : undefined,
    interaction.focusedNodeId === input.id
      ? focusOverlay(styles.focus.node, selected && styles.selection.node)
      : undefined,
    interaction.draggingNodeId === input.id ? styles.drag.node : undefined
  ]
}

function edgeInteractionOverlays(
  input: ResolveEdgeStyleInput
): readonly (EdgeStyleInput | undefined)[] {
  const interaction = input.interaction ?? DEFAULT_INTERACTION_RENDER_STATE
  const styles = input.interactionStyles ?? DEFAULT_INTERACTION_STYLES
  const hasHighlight = hasProgrammaticHighlight(interaction)
  const membership = interactionMembership(interaction)
  const highlighted = includesInteractionId(
    interaction.highlightedEdgeIds,
    membership?.highlightedEdgeIds,
    input.id
  )
  const selected = includesInteractionId(
    interaction.selectedEdgeIds,
    membership?.selectedEdgeIds,
    input.id
  )

  return [
    hasHighlight &&
    !highlighted &&
    interaction.hoveredEdgeId !== input.id &&
    interaction.focusedEdgeId !== input.id &&
    !selected
      ? styles.dimmed.edge
      : undefined,
    highlighted ? styles.highlight.edge : undefined,
    interaction.hoveredEdgeId === input.id ? styles.hover.edge : undefined,
    selected ? styles.selection.edge : undefined,
    interaction.focusedEdgeId === input.id
      ? focusOverlay(styles.focus.edge, selected && styles.selection.edge)
      : undefined
  ]
}

/**
 * Focus wins over selection, so keyboard users always see where they are. The
 * stroke of a selected item grows by the selection stroke, so they also see
 * that Space selected it.
 */
function focusOverlay<Style extends { readonly strokeWidth?: number }>(
  focus: Style | undefined,
  selection: Style | false | undefined
): Style | undefined {
  if (!selection || !focus?.strokeWidth || !selection.strokeWidth) return focus
  const both = {
    ...focus,
    strokeWidth: focus.strokeWidth + selection.strokeWidth
  }
  return minimumWidthOverlays.has(focus) && minimumWidthOverlays.has(selection)
    ? withMinimumWidth(both)
    : both
}

function labelInteractionOverlays(
  input: ResolveLabelStyleInput
): readonly (LabelStyleInput | undefined)[] {
  const interaction = input.interaction ?? DEFAULT_INTERACTION_RENDER_STATE
  const styles = input.interactionStyles ?? DEFAULT_INTERACTION_STYLES
  const hasHighlight = hasProgrammaticHighlight(interaction)
  const membership = interactionMembership(interaction)

  if (input.ownerType === 'node') {
    const highlighted = includesInteractionId(
      interaction.highlightedNodeIds,
      membership?.highlightedNodeIds,
      input.ownerId
    )
    const selected = includesInteractionId(
      interaction.selectedNodeIds,
      membership?.selectedNodeIds,
      input.ownerId
    )

    return [
      hasHighlight &&
      !highlighted &&
      interaction.hoveredNodeId !== input.ownerId &&
      interaction.focusedNodeId !== input.ownerId &&
      !selected &&
      interaction.draggingNodeId !== input.ownerId
        ? styles.dimmed.label
        : undefined,
      highlighted ? styles.highlight.label : undefined,
      interaction.hoveredNodeId === input.ownerId
        ? styles.hover.label
        : undefined,
      interaction.focusedNodeId === input.ownerId
        ? styles.focus.label
        : undefined,
      selected ? styles.selection.label : undefined,
      interaction.draggingNodeId === input.ownerId
        ? styles.drag.label
        : undefined
    ]
  }

  const highlighted = includesInteractionId(
    interaction.highlightedEdgeIds,
    membership?.highlightedEdgeIds,
    input.ownerId
  )
  const selected = includesInteractionId(
    interaction.selectedEdgeIds,
    membership?.selectedEdgeIds,
    input.ownerId
  )

  return [
    hasHighlight &&
    !highlighted &&
    interaction.hoveredEdgeId !== input.ownerId &&
    interaction.focusedEdgeId !== input.ownerId &&
    !selected
      ? styles.dimmed.label
      : undefined,
    highlighted ? styles.highlight.label : undefined,
    interaction.hoveredEdgeId === input.ownerId
      ? styles.hover.label
      : undefined,
    interaction.focusedEdgeId === input.ownerId
      ? styles.focus.label
      : undefined,
    selected ? styles.selection.label : undefined
  ]
}

export function interactionMembership(
  interaction: InteractionRenderState
): InteractionMembership | undefined {
  const cached = interactionMembershipCache.get(interaction)
  if (cached !== undefined) return cached
  if (!Object.isFrozen(interaction)) return undefined

  const selectedNodeIds = frozenIdArrayProperty(interaction, 'selectedNodeIds')
  const selectedEdgeIds = frozenIdArrayProperty(interaction, 'selectedEdgeIds')
  const highlightedNodeIds = frozenIdArrayProperty(
    interaction,
    'highlightedNodeIds'
  )
  const highlightedEdgeIds = frozenIdArrayProperty(
    interaction,
    'highlightedEdgeIds'
  )

  if (
    selectedNodeIds === undefined ||
    selectedEdgeIds === undefined ||
    highlightedNodeIds === undefined ||
    highlightedEdgeIds === undefined
  ) {
    return undefined
  }

  const membership: InteractionMembership = {
    selectedNodeIds: new Set(selectedNodeIds),
    selectedEdgeIds: new Set(selectedEdgeIds),
    highlightedNodeIds: new Set(highlightedNodeIds),
    highlightedEdgeIds: new Set(highlightedEdgeIds)
  }
  interactionMembershipCache.set(interaction, membership)
  return membership
}

function frozenIdArrayProperty(
  interaction: InteractionRenderState,
  key:
    | 'selectedNodeIds'
    | 'selectedEdgeIds'
    | 'highlightedNodeIds'
    | 'highlightedEdgeIds'
): readonly GraphId[] | undefined {
  const descriptor = Object.getOwnPropertyDescriptor(interaction, key)
  if (descriptor === undefined || !('value' in descriptor)) return undefined

  if (
    !Array.isArray(descriptor.value) ||
    Object.getPrototypeOf(descriptor.value) !== Array.prototype ||
    !Object.isFrozen(descriptor.value)
  ) {
    return undefined
  }

  const itemDescriptors = Object.getOwnPropertyDescriptors(descriptor.value)
  for (let index = 0; index < descriptor.value.length; index += 1) {
    const itemDescriptor = itemDescriptors[String(index)]
    if (
      itemDescriptor === undefined ||
      !itemDescriptor.enumerable ||
      !('value' in itemDescriptor)
    ) {
      return undefined
    }
  }

  return descriptor.value as readonly GraphId[]
}

function includesInteractionId(
  ids: readonly GraphId[],
  membership: ReadonlySet<GraphId> | undefined,
  id: GraphId
): boolean {
  return membership?.has(id) ?? ids.includes(id)
}

function hasProgrammaticHighlight(
  interaction: InteractionRenderState
): boolean {
  return (
    interaction.highlightedNodeIds.length > 0 ||
    interaction.highlightedEdgeIds.length > 0
  )
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] }

function assignString<T extends object, K extends keyof T>(
  target: Mutable<T>,
  input: T,
  key: K
): void {
  if (typeof input[key] === 'string') target[key] = input[key]
}

/** A negative size is no more usable than NaN: Canvas throws on such a circle. */
function assignSize<T extends object, K extends keyof T>(
  target: Mutable<T>,
  source: T,
  key: K
): void {
  if (Number(source[key]) >= 0) assignNumber(target, source, key)
}

function assignNumber<T extends object, K extends keyof T>(
  target: Mutable<T>,
  input: T,
  key: K
): void {
  if (typeof input[key] === 'number' && Number.isFinite(input[key]))
    target[key] = input[key]
}

function assignBoolean<T extends object, K extends keyof T>(
  target: Mutable<T>,
  input: T,
  key: K
): void {
  if (typeof input[key] === 'boolean') target[key] = input[key]
}

function stringProp<T extends object, K extends keyof T>(
  input: T | undefined,
  key: K
): Partial<Pick<T, K>> {
  const result: Partial<Pick<T, K>> = {}

  if (typeof input?.[key] === 'string') {
    result[key] = input[key]
  }

  return result
}

function numberProp<T extends object, K extends keyof T>(
  input: T | undefined,
  key: K
): Partial<Pick<T, K>> {
  const result: Partial<Pick<T, K>> = {}

  if (typeof input?.[key] === 'number' && Number.isFinite(input[key])) {
    result[key] = input[key]
  }

  return result
}

function booleanProp<T extends object, K extends keyof T>(
  input: T | undefined,
  key: K
): Partial<Pick<T, K>> {
  const result: Partial<Pick<T, K>> = {}

  if (typeof input?.[key] === 'boolean') {
    result[key] = input[key]
  }

  return result
}

function isRecord(
  value: GraphAttributeValue | undefined
): value is Record<string, GraphAttributeValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) {
    return value
  }

  for (const child of Object.values(value)) {
    deepFreeze(child)
  }

  return Object.freeze(value)
}

function edgeShapeProps(input?: EdgeStyleInput): EdgeStyleInput {
  if (input?.shape !== undefined) {
    const shape = isBuiltInEdgeShape(input.shape) ? input.shape : 'line'
    return { shape, curved: shape === 'curve' }
  }
  return typeof input?.curved === 'boolean'
    ? { curved: input.curved, shape: input.curved ? 'curve' : 'line' }
    : {}
}
