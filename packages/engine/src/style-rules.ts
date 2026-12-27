import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import type {
  ResolvedEdgeMarkerStyle,
  ResolvedLabelStyle,
  InteractionStyleInput,
  EdgeStyleInput,
  LabelStyleInput,
  NodeStyleInput,
  ResolvedTheme
} from '@graphspotlight/renderer'
import {
  isBuiltInEdgeShape,
  isBuiltInNodeShape,
  resolveEdgeStyle,
  resolveLabelStyle,
  resolveNodeStyle,
  MAX_STROKE_DASH_ENTRIES,
  normalizeEdgeMarker,
  normalizeLabelFit,
  normalizeNodeBadges,
  normalizeStrokeDash,
  rememberLabelTokens
} from '@graphspotlight/renderer/internal'

export interface NodeAppearance {
  readonly node?: NodeStyleInput
  readonly label?: LabelStyleInput
}
export interface EdgeAppearance {
  readonly edge?: EdgeStyleInput
  readonly label?: LabelStyleInput
}
export interface GraphStyleRule<Record, Appearance> {
  readonly id: string
  readonly when?: (record: Record) => boolean
  readonly appearance:
    Appearance | ((record: Record) => Appearance | null | undefined)
}
export type NodeStyleRule<Data = unknown> = GraphStyleRule<
  GraphNode<Data>,
  NodeAppearance
>
export type EdgeStyleRule<Data = unknown> = GraphStyleRule<
  GraphEdge<Data>,
  EdgeAppearance
>
export interface GraphStyleRules<NodeData = unknown, EdgeData = unknown> {
  readonly nodes?: readonly NodeStyleRule<NodeData>[]
  readonly edges?: readonly EdgeStyleRule<EdgeData>[]
}
export type ResolvedGraphStyleRules<
  NodeData = unknown,
  EdgeData = unknown
> = Readonly<Required<GraphStyleRules<NodeData, EdgeData>>>

/** Identifies a failed synchronous rule evaluation, without publishing partial styles. */
export class GraphStyleEvaluationError extends Error {
  readonly ruleId?: string
  readonly itemType?: 'node' | 'edge'
  readonly itemId?: GraphId
  constructor(
    message: string,
    context: {
      ruleId?: string
      itemType?: 'node' | 'edge'
      itemId?: GraphId
    } = {},
    cause?: unknown
  ) {
    super(message, { cause })
    this.name = 'GraphStyleEvaluationError'
    this.ruleId = context.ruleId
    this.itemType = context.itemType
    this.itemId = context.itemId
  }
}
export interface EvaluatedStyles {
  readonly nodes: ReadonlyMap<string, NodeAppearance>
  readonly edges: ReadonlyMap<string, EdgeAppearance>
  readonly shared?: SharedAppearances
}

/**
 * One object for each distinct appearance. Rules often build an equal object
 * for every item and every frame. Sharing it lets resolved styles and records
 * of unchanged items be reused.
 */
type SharedAppearances = ReadonlyMap<string, object>
export const EMPTY_EVALUATED_STYLES: EvaluatedStyles = {
  nodes: new Map(),
  edges: new Map()
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw new TypeError(`${label} must be a plain synchronous object.`)
  return value as Record<string, unknown>
}
const fields = {
  node: [
    'shape',
    'fill',
    'stroke',
    'strokeWidth',
    'haloWidth',
    'radius',
    'minSize',
    'opacity',
    'visible',
    'icon',
    'iconColor',
    'image',
    'imageFit',
    'badges',
    'fitLabel'
  ],
  edge: [
    'shape',
    'stroke',
    'strokeWidth',
    'haloWidth',
    'opacity',
    'visible',
    'curved',
    'cornerRadius',
    'arrow',
    'strokeDash',
    'strokeDashOffset',
    'startMarker',
    'endMarker'
  ],
  label: [
    'fill',
    'priority',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'visible',
    'maxWidth',
    'maxLines',
    'lineHeight',
    'ellipsis',
    'direction',
    'rotation',
    'placement',
    'pathLabelOverlap',
    'backgroundStroke',
    'backgroundStrokeWidth',
    'backgroundFill',
    'backgroundPadding',
    'backgroundInsets'
  ],
  labelInsets: ['top', 'right', 'bottom', 'left'],
  arrow: ['end', 'size'],
  marker: ['shape', 'size']
} as const
const CHOICES: Readonly<Record<string, readonly string[] | undefined>> = {
  rotation: ['none', 'along-edge'],
  pathLabelOverlap: ['avoid', 'allow'],
  placement: ['below', 'inside', 'outside'],
  imageFit: ['cover', 'contain']
}
function tokens(
  input: unknown,
  kind: keyof typeof fields
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(
    object(input, `${kind} appearance`)
  )) {
    if (!(fields[kind] as readonly string[]).includes(key))
      throw new TypeError(`Unknown ${kind} token: ${key}.`)
    if (value === undefined) continue
    if (key === 'backgroundInsets') {
      result[key] = Object.freeze(tokens(value, 'labelInsets'))
      continue
    }
    if (kind === 'labelInsets') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
        throw new TypeError(
          'Label background insets must be finite and nonnegative.'
        )
      result[key] = value
      continue
    }
    if (key === 'startMarker' || key === 'endMarker') {
      result[key] = tokens(value, 'marker')
      continue
    }
    if (key === 'badges') {
      result[key] = normalizeNodeBadges(value, true)
      continue
    }
    if (key === 'fitLabel') {
      result[key] = normalizeLabelFit(value, true)
      continue
    }
    if (key === 'strokeDash') {
      result[key] = normalizeStrokeDash(value as readonly number[])
      continue
    }
    if (key === 'strokeDashOffset') {
      if (typeof value !== 'number' || !Number.isFinite(value))
        throw new TypeError('Invalid strokeDashOffset.')
      result[key] = value
      continue
    }
    if (kind === 'marker') {
      result[key] = value
      continue
    }
    if (key === 'arrow') {
      result.arrow = tokens(value, 'arrow')
      continue
    }
    const choices = CHOICES[key]
    if (choices) {
      if (!choices.includes(value as string))
        throw new TypeError(`Invalid ${kind} token: ${key}.`)
      result[key] = value
      continue
    }
    if (
      key === 'direction' ||
      key === 'ellipsis' ||
      key === 'priority' ||
      [
        'maxWidth',
        'maxLines',
        'lineHeight',
        'backgroundPadding',
        'backgroundStrokeWidth'
      ].includes(key)
    ) {
      const valid =
        key === 'direction'
          ? value === 'ltr' || value === 'rtl'
          : key === 'ellipsis'
            ? typeof value === 'string'
            : typeof value === 'number' &&
              Number.isFinite(value) &&
              (key === 'backgroundPadding' || key === 'backgroundStrokeWidth'
                ? value >= 0
                : value > 0 || key === 'priority') &&
              (key !== 'maxLines' ||
                (Number.isSafeInteger(value) && value <= 256))
      if (!valid) throw new TypeError(`Invalid ${kind} token: ${key}.`)
      result[key] = value
      continue
    }
    const valid =
      key === 'shape'
        ? kind === 'node'
          ? isBuiltInNodeShape(value)
          : isBuiltInEdgeShape(value)
        : ['visible', 'curved', 'end'].includes(key)
          ? typeof value === 'boolean'
          : [
                'radius',
                'minSize',
                'strokeWidth',
                'haloWidth',
                'cornerRadius',
                'backgroundStrokeWidth',
                'fontSize',
                'size',
                'opacity'
              ].includes(key)
            ? typeof value === 'number' &&
              Number.isFinite(value) &&
              value >= 0 &&
              (key !== 'opacity' || value <= 1)
            : typeof value === 'string' && value.trim().length > 0
    if (!valid) throw new TypeError(`Invalid ${kind} token: ${key}.`)
    result[key] = value
  }
  if (kind === 'marker')
    normalizeEdgeMarker(result as Partial<ResolvedEdgeMarkerStyle>)
  if (kind === 'edge') {
    if (result.shape !== undefined) result.curved = result.shape === 'curve'
    else if (result.curved !== undefined)
      result.shape = result.curved ? 'curve' : 'line'
  }
  return Object.freeze(result)
}

/** Internal shared validation for explicit presentation label appearance. */
export function normalizeLabelStyle(input: unknown): LabelStyleInput {
  return tokens(input, 'label') as LabelStyleInput
}

/** Validate the runtime palette with the same appearance tokens as style rules. */
export function normalizeInteractionStyles(
  input: unknown
): InteractionStyleInput {
  const states = ['dimmed', 'highlight', 'hover', 'focus', 'selection', 'drag']
  const palette: Record<string, unknown> = {}
  for (const [state, overlay] of plainStyleEntries(
    input,
    'Interaction styles'
  )) {
    if (!states.includes(state))
      throw new TypeError(`Unknown interaction style: ${state}.`)
    if (overlay === undefined) continue
    const group: Record<string, unknown> = {}
    for (const [kind, style] of plainStyleEntries(overlay, state)) {
      if (kind !== 'node' && kind !== 'edge' && kind !== 'label')
        throw new TypeError(`Unknown interaction appearance: ${kind}.`)
      if (style === undefined) continue
      const values = Object.fromEntries(plainStyleEntries(style, kind))
      if (kind === 'edge') {
        for (const key of ['arrow', 'startMarker', 'endMarker'])
          if (values[key] !== undefined)
            values[key] = Object.fromEntries(
              plainStyleEntries(values[key], key)
            )
        if (values.strokeDash !== undefined)
          values.strokeDash = copyInteractionDash(values.strokeDash)
      }
      if (kind === 'label' && values.fontSize === 0)
        throw new TypeError('Interaction label fontSize must be positive.')
      group[kind] = tokens(values, kind)
    }
    palette[state] = group
  }
  return palette
}

function plainStyleEntries(input: unknown, label: string): [string, unknown][] {
  const record = object(input, label)
  return Reflect.ownKeys(record).map((key) => {
    const field = Object.getOwnPropertyDescriptor(record, key)
    if (typeof key !== 'string' || field === undefined || !('value' in field))
      throw new TypeError(`${label} must contain only named data properties.`)
    return [key, field.value]
  })
}

function copyInteractionDash(input: unknown): unknown[] {
  if (!Array.isArray(input) || input.length > MAX_STROKE_DASH_ENTRIES)
    throw new TypeError('Interaction strokeDash must be a bounded array.')
  return Array.from({ length: input.length }, (_, index) => {
    const field = Object.getOwnPropertyDescriptor(input, index)
    if (field === undefined || !('value' in field))
      throw new TypeError('Interaction strokeDash requires dense numeric data.')
    return field.value
  })
}
function appearance(input: unknown, kind: 'node'): NodeAppearance
function appearance(input: unknown, kind: 'edge'): EdgeAppearance
function appearance(
  input: unknown,
  kind: 'node' | 'edge'
): NodeAppearance | EdgeAppearance {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(object(input, 'Rule appearance'))) {
    if (key !== kind && key !== 'label')
      throw new TypeError(`Unknown ${kind} appearance group: ${key}.`)
    if (value !== undefined) result[key] = tokens(value, key)
  }
  return Object.freeze(result)
}
function normalizeRules<Record, Appearance>(
  input: unknown,
  normalize: (value: unknown) => Appearance
): readonly GraphStyleRule<Record, Appearance>[] {
  if (!Array.isArray(input)) throw new TypeError('Style rules must be arrays.')
  const ids = new Set<string>()
  return Object.freeze(
    input.map((value) => {
      const rule = object(value, 'Style rule')
      if (typeof rule.id !== 'string' || !rule.id.trim() || ids.has(rule.id))
        throw new TypeError(
          'Rule IDs must be nonblank and unique within their item kind.'
        )
      if (
        Object.keys(rule).some(
          (key) => !['id', 'when', 'appearance'].includes(key)
        )
      )
        throw new TypeError(`Unknown configuration in rule ${rule.id}.`)
      if (rule.when !== undefined && typeof rule.when !== 'function')
        throw new TypeError(`Rule ${rule.id} predicate must be a function.`)
      ids.add(rule.id)
      return Object.freeze({
        id: rule.id,
        ...(rule.when === undefined
          ? {}
          : { when: rule.when as (record: Record) => boolean }),
        appearance:
          typeof rule.appearance === 'function'
            ? (rule.appearance as (record: Record) => Appearance)
            : normalize(rule.appearance)
      })
    })
  )
}
export function normalizeStyleRules<N, E>(
  input: GraphStyleRules<N, E>
): ResolvedGraphStyleRules<N, E> {
  const config = object(input, 'Style configuration')
  if (Object.keys(config).some((key) => key !== 'nodes' && key !== 'edges'))
    throw new TypeError('Unknown style configuration key.')
  return Object.freeze({
    nodes: normalizeRules<GraphNode<N>, NodeAppearance>(
      config.nodes === undefined ? [] : config.nodes,
      (value) => appearance(value, 'node')
    ),
    edges: normalizeRules<GraphEdge<E>, EdgeAppearance>(
      config.edges === undefined ? [] : config.edges,
      (value) => appearance(value, 'edge')
    )
  })
}
function mergeAppearance<A extends NodeAppearance | EdgeAppearance>(
  previous: A | undefined,
  next: A
): A {
  // Frozen by its normalization.
  if (previous === undefined) return next
  const a = previous as (NodeAppearance & EdgeAppearance) | undefined
  const b = next as NodeAppearance & EdgeAppearance
  return Object.freeze({
    ...(a?.node === undefined && b.node === undefined
      ? {}
      : { node: Object.freeze({ ...a?.node, ...b.node }) }),
    ...(a?.edge === undefined && b.edge === undefined
      ? {}
      : {
          edge: Object.freeze({
            ...a?.edge,
            ...b.edge,
            ...(a?.edge?.arrow === undefined && b.edge?.arrow === undefined
              ? {}
              : {
                  arrow: Object.freeze({ ...a?.edge?.arrow, ...b.edge?.arrow })
                })
          })
        }),
    ...(a?.label === undefined && b.label === undefined
      ? {}
      : { label: Object.freeze({ ...a?.label, ...b.label }) })
  }) as A
}
function evaluate<
  Record extends { id: GraphId; key: string },
  A extends NodeAppearance | EdgeAppearance
>(
  records: readonly Record[],
  rules: readonly GraphStyleRule<Record, A>[],
  kind: 'node' | 'edge',
  normalize: (value: unknown) => A,
  checkCurrent: () => void,
  share: (value: A) => A
): ReadonlyMap<string, A> {
  const result = new Map<string, A>()
  if (rules.length === 0) return result
  for (const record of records) {
    let merged: A | undefined
    for (const rule of rules) {
      try {
        if (rule.when) {
          const matches = rule.when(record)
          checkCurrent()
          if (typeof matches !== 'boolean')
            throw new TypeError(
              'Predicate must return a boolean synchronously.'
            )
          if (!matches) continue
        }
        const candidate =
          typeof rule.appearance === 'function'
            ? (rule.appearance as (item: Record) => A | null | undefined)(
                record
              )
            : rule.appearance
        checkCurrent()
        if (candidate == null) continue
        const value =
          typeof rule.appearance === 'function'
            ? normalize(candidate)
            : candidate
        merged = mergeAppearance(merged, value)
      } catch (cause) {
        throw new GraphStyleEvaluationError(
          `Style rule ${JSON.stringify(rule.id)} failed for ${kind} ${JSON.stringify(record.id)}.`,
          { ruleId: rule.id, itemType: kind, itemId: record.id },
          cause
        )
      }
    }
    if (merged !== undefined) result.set(record.key, share(merged))
  }
  return result
}
export function evaluateStyleRules<N, E>(
  snapshot: GraphSnapshot<N, E>,
  rules: ResolvedGraphStyleRules<N, E>,
  checkCurrent: () => void,
  previous?: SharedAppearances
): EvaluatedStyles {
  // Keeps only what this evaluation uses, so old appearances do not pile up.
  const shared = new Map<string, object>()
  const shareOne = <T extends object>(kind: string, value: T): T => {
    const key = kind + JSON.stringify(value)
    let known = shared.get(key)
    if (!known) {
      known =
        previous?.get(key) ??
        (kind === 'label' ? rememberLabelTokens(value) : value)
      shared.set(key, known)
    }
    return known as T
  }
  const share = <A extends NodeAppearance | EdgeAppearance>(value: A): A => {
    const parts: Record<string, object> = {}
    for (const [kind, part] of Object.entries(value) as [string, object][])
      parts[kind] = shareOne(kind, part)
    return Object.freeze(parts) as unknown as A
  }
  return {
    shared,
    nodes: evaluate(
      snapshot.nodes,
      rules.nodes,
      'node',
      (value) => appearance(value, 'node'),
      checkCurrent,
      share
    ),
    edges: evaluate(
      snapshot.edges,
      rules.edges,
      'edge',
      (value) => appearance(value, 'edge'),
      checkCurrent,
      share
    )
  }
}
function equalFields<T>(a: T, b: T, fields: readonly (keyof T)[]): boolean {
  return fields.every((field) => a[field] === b[field])
}
function equalLabelGeometry(
  a: ResolvedLabelStyle,
  b: ResolvedLabelStyle
): boolean {
  return (
    equalFields(a, b, [
      'fontFamily',
      'fontSize',
      'fontWeight',
      'visible',
      'maxWidth',
      'maxLines',
      'lineHeight',
      'ellipsis',
      'direction',
      'placement',
      'backgroundPadding'
    ]) &&
    equalFields(
      a.backgroundInsets ?? {},
      b.backgroundInsets ?? {},
      fields.labelInsets
    )
  )
}
/** Compare stable geometry-sensitive tokens; transient interaction overlays are absent. */
export function equalStyleGeometry<N, E>(
  snapshot: GraphSnapshot<N, E>,
  theme: ResolvedTheme,
  a: EvaluatedStyles,
  b: EvaluatedStyles,
  nextTheme: ResolvedTheme = theme
): boolean {
  for (const node of snapshot.nodes) {
    const input = { id: node.id, theme, attributes: node.attributes }
    const next = { ...input, theme: nextTheme }
    if (
      !equalFields(
        resolveNodeStyle({ ...input, baseStyle: a.nodes.get(node.key)?.node }),
        resolveNodeStyle({ ...next, baseStyle: b.nodes.get(node.key)?.node }),
        ['radius', 'shape', 'strokeWidth', 'visible', 'fitLabel']
      )
    )
      return false
    if (
      node.label !== undefined &&
      !equalLabelGeometry(
        resolveLabelStyle({
          ...input,
          ownerId: node.id,
          ownerType: 'node',
          baseStyle: a.nodes.get(node.key)?.label
        }),
        resolveLabelStyle({
          ...next,
          ownerId: node.id,
          ownerType: 'node',
          baseStyle: b.nodes.get(node.key)?.label
        })
      )
    )
      return false
  }
  for (const edge of snapshot.edges) {
    const input = { id: edge.id, theme, attributes: edge.attributes }
    const next = { ...input, theme: nextTheme }
    const left = resolveEdgeStyle({
      ...input,
      baseStyle: a.edges.get(edge.key)?.edge
    })
    const right = resolveEdgeStyle({
      ...next,
      baseStyle: b.edges.get(edge.key)?.edge
    })
    if (
      !equalFields(left, right, [
        'shape',
        'curved',
        'cornerRadius',
        'strokeWidth',
        'visible'
      ]) ||
      !equalFields(left.arrow, right.arrow, ['end', 'size']) ||
      !equalMarker(left.startMarker, right.startMarker) ||
      !equalMarker(left.endMarker, right.endMarker)
    )
      return false
    if (
      edge.label !== undefined &&
      !equalLabelGeometry(
        resolveLabelStyle({
          ...input,
          ownerId: edge.id,
          ownerType: 'edge',
          baseStyle: a.edges.get(edge.key)?.label
        }),
        resolveLabelStyle({
          ...next,
          ownerId: edge.id,
          ownerType: 'edge',
          baseStyle: b.edges.get(edge.key)?.label
        })
      )
    )
      return false
  }
  return true
}

function equalMarker(
  a: ResolvedEdgeMarkerStyle | undefined,
  b: ResolvedEdgeMarkerStyle | undefined
): boolean {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.shape === b.shape &&
      (a.shape === 'none' || a.size === b.size))
  )
}
