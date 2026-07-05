import type {
  GraphAttributes,
  GraphAttributeValue,
  GraphId
} from '@graphora/core'

import {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type InteractionRenderState,
  type RenderArrowStyle,
  type RenderItemKind,
  type ResolvedEdgeStyle,
  type ResolvedLabelStyle,
  type ResolvedNodeStyle,
  type ResolvedTheme
} from './contract.js'

export const GRAPHORA_STYLE_ATTRIBUTE = 'graphora:style'

export type NodeStyleInput = Partial<ResolvedNodeStyle>

export interface EdgeStyleInput extends Partial<
  Omit<ResolvedEdgeStyle, 'arrow'>
> {
  readonly arrow?: Partial<RenderArrowStyle>
}

export type LabelStyleInput = Partial<ResolvedLabelStyle>

export interface RenderThemeInput {
  readonly backgroundColor?: string
  readonly node?: NodeStyleInput
  readonly edge?: EdgeStyleInput
  readonly label?: LabelStyleInput
}

export interface InteractionItemStyleInput {
  readonly node?: NodeStyleInput
  readonly edge?: EdgeStyleInput
  readonly label?: LabelStyleInput
}

export interface InteractionStyleInput {
  readonly hover?: InteractionItemStyleInput
  readonly focus?: InteractionItemStyleInput
  readonly selection?: InteractionItemStyleInput
  readonly drag?: InteractionItemStyleInput
}

export interface ResolvedInteractionStyleSet {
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
  readonly draggingNodeId?: GraphId | null
}

export interface ResolveNodeStyleInput {
  readonly id: GraphId
  readonly theme?: ResolvedTheme
  readonly attributes?: Readonly<GraphAttributes>
  readonly style?: NodeStyleInput
  readonly interaction?: InteractionRenderState
  readonly interactionStyles?: ResolvedInteractionStyleSet
}

export interface ResolveEdgeStyleInput {
  readonly id: GraphId
  readonly theme?: ResolvedTheme
  readonly attributes?: Readonly<GraphAttributes>
  readonly style?: EdgeStyleInput
  readonly interaction?: InteractionRenderState
  readonly interactionStyles?: ResolvedInteractionStyleSet
}

export interface ResolveLabelStyleInput {
  readonly ownerType: RenderItemKind
  readonly ownerId: GraphId
  readonly theme?: ResolvedTheme
  readonly attributes?: Readonly<GraphAttributes>
  readonly style?: LabelStyleInput
  readonly interaction?: InteractionRenderState
  readonly interactionStyles?: ResolvedInteractionStyleSet
}

const DEFAULT_INTERACTION_STYLES: ResolvedInteractionStyleSet = deepFreeze({
  hover: {
    node: { stroke: '#0284c7', strokeWidth: 2 },
    edge: { stroke: '#0284c7', strokeWidth: 2 }
  },
  focus: {
    node: { stroke: '#f59e0b', strokeWidth: 2.5 },
    edge: { stroke: '#f59e0b', strokeWidth: 2.5 }
  },
  selection: {
    node: { stroke: '#7c3aed', strokeWidth: 3 },
    edge: { stroke: '#7c3aed', strokeWidth: 3 }
  },
  drag: {
    node: { opacity: 0.82, stroke: '#ea580c', strokeWidth: 3 }
  }
})

export function resolveRenderTheme(input?: RenderThemeInput): ResolvedTheme {
  return deepFreeze({
    backgroundColor:
      typeof input?.backgroundColor === 'string'
        ? input.backgroundColor
        : DEFAULT_RENDER_THEME.backgroundColor,
    node: mergeNodeStyle(DEFAULT_RENDER_THEME.node, input?.node),
    edge: mergeEdgeStyle(DEFAULT_RENDER_THEME.edge, input?.edge),
    label: mergeLabelStyle(DEFAULT_RENDER_THEME.label, input?.label)
  })
}

export function resolveInteractionStyles(
  input?: InteractionStyleInput
): ResolvedInteractionStyleSet {
  return deepFreeze({
    hover: mergeInteractionItemStyle(
      DEFAULT_INTERACTION_STYLES.hover,
      input?.hover
    ),
    focus: mergeInteractionItemStyle(
      DEFAULT_INTERACTION_STYLES.focus,
      input?.focus
    ),
    selection: mergeInteractionItemStyle(
      DEFAULT_INTERACTION_STYLES.selection,
      input?.selection
    ),
    drag: mergeInteractionItemStyle(
      DEFAULT_INTERACTION_STYLES.drag,
      input?.drag
    )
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
  let style = mergeNodeStyle(
    theme.node,
    nodeStyleFromAttributes(input.attributes)
  )
  style = mergeNodeStyle(style, input.style)

  for (const overlay of nodeInteractionOverlays(input)) {
    style = mergeNodeStyle(style, overlay)
  }

  return Object.freeze(style)
}

export function resolveEdgeStyle(
  input: ResolveEdgeStyleInput
): ResolvedEdgeStyle {
  const theme = input.theme ?? DEFAULT_RENDER_THEME
  let style = mergeEdgeStyle(
    theme.edge,
    edgeStyleFromAttributes(input.attributes)
  )
  style = mergeEdgeStyle(style, input.style)

  for (const overlay of edgeInteractionOverlays(input)) {
    style = mergeEdgeStyle(style, overlay)
  }

  return Object.freeze(style)
}

export function resolveLabelStyle(
  input: ResolveLabelStyleInput
): ResolvedLabelStyle {
  const theme = input.theme ?? DEFAULT_RENDER_THEME
  let style = mergeLabelStyle(
    theme.label,
    labelStyleFromAttributes(input.attributes)
  )
  style = mergeLabelStyle(style, input.style)

  for (const overlay of labelInteractionOverlays(input)) {
    style = mergeLabelStyle(style, overlay)
  }

  return Object.freeze(style)
}

function mergeInteractionItemStyle(
  base: InteractionItemStyleInput,
  input?: InteractionItemStyleInput
): InteractionItemStyleInput {
  return {
    node: mergeOptionalNodeStyle(base.node, input?.node),
    edge: mergeOptionalEdgeStyle(base.edge, input?.edge),
    label: mergeOptionalLabelStyle(base.label, input?.label)
  }
}

function mergeOptionalNodeStyle(
  base?: NodeStyleInput,
  input?: NodeStyleInput
): NodeStyleInput | undefined {
  if (base === undefined && input === undefined) {
    return undefined
  }

  return mergeNodeStyle(base ?? {}, input)
}

function mergeOptionalEdgeStyle(
  base?: EdgeStyleInput,
  input?: EdgeStyleInput
): EdgeStyleInput | undefined {
  if (base === undefined && input === undefined) {
    return undefined
  }

  return mergeEdgeStyle(base ?? {}, input)
}

function mergeOptionalLabelStyle(
  base?: LabelStyleInput,
  input?: LabelStyleInput
): LabelStyleInput | undefined {
  if (base === undefined && input === undefined) {
    return undefined
  }

  return mergeLabelStyle(base ?? {}, input)
}

function mergeNodeStyle<TBase extends NodeStyleInput>(
  base: TBase,
  input?: NodeStyleInput
): TBase & NodeStyleInput {
  return {
    ...base,
    ...stringProp(input, 'fill'),
    ...stringProp(input, 'stroke'),
    ...numberProp(input, 'strokeWidth'),
    ...numberProp(input, 'radius'),
    ...numberProp(input, 'opacity'),
    ...booleanProp(input, 'visible')
  }
}

function mergeEdgeStyle<TBase extends EdgeStyleInput>(
  base: TBase,
  input?: EdgeStyleInput
): TBase & EdgeStyleInput {
  return {
    ...base,
    ...stringProp(input, 'stroke'),
    ...numberProp(input, 'strokeWidth'),
    ...numberProp(input, 'opacity'),
    ...booleanProp(input, 'visible'),
    ...booleanProp(input, 'curved'),
    arrow: {
      ...base.arrow,
      ...booleanProp(input?.arrow, 'end'),
      ...numberProp(input?.arrow, 'size')
    }
  }
}

function mergeLabelStyle<TBase extends LabelStyleInput>(
  base: TBase,
  input?: LabelStyleInput
): TBase & LabelStyleInput {
  return {
    ...base,
    ...stringProp(input, 'fill'),
    ...stringProp(input, 'fontFamily'),
    ...numberProp(input, 'fontSize'),
    ...stringProp(input, 'fontWeight'),
    ...booleanProp(input, 'visible')
  }
}

function nodeStyleFromAttributes(
  attributes: Readonly<GraphAttributes> | undefined
): NodeStyleInput | undefined {
  const value = styleAttributeObject(attributes)

  if (value === undefined) {
    return undefined
  }

  return mergeNodeStyle({}, value)
}

function edgeStyleFromAttributes(
  attributes: Readonly<GraphAttributes> | undefined
): EdgeStyleInput | undefined {
  const value = styleAttributeObject(attributes)

  if (value === undefined) {
    return undefined
  }

  return mergeEdgeStyle({}, value)
}

function labelStyleFromAttributes(
  attributes: Readonly<GraphAttributes> | undefined
): LabelStyleInput | undefined {
  const value = styleAttributeObject(attributes)
  const label = value?.label

  if (!isRecord(label)) {
    return undefined
  }

  return mergeLabelStyle({}, label)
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

  return [
    interaction.hoveredNodeId === input.id ? styles.hover.node : undefined,
    interaction.focusedNodeId === input.id ? styles.focus.node : undefined,
    interaction.selectedNodeIds.includes(input.id)
      ? styles.selection.node
      : undefined,
    interaction.draggingNodeId === input.id ? styles.drag.node : undefined
  ]
}

function edgeInteractionOverlays(
  input: ResolveEdgeStyleInput
): readonly (EdgeStyleInput | undefined)[] {
  const interaction = input.interaction ?? DEFAULT_INTERACTION_RENDER_STATE
  const styles = input.interactionStyles ?? DEFAULT_INTERACTION_STYLES

  return [
    interaction.hoveredEdgeId === input.id ? styles.hover.edge : undefined,
    interaction.focusedEdgeId === input.id ? styles.focus.edge : undefined,
    interaction.selectedEdgeIds.includes(input.id)
      ? styles.selection.edge
      : undefined
  ]
}

function labelInteractionOverlays(
  input: ResolveLabelStyleInput
): readonly (LabelStyleInput | undefined)[] {
  const interaction = input.interaction ?? DEFAULT_INTERACTION_RENDER_STATE
  const styles = input.interactionStyles ?? DEFAULT_INTERACTION_STYLES

  if (input.ownerType === 'node') {
    return [
      interaction.hoveredNodeId === input.ownerId
        ? styles.hover.label
        : undefined,
      interaction.focusedNodeId === input.ownerId
        ? styles.focus.label
        : undefined,
      interaction.selectedNodeIds.includes(input.ownerId)
        ? styles.selection.label
        : undefined,
      interaction.draggingNodeId === input.ownerId
        ? styles.drag.label
        : undefined
    ]
  }

  return [
    interaction.hoveredEdgeId === input.ownerId
      ? styles.hover.label
      : undefined,
    interaction.focusedEdgeId === input.ownerId
      ? styles.focus.label
      : undefined,
    interaction.selectedEdgeIds.includes(input.ownerId)
      ? styles.selection.label
      : undefined
  ]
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
