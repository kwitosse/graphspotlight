import type { RenderLabel, RenderSnapshot } from './contract.js'

export type DisplayDetailMode = 'off' | 'auto' | 'minimal' | 'structure-only'
export interface DisplayDetailOptions {
  readonly mode?: DisplayDetailMode
  readonly nodeMinZoom?: number
  readonly edgeMinZoom?: number
  readonly nodeCountThreshold?: number
  readonly edgeCountThreshold?: number
  readonly zoomHysteresis?: number
  readonly countHysteresis?: number
  /** Explicitly hide direction arrows; primary edge paths remain unchanged. */
  readonly hideArrows?: boolean
}
export interface DisplayDetailContext {
  readonly zoom: number
  readonly visibleNodeCount: number
  readonly visibleEdgeCount: number
}
export interface DisplayDetailDecision {
  readonly mode: DisplayDetailMode
  readonly nodeLabels: 'all' | 'important' | 'none'
  readonly edgeLabels: 'all' | 'important' | 'none'
  readonly arrows: boolean
}

/** Validate and copy configuration so later application mutations cannot change it. */
export function normalizeDisplayDetailOptions(
  options: DisplayDetailOptions = {}
): Readonly<Required<DisplayDetailOptions>> {
  const result = {
    mode: options.mode ?? 'off',
    nodeMinZoom: options.nodeMinZoom ?? 0.5,
    edgeMinZoom: options.edgeMinZoom ?? 0.8,
    nodeCountThreshold: options.nodeCountThreshold ?? 1000,
    edgeCountThreshold: options.edgeCountThreshold ?? 2000,
    zoomHysteresis: options.zoomHysteresis ?? 0.1,
    countHysteresis: options.countHysteresis ?? 0.1,
    hideArrows: options.hideArrows ?? false
  }
  if (!['off', 'auto', 'minimal', 'structure-only'].includes(result.mode))
    throw new RangeError('Unknown display detail mode.')
  for (const value of [
    result.nodeMinZoom,
    result.edgeMinZoom,
    result.zoomHysteresis
  ])
    if (!Number.isFinite(value) || value < 0)
      throw new RangeError(
        'Display detail zoom thresholds must be finite and nonnegative.'
      )
  for (const value of [result.nodeCountThreshold, result.edgeCountThreshold])
    if (!Number.isSafeInteger(value) || value < 1)
      throw new RangeError(
        'Display detail count thresholds must be positive safe integers.'
      )
  if (
    !Number.isFinite(result.countHysteresis) ||
    result.countHysteresis < 0 ||
    result.countHysteresis >= 1
  )
    throw new RangeError('countHysteresis must be in [0, 1).')
  if (typeof result.hideArrows !== 'boolean')
    throw new TypeError('hideArrows must be boolean.')
  return Object.freeze(result)
}

/** Pure policy; pass the preceding auto decision to retain zoom/count hysteresis. */
export function resolveDisplayDetail(
  options: DisplayDetailOptions,
  context: DisplayDetailContext,
  previous?: DisplayDetailDecision
): DisplayDetailDecision {
  const config = normalizeDisplayDetailOptions(options)
  if (!Number.isFinite(context.zoom) || context.zoom <= 0)
    throw new RangeError('Display detail zoom must be finite and positive.')
  for (const count of [context.visibleNodeCount, context.visibleEdgeCount])
    if (!Number.isSafeInteger(count) || count < 0)
      throw new RangeError('Visible counts must be nonnegative safe integers.')
  const labels = (
    kind: 'node' | 'edge'
  ): DisplayDetailDecision['nodeLabels'] => {
    if (config.mode === 'off') return 'all'
    if (config.mode === 'structure-only') return 'none'
    if (config.mode === 'minimal') return 'important'
    const reduced =
      previous?.mode === 'auto' && previous[`${kind}Labels`] === 'important'
    const minZoom =
      config[`${kind}MinZoom`] + (reduced ? config.zoomHysteresis : 0)
    const maxCount =
      config[`${kind}CountThreshold`] *
      (reduced ? 1 - config.countHysteresis : 1)
    const count =
      kind === 'node' ? context.visibleNodeCount : context.visibleEdgeCount
    return context.zoom < minZoom || count >= maxCount ? 'important' : 'all'
  }
  return Object.freeze({
    mode: config.mode,
    nodeLabels: labels('node'),
    edgeLabels: labels('edge'),
    arrows: !config.hideArrows
  })
}

/** Internal shared pre-measurement filter; neighborhood highlighting alone is not important. */
export function displayDetailAllowsLabel(
  snapshot: RenderSnapshot,
  label: RenderLabel
): boolean {
  const detail =
    snapshot.displayDetail?.[
      label.ownerType === 'node' ? 'nodeLabels' : 'edgeLabels'
    ] ?? 'all'
  if (detail !== 'important') return detail === 'all'
  const state = snapshot.interaction
  return label.ownerType === 'node'
    ? state.draggingNodeId === label.ownerId ||
        state.focusedNodeId === label.ownerId ||
        state.hoveredNodeId === label.ownerId ||
        state.selectedNodeIds.includes(label.ownerId)
    : state.focusedEdgeId === label.ownerId ||
        state.hoveredEdgeId === label.ownerId ||
        state.selectedEdgeIds.includes(label.ownerId)
}
