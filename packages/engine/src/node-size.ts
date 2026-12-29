import {
  getSourceNodeSize,
  type GraphNode,
  type InternalGraphId
} from '@graphspotlight/core'
import type {
  RenderSize,
  ResolvedInteractionStyleSet,
  ResolvedLabelStyle,
  ResolvedNodeStyle
} from '@graphspotlight/renderer'
import {
  fitNodeToLabel,
  fontVersion,
  GRAPHORA_STYLE_ATTRIBUTE,
  isFittedSize,
  resolveLabelStyle,
  resolveNodeStyle
} from '@graphspotlight/renderer/internal'
import type { EngineState } from './engine-state.js'
import type { GraphNodeMeasurement } from './node-measurements.js'
import { getEvaluatedStyles } from './engine-rendering.js'
import { EMPTY_EVALUATED_STYLES, type EvaluatedStyles } from './style-rules.js'

interface FittedNode {
  readonly text: string
  readonly shape: ResolvedNodeStyle['shape']
  readonly fit: ResolvedNodeStyle['fitLabel']
  readonly label: ResolvedLabelStyle
  readonly active: ResolvedInteractionStyleSet
  readonly fonts: number
  readonly size: RenderSize
}

/** The last fitted size of each node, so that text is measured only once. */
export type FittedNodes = Map<InternalGraphId, FittedNode>

const ACTIVE_STATES = [
  'highlight',
  'hover',
  'focus',
  'selection',
  'drag'
] as const
/** Fields of a label style that change how much room the text needs. */
const TEXT_FIELDS = [
  'parts',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'maxWidth',
  'maxLines',
  'ellipsis',
  'direction'
] as const

/** The style and one variant for each active state with other letters. */
function textStyles(
  label: ResolvedLabelStyle,
  active: ResolvedInteractionStyleSet
): readonly ResolvedLabelStyle[] {
  const styles = [label]
  for (const state of ACTIVE_STATES) {
    const overlay = active[state].label
    if (!overlay) continue
    const style = { ...label, ...overlay }
    if (
      !styles.some((known) =>
        TEXT_FIELDS.every((field) => known[field] === style[field])
      )
    )
      styles.push(style)
  }
  return styles
}

/**
 * The size of a node with `fitLabel`. A hidden label counts too, so that a node
 * keeps its size when its text hides, or when the app draws the text itself.
 */
function fittedNodeSize<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  node: GraphNode<NodeData>,
  style: ResolvedNodeStyle,
  styles: EvaluatedStyles
): RenderSize | undefined {
  const { fitLabel: fit, shape } = style
  const { key, label: text } = node
  if (!fit || typeof fit !== 'object' || !text) {
    runtime.fittedNodes.delete(key)
    return undefined
  }
  const label = resolveLabelStyle({
    ownerType: 'node',
    ownerId: node.id,
    theme: runtime.theme,
    baseStyle: styles.nodes.get(key)?.label,
    attributes: node.attributes
  })
  const active = runtime.interactionStyles
  const fonts = fontVersion()
  const known = runtime.fittedNodes.get(key)
  if (
    known &&
    known.text === text &&
    known.shape === shape &&
    known.fit === fit &&
    known.active === active &&
    known.fonts === fonts &&
    (known.label === label ||
      TEXT_FIELDS.every((field) => known.label[field] === label[field]))
  )
    return known.size
  let size = fitNodeToLabel(text, shape, fit, textStyles(label, active))
  if (known?.size.width === size.width && known.size.height === size.height)
    size = known.size
  runtime.fittedNodes.set(key, {
    text,
    shape,
    fit,
    label,
    active,
    fonts,
    size
  })
  return size
}

/** Whether a theme, a rule or the node itself asks for a fitted size. */
function mayFit<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  node: GraphNode<NodeData>,
  styles: EvaluatedStyles
): boolean {
  const own = node.attributes[GRAPHORA_STYLE_ATTRIBUTE]
  return Boolean(
    runtime.theme.node.fitLabel ||
    styles.nodes.get(node.key)?.node?.fitLabel ||
    (own && typeof own === 'object' && 'fitLabel' in own)
  )
}

/**
 * The size that a node has instead of its radius: set by the app, measured in
 * the page, or fitted to its label.
 */
export function ownNodeSize<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  node: GraphNode<NodeData>,
  styles: EvaluatedStyles
): RenderSize | undefined {
  const size =
    getSourceNodeSize(node.attributes) ?? runtime.nodeMeasurements.get(node.key)
  if (size || !mayFit(runtime, node, styles)) return size
  const style = resolveNodeStyle({
    id: node.id,
    theme: runtime.theme,
    baseStyle: styles.nodes.get(node.key)?.node,
    attributes: node.attributes
  })
  return fittedNodeSize(runtime, node, style, styles)
}

/** Whether a node of the view gets its size from its label. */
export function hasFittedNodes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): boolean {
  const view = runtime.engine.viewSnapshot()
  let styles: EvaluatedStyles
  try {
    styles = getEvaluatedStyles(runtime, view)
  } catch {
    // The next frame reports the failed rule.
    return false
  }
  return view.nodes.some((node) => {
    const size = ownNodeSize(runtime, node, styles)
    return size !== undefined && isFittedSize(size)
  })
}

/** See `GraphEngine.getNodeSizes`. */
export function listNodeSizes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): readonly GraphNodeMeasurement[] {
  const state = runtime.viewRuntime.getState()
  const shown = new Set<GraphNode<NodeData>>()
  let styles = EMPTY_EVALUATED_STYLES
  if (state.status !== 'stale') {
    styles = getEvaluatedStyles(runtime, state.snapshot)
    for (const node of state.snapshot.nodes) shown.add(node)
  }
  const { nodes } = runtime.engine.snapshot()
  if (runtime.fittedNodes.size > nodes.length) {
    const keys = new Set(nodes.map(({ key }) => key))
    for (const key of runtime.fittedNodes.keys())
      if (!keys.has(key)) runtime.fittedNodes.delete(key)
  }
  return Object.freeze(
    nodes.flatMap((node) => {
      // Rules run for visible nodes only. Others keep the size they had.
      const size = shown.has(node)
        ? ownNodeSize(runtime, node, styles)
        : (getSourceNodeSize(node.attributes) ??
          runtime.nodeMeasurements.get(node.key) ??
          runtime.fittedNodes.get(node.key)?.size)
      return size
        ? Object.freeze({ id: node.id, width: size.width, height: size.height })
        : []
    })
  )
}
