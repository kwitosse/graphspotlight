import type { GraphSnapshot } from '@graphspotlight/core'
import {
  graphScreenPoint,
  type GraphItemLabel,
  type GraphItemRef,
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
   * Show a tooltip beside the hovered node or at the hovered edge, or for the
   * one focused in the item list. `true` shows the label, or the endpoints of an
   * edge. It stays away from a node whose whole label is already on screen. A
   * function supplies its own content.
   */
  readonly tooltip?: boolean | GraphTooltipContent<N, E>
}

interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** Where the engine says that an item and its labels are on screen. */
export interface GraphTooltipPlace {
  readonly bounds: Box
  readonly labels: readonly GraphItemLabel[]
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
  /** Without it, the tooltip sits at the pointer. */
  getItemPlace?(item: GraphItemRef): GraphTooltipPlace | null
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
  readonly onTooltip?: (
    item: GraphTooltipItem<N, E> | null,
    place?: GraphTooltipPlace
  ) => void
  /**
   * With `onTooltip`: true while the host shows the default text, which must not
   * repeat a label that is on screen.
   */
  readonly showsDefaultText?: () => boolean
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
/** Time to move the pointer from an item onto its tooltip. */
const HIDE_DELAY_MS = 300
const OFFSET_PX = 12
/** Items this close to the tooltip can lie on the way to it. */
const REACH_PX = 16
const TOOLTIP_CLASS = 'graphspotlight-tooltip'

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
  element.classList.add(TOOLTIP_CLASS)
  // Graph input leaves it alone, except that the wheel still zooms.
  element.setAttribute('data-graphora-layer', 'tooltip')
  element.setAttribute('data-graphora-wheel', 'graph')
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
    pointerEvents: 'auto',
    whiteSpace: 'pre-line',
    overflowWrap: 'anywhere',
    font: 'var(--graphspotlight-tooltip-font, 13px/1.4 system-ui, sans-serif)',
    color: 'var(--graphspotlight-tooltip-color, #ffffff)',
    background: 'var(--graphspotlight-tooltip-background, #1f2937)',
    boxShadow: 'var(--graphspotlight-tooltip-shadow, 0 2px 8px #0000004d)'
  })
}

/** Farther than this from the pointer, a tooltip is hard to reach. */
const MAX_DISTANCE_PX = 200
const LABEL_GAP_PX = 4

/**
 * A place beside a node that covers neither the node nor its labels, or null
 * when there is no room or the node is so large that it would be far away.
 */
function besideNode(
  { bounds, labels }: GraphTooltipPlace,
  { screenPoint: { x, y }, viewport }: GraphTooltipItem,
  width: number,
  height: number
): { left: number; top: number } | null {
  const boxes = [bounds, ...labels.map((label) => label.bounds)]
  const least = (side: 'left' | 'top') =>
    Math.min(...boxes.map((box) => box[side]))
  const most = (side: 'right' | 'bottom') =>
    Math.max(...boxes.map((box) => box[side]))
  const middle = (bounds.top + bounds.bottom - height) / 2
  // A wide name below a small node leaves room beside the node itself.
  const above =
    Math.min(...labels.map((label) => label.bounds.top)) - LABEL_GAP_PX - height
  const right = bounds.right + OFFSET_PX
  const left = bounds.left - OFFSET_PX - width
  const center = (bounds.left + bounds.right - width) / 2
  const places = [
    { left: right, top: middle },
    { left: right, top: above },
    { left, top: middle },
    { left, top: above },
    { left: most('right') + OFFSET_PX, top: middle },
    { left: least('left') - OFFSET_PX - width, top: middle },
    { left: center, top: least('top') - OFFSET_PX - height },
    { left: center, top: most('bottom') + OFFSET_PX }
  ]
  return (
    places.find((place) => {
      const end = { x: place.left + width, y: place.top + height }
      return (
        place.left >= 0 &&
        place.top >= 0 &&
        end.x <= viewport.width &&
        end.y <= viewport.height &&
        Math.hypot(
          Math.max(place.left - x, 0, x - end.x),
          Math.max(place.top - y, 0, y - end.y)
        ) <= MAX_DISTANCE_PX &&
        boxes.every(
          (box) =>
            place.left >= box.right ||
            end.x <= box.left ||
            place.top >= box.bottom ||
            end.y <= box.top
        )
      )
    }) ?? null
  )
}

/**
 * Place the tooltip beside its node, or next to the pointer without a place, and
 * keep it inside the graph.
 */
export function placeGraphTooltip(
  element: HTMLElement,
  item: GraphTooltipItem,
  place?: GraphTooltipPlace
): void {
  const { width, height } = item.viewport
  const { x, y } = item.screenPoint
  const { offsetWidth, offsetHeight } = element
  const right = x + OFFSET_PX
  const below = y + OFFSET_PX
  const { left, top } = (place &&
    item.type === 'node:tooltip' &&
    besideNode(place, item, offsetWidth, offsetHeight)) || {
    left:
      right + offsetWidth <= width
        ? right
        : Math.max(0, Math.min(x, width) - OFFSET_PX - offsetWidth),
    top:
      below + offsetHeight <= height
        ? below
        : Math.max(0, Math.min(y, height) - OFFSET_PX - offsetHeight)
  }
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
  /** The item in the tooltip, or the one that waits for it. */
  let described: PickResult<N, E> | null = null
  let element: HTMLElement | null = null
  /** Runs while the pointer may be on its way to the tooltip. */
  let holdTimer: ReturnType<typeof setTimeout> | null = null
  let overTooltip = false
  const tooltipAt = (target: EventTarget | null): boolean =>
    (target as Element | null)?.closest?.(`.${TOOLTIP_CLASS}`)
      ?.parentElement === surface
  const dismiss = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') hideTooltip()
  }
  const onPress = (event: Event): void => {
    // Its text can be selected, and own content can have links.
    if (!tooltipAt(event.target)) hideTooltip()
  }
  const onPointerOver = (event: Event): void => {
    overTooltip = tooltipAt(event.target)
    if (overTooltip) stopHold()
    else if (itemKey(current) !== itemKey(described)) holdTooltip()
  }
  const onPointerLeave = (): void => {
    if (!overTooltip) return
    overTooltip = false
    if (itemKey(current) !== itemKey(described)) holdTooltip()
  }
  const stopHold = (): void => {
    if (holdTimer !== null) clearTimeout(holdTimer)
    holdTimer = null
  }
  const holdTooltip = (): void => {
    if (!overTooltip) holdTimer ??= setTimeout(replaceTooltip, HIDE_DELAY_MS)
  }
  const hideTooltip = (): void => {
    if (timer === null && !shown) return
    if (timer !== null) clearTimeout(timer)
    timer = null
    stopHold()
    surface.removeEventListener('pointerdown', onPress, true)
    if (!shown) return
    shown = false
    overTooltip = false
    surface.removeEventListener('pointerover', onPointerOver)
    surface.removeEventListener('pointerleave', onPointerLeave)
    surface.ownerDocument?.removeEventListener('keydown', dismiss, true)
    element?.remove()
    element = null
    hooks.onTooltip?.(null)
  }
  const placeOf = (pick: PickResult<N, E> | null) =>
    (pick?.type === 'node'
      ? host.getItemPlace?.({ type: 'node', id: pick.nodeId })
      : undefined) ?? undefined
  const ownText = (): boolean =>
    hooks.onTooltip
      ? hooks.showsDefaultText?.() !== true
      : options().tooltip !== true
  /** The default text of a node is its label, which can be on screen already. */
  const repeatsLabel = (pick: PickResult<N, E> | null): boolean => {
    if (pick?.type !== 'node' || ownText()) return false
    const text = pick.node.label ?? String(pick.nodeId)
    return (
      placeOf(pick)?.labels.some(
        (label) => label.complete && label.text === text
      ) === true
    )
  }
  const showTooltip = (): void => {
    timer = null
    const { tooltip } = options()
    if (!tooltip || repeatsLabel(current)) return
    const place = placeOf(current)
    const item = tooltipEventFromPick(current, host.getViewport(), {
      trigger: current === focused ? 'focus' : 'hover',
      ...(place && { anchor: { type: 'node', bounds: place.bounds } })
    })
    if (item === null || item.type === 'canvas:tooltip') return
    if (hooks.onTooltip) hooks.onTooltip(item, place)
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
      placeGraphTooltip(element, item, place)
    }
    shown = true
    surface.addEventListener('pointerover', onPointerOver)
    surface.addEventListener('pointerleave', onPointerLeave)
    surface.ownerDocument?.addEventListener('keydown', dismiss, true)
  }
  const replaceTooltip = (): void => {
    // The label of a hovered node can appear with the next frame.
    const waits = current?.type === 'node' && host.getItemPlace && !ownText()
    const delay = shown && !waits ? 0 : SHOW_DELAY_MS
    hideTooltip()
    described = current
    if (current === null || !options().tooltip) return
    // A press before the delay ends means the user wants to act, not read.
    surface.addEventListener('pointerdown', onPress, true)
    if (delay === 0) showTooltip()
    else timer = setTimeout(showTooltip, delay)
  }
  /** True when an item can lie between the described one and its tooltip. */
  const isNearTooltip = ({ screenPoint: { x, y } }: PickResult<N, E>) => {
    const box = surface
      .querySelector(`:scope > .${TOOLTIP_CLASS}`)
      ?.getBoundingClientRect()
    if (!box) return false
    const from = graphScreenPoint(surface, {
      clientX: box.left,
      clientY: box.top
    })
    const to = graphScreenPoint(surface, {
      clientX: box.right,
      clientY: box.bottom
    })
    return (
      x > from.x - REACH_PX &&
      x < to.x + REACH_PX &&
      y > from.y - REACH_PX &&
      y < to.y + REACH_PX
    )
  }
  /** The pointer can move onto the tooltip without closing it (WCAG 1.4.13). */
  const keepsTooltip = (byPointer: boolean): boolean =>
    shown &&
    Boolean(options().tooltip) &&
    (current === null
      ? byPointer || overTooltip
      : byPointer && isNearTooltip(current))
  let checkedGraph: GraphSnapshot<N, E> | undefined
  /** A tooltip that stays open must not outlive its item. */
  const hideWithItem = (): void => {
    if (!shown || (!overTooltip && holdTimer === null)) return
    const graph = host.viewSnapshot?.()
    if (!graph || graph === checkedGraph) return
    checkedGraph = graph
    const key = itemKey(described)
    const exists =
      described?.type === 'node'
        ? graph.nodes.some(({ id }) => `node:${String(id)}` === key)
        : graph.edges.some(({ id }) => `edge:${String(id)}` === key)
    if (!exists) hideTooltip()
  }

  const update = (byPointer = false): void => {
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
    if (shown && !moved && itemKey(next) === itemKey(described)) stopHold()
    else if (keepsTooltip(byPointer)) holdTooltip()
    else replaceTooltip()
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
    hideWithItem()
    if (shown && repeatsLabel(described)) hideTooltip()
  })
  // The item can have the focus state before the list gets the keyboard focus.
  surface.addEventListener?.('focusin', updateFocus)

  return {
    hover(pick) {
      const next = itemKey(pick) === null ? null : pick
      if (itemKey(next) !== itemKey(hovered)) focusIsLatest = false
      hovered = next
      updateCursor()
      update(true)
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
