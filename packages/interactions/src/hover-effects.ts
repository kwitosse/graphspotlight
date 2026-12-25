import type { GraphSnapshot } from '@graphspotlight/core'
import {
  graphScreenPoint,
  type InteractionRenderState,
  type PickResult,
  type ViewportState
} from '@graphspotlight/renderer'
import {
  createHighlightState,
  highlightNeighborhood,
  highlightToInteractionRenderState,
  type HighlightState,
  type NeighborhoodHighlightMode
} from './highlight.js'
import { isGraphKeyTarget } from './item-list.js'
import {
  tooltipEventFromPick,
  type EdgeTooltipEvent,
  type NodeTooltipEvent
} from './pointer-events.js'

/** The hovered or keyboard-focused node or edge a tooltip describes. */
export type GraphTooltipItem<N = unknown, E = unknown> =
  NodeTooltipEvent<N> | EdgeTooltipEvent<E>

/** Returns text or an element for an item. Return null to show no tooltip. */
export type GraphTooltipContent<N = unknown, E = unknown> = (
  item: GraphTooltipItem<N, E>
) => string | Node | null | undefined

/** Which node `highlightNeighbors` follows. */
export type HighlightNeighborsTrigger = 'hover' | 'selection' | 'both'

export interface GraphHoverEffectOptions<N = unknown, E = unknown> {
  /** Show a pointer over graph items and a grabbing cursor while panning. */
  readonly cursorFeedback?: boolean
  /**
   * Highlight the neighbors of the hovered node and dim everything else. A node
   * focused in the item list counts as hovered.
   */
  readonly highlightNeighbors?: boolean | NeighborhoodHighlightMode
  /**
   * Which node `highlightNeighbors` follows. `selection` keeps the neighbors of
   * the selected nodes highlighted. With `both`, the hovered node wins while
   * the pointer is on it. Defaults to `hover`.
   */
  readonly highlightNeighborsOn?: HighlightNeighborsTrigger
  /**
   * Show a tooltip over the hovered node or edge, or the one focused in the
   * item list. `true` shows the label, or the endpoints of an edge. A function
   * supplies its own content.
   */
  readonly tooltip?: boolean | GraphTooltipContent<N, E>
}

export interface GraphHoverEffectHost<N = unknown, E = unknown> {
  getViewport(): ViewportState
  getInteractionState(): InteractionRenderState
  setInteractionState(state: InteractionRenderState): unknown
  viewSnapshot?(): GraphSnapshot<N, E>
  /** With `onAnyLifecycle`, items focused in the item list get feedback too. */
  pickFocused?(
    fallback?: undefined,
    useRenderedAnchor?: boolean
  ): PickResult<N, E> | null
  onAnyLifecycle?(
    handler: (event: { readonly type: string }) => void
  ): () => void
}

export interface GraphHoverEffects<N = unknown, E = unknown> {
  hover(pick: PickResult<N, E> | null): void
  pan(active: boolean): void
  hideTooltip(): void
  dispose(): void
}

export interface GraphHoverEffectHooks<N = unknown, E = unknown> {
  /** Render the tooltip in the host framework instead of plain DOM. */
  readonly onTooltip?: (item: GraphTooltipItem<N, E> | null) => void
}

type Highlight = Pick<
  InteractionRenderState,
  'highlightedNodeIds' | 'highlightedEdgeIds'
>

function sameHighlight(a: Highlight, b: Highlight): boolean {
  const same = (left: readonly unknown[], right: readonly unknown[]) =>
    left.length === right.length && left.every((id, i) => id === right[i])
  return (
    same(a.highlightedNodeIds, b.highlightedNodeIds) &&
    same(a.highlightedEdgeIds, b.highlightedEdgeIds)
  )
}

function itemKey(pick: PickResult | null): string | null {
  return pick?.type === 'node'
    ? `node:${String(pick.nodeId)}`
    : pick?.type === 'edge'
      ? `edge:${String(pick.edgeId)}`
      : null
}

const SHOW_DELAY_MS = 200
const OFFSET_PX = 12

/** Default tooltip text: a node label, or an edge label with its endpoints. */
export function defaultGraphTooltip<N, E>(
  item: GraphTooltipItem<N, E>,
  graph?: GraphSnapshot<N, E>
): string {
  if (item.type === 'node:tooltip')
    return item.node.label ?? String(item.nodeId)
  const { edge } = item
  const name = (key: string, id: unknown) =>
    graph?.nodes.find((node) => node.key === key)?.label ?? String(id)
  const source = graph?.edges.find((candidate) => candidate.key === edge.key)
  const ends = `${name(edge.sourceKey, edge.sourceId)} ${
    source?.directed === false ? '–' : '→'
  } ${name(edge.targetKey, edge.targetId)}`
  return source?.label ? `${source.label}\n${ends}` : ends
}

/** Apply the tooltip look. CSS variables and the class name allow overrides. */
export function styleGraphTooltip(element: HTMLElement): void {
  element.classList.add('graphspotlight-tooltip')
  element.setAttribute('role', 'tooltip')
  Object.assign(element.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    zIndex: '10',
    boxSizing: 'border-box',
    width: 'max-content',
    maxWidth: 'min(280px, 100%)',
    padding: '6px 10px',
    borderRadius: '6px',
    pointerEvents: 'none',
    whiteSpace: 'pre-line',
    overflowWrap: 'anywhere',
    font: 'var(--graphspotlight-tooltip-font, 13px/1.4 system-ui, sans-serif)',
    color: 'var(--graphspotlight-tooltip-color, #ffffff)',
    background: 'var(--graphspotlight-tooltip-background, #1f2937)',
    boxShadow: 'var(--graphspotlight-tooltip-shadow, 0 2px 8px #0000004d)'
  })
}

/** Place the tooltip next to the pointer and keep it inside the graph. */
export function placeGraphTooltip(
  element: HTMLElement,
  item: GraphTooltipItem
): void {
  const { width, height } = item.viewport
  const { x, y } = item.screenPoint
  const right = x + OFFSET_PX
  const below = y + OFFSET_PX
  const left =
    right + element.offsetWidth <= width
      ? right
      : Math.max(0, Math.min(x, width) - OFFSET_PX - element.offsetWidth)
  const top =
    below + element.offsetHeight <= height
      ? below
      : Math.max(0, Math.min(y, height) - OFFSET_PX - element.offsetHeight)
  // The graph element may not be positioned, so measure where 0, 0 ends up.
  element.style.transform = 'none'
  const origin = element.getBoundingClientRect()
  const from = element.parentElement
    ? graphScreenPoint(element.parentElement, {
        clientX: origin.left,
        clientY: origin.top
      })
    : { x: 0, y: 0 }
  const moveX = Math.round(left - from.x)
  const moveY = Math.round(top - from.y)
  element.style.transform = `translate(${moveX}px, ${moveY}px)`
}

/** Hover feedback shared by the DOM input and the framework components. */
export function createGraphHoverEffects<N, E>(
  surface: HTMLElement,
  host: GraphHoverEffectHost<N, E>,
  options: () => GraphHoverEffectOptions<N, E>,
  hooks: GraphHoverEffectHooks<N, E> = {}
): GraphHoverEffects<N, E> {
  let hovered: PickResult<N, E> | null = null
  let focused: PickResult<N, E> | null = null
  /** A mouse can rest on the graph, so the input that changed last wins. */
  let focusIsLatest = false
  /** The item that has the highlight and the tooltip. */
  let current: PickResult<N, E> | null = null
  let panning = false

  type InlineCursor = { value: string; priority: string }
  let cursor: { before: InlineCursor; written: InlineCursor } | undefined
  let cursorYielded = false
  const updateCursor = (): void => {
    const next =
      options().cursorFeedback === true
        ? panning
          ? 'grabbing'
          : hovered
            ? 'pointer'
            : null
        : null
    if (next === null && !cursor && !cursorYielded) return
    const current = {
      value: surface.style.getPropertyValue('cursor'),
      priority: surface.style.getPropertyPriority('cursor')
    }
    if (
      cursor &&
      (cursor.written.value !== current.value ||
        cursor.written.priority !== current.priority)
    ) {
      cursor = undefined
      cursorYielded = true
    }
    if (next === null) {
      if (cursor)
        surface.style.setProperty(
          'cursor',
          cursor.before.value,
          cursor.before.priority
        )
      cursor = undefined
      cursorYielded = false
      return
    }
    if (cursorYielded) return
    const before = cursor?.before ?? current
    const written = { value: next, priority: before.priority }
    surface.style.setProperty('cursor', written.value, written.priority)
    cursor = { before, written }
  }

  let highlight: { before: Highlight; written: Highlight } | undefined
  /** What the highlight was made from, to notice a new selection or view. */
  let highlightInputs: readonly unknown[] = []
  const nextHighlight = (
    pick: PickResult<N, E> | null
  ): HighlightState | undefined => {
    const { highlightNeighbors, highlightNeighborsOn: on = 'hover' } = options()
    if (!highlightNeighbors) return undefined
    const mode = highlightNeighbors === true ? 'direct' : highlightNeighbors
    const graph = host.viewSnapshot?.()
    if (!graph) return undefined
    if (on !== 'selection' && pick?.type === 'node')
      return highlightNeighborhood(graph, {
        nodeId: pick.nodeId,
        mode,
        source: pick === focused ? 'focus' : 'hover'
      })
    if (on === 'hover') return undefined
    const parts = host
      .getInteractionState()
      .selectedNodeIds.map((nodeId) =>
        highlightNeighborhood(graph, { nodeId, mode })
      )
      .filter(({ highlightedNodeIds }) => highlightedNodeIds.length > 0)
    return parts.length === 0
      ? undefined
      : createHighlightState({
          highlightedNodeIds: parts.flatMap((part) => part.highlightedNodeIds),
          highlightedEdgeIds: parts.flatMap((part) => part.highlightedEdgeIds)
        })
  }
  const updateSelectionHighlight = (): void => {
    const { highlightNeighbors, highlightNeighborsOn = 'hover' } = options()
    const follows = highlightNeighbors && highlightNeighborsOn !== 'hover'
    if (!follows && highlightInputs.length === 0) return
    const graph = follows ? host.viewSnapshot?.() : undefined
    const inputs = follows
      ? [
          highlightNeighbors,
          highlightNeighborsOn,
          graph?.nodes,
          graph?.edges,
          ...host.getInteractionState().selectedNodeIds
        ]
      : []
    if (
      inputs.length === highlightInputs.length &&
      inputs.every((value, i) => value === highlightInputs[i])
    )
      return
    highlightInputs = inputs
    updateHighlight(current)
  }
  const updateHighlight = (pick: PickResult<N, E> | null): void => {
    const next = nextHighlight(pick)
    if (!next && !highlight) return
    const state = host.getInteractionState()
    // A highlight the app set in the meantime replaces ours and stays.
    const owned =
      highlight !== undefined && sameHighlight(highlight.written, state)
    const before = owned ? highlight!.before : state
    highlight = undefined
    if (!next) {
      if (owned)
        host.setInteractionState({
          ...state,
          highlightedNodeIds: before.highlightedNodeIds,
          highlightedEdgeIds: before.highlightedEdgeIds
        })
      return
    }
    host.setInteractionState(highlightToInteractionRenderState(next, state))
    const written = host.getInteractionState()
    highlight = { before, written }
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  let shown = false
  let element: HTMLElement | null = null
  const dismiss = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') hideTooltip()
  }
  const hideTooltip = (): void => {
    if (timer === null && !shown) return
    if (timer !== null) clearTimeout(timer)
    timer = null
    surface.removeEventListener('pointerdown', hideTooltip, true)
    if (!shown) return
    shown = false
    surface.ownerDocument?.removeEventListener('keydown', dismiss, true)
    element?.remove()
    element = null
    hooks.onTooltip?.(null)
  }
  const showTooltip = (): void => {
    timer = null
    const { tooltip } = options()
    const item = tooltipEventFromPick(current, host.getViewport(), {
      trigger: current === focused ? 'focus' : 'hover'
    })
    if (!tooltip || item === null || item.type === 'canvas:tooltip') return
    if (hooks.onTooltip) hooks.onTooltip(item)
    else {
      const content =
        tooltip === true
          ? defaultGraphTooltip(item, host.viewSnapshot?.())
          : tooltip(item)
      if (content === null || content === undefined || content === '') return
      element = surface.ownerDocument.createElement('div')
      styleGraphTooltip(element)
      element.append(content)
      surface.append(element)
      placeGraphTooltip(element, item)
    }
    shown = true
    surface.ownerDocument?.addEventListener('keydown', dismiss, true)
  }

  const update = (): void => {
    const next = focusIsLatest ? (focused ?? hovered) : (hovered ?? focused)
    const changed = itemKey(next) !== itemKey(current)
    const moved =
      next === focused &&
      (next?.screenPoint.x !== current?.screenPoint.x ||
        next?.screenPoint.y !== current?.screenPoint.y)
    // Moving between the body and the label of one item changes nothing.
    if (!changed && !moved) return
    current = next
    if (changed) updateHighlight(next)
    else if (!shown) return
    const delay = shown ? 0 : SHOW_DELAY_MS
    hideTooltip()
    if (next === null || !options().tooltip) return
    // A press before the delay ends means the user wants to act, not read.
    surface.addEventListener('pointerdown', hideTooltip, true)
    if (delay === 0) showTooltip()
    else timer = setTimeout(showTooltip, delay)
  }

  /** The focused item, while the keyboard is in the item list. */
  const readFocus = (): PickResult<N, E> | null => {
    const { tooltip, highlightNeighbors } = options()
    if (!tooltip && !highlightNeighbors) return null
    const root = surface.getRootNode?.() as Document | ShadowRoot | undefined
    const element = root?.activeElement
    return element && element !== surface && isGraphKeyTarget(surface, element)
      ? (host.pickFocused?.(undefined, true) ?? null)
      : null
  }
  const updateFocus = (): void => {
    const next = readFocus()
    if (next === null && focused === null) return
    if (itemKey(next) !== itemKey(focused)) focusIsLatest = true
    focused = next
    update()
  }
  const unsubscribe = host.onAnyLifecycle?.(({ type }) => {
    if (type !== 'render:after') return
    updateFocus()
    updateSelectionHighlight()
  })
  // The item can have the focus state before the list gets the keyboard focus.
  surface.addEventListener?.('focusin', updateFocus)

  return {
    hover(pick) {
      const next = itemKey(pick) === null ? null : pick
      if (itemKey(next) !== itemKey(hovered)) focusIsLatest = false
      hovered = next
      updateCursor()
      update()
    },
    pan(active) {
      panning = active
      if (active) hideTooltip()
      updateCursor()
    },
    hideTooltip,
    dispose() {
      unsubscribe?.()
      surface.removeEventListener?.('focusin', updateFocus)
      hovered = focused = current = null
      panning = false
      hideTooltip()
      if (cursor) updateCursor()
    }
  }
}
