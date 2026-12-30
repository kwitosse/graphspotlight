import type { GraphSnapshot } from '@graphspotlight/core'
import type {
  GraphItemLabel,
  GraphItemRef,
  InteractionRenderState,
  PickResult,
  ViewportState
} from '@graphspotlight/renderer'
import {
  createHighlightState,
  highlightNeighborhood,
  highlightToInteractionRenderState,
  type NeighborhoodHighlightMode
} from './highlight.js'
import { isGraphKeyTarget } from './input-target.js'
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

/** How the default tooltip reads and looks, for hosts that render their own. */
export interface GraphTooltipLook {
  text<N, E>(item: GraphTooltipItem<N, E>, graph?: GraphSnapshot<N, E>): string
  style(element: HTMLElement): void
  place(
    element: HTMLElement,
    item: GraphTooltipItem,
    place?: GraphTooltipPlace
  ): void
}

/** The part of the hover effects that loads with `hover-details.ts`. */
export interface GraphHoverDetails<N = unknown, E = unknown> extends Omit<
  GraphHoverEffects<N, E>,
  'pan'
> {
  /** Reads the focus and the selection of a graph that is already drawn. */
  refresh(): void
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
    place?: GraphTooltipPlace,
    look?: GraphTooltipLook
  ) => void
  /**
   * With `onTooltip`: true while the host shows the default text, which must not
   * repeat a label that is on screen.
   */
  readonly showsDefaultText?: () => boolean
}

/**
 * What the code that loads later needs from the first download. An import from
 * there would make esbuild split the first download into more files, which
 * compress worse.
 */
const tools = {
  createHighlightState,
  highlightNeighborhood,
  highlightToInteractionRenderState,
  isGraphKeyTarget,
  tooltipEventFromPick
}
export type GraphHoverTools = typeof tools

// Kept after loading, so that later graphs start without a delay.
let detailsModule: typeof import('./hover-details.js') | undefined

/** Loads the code for tooltips and neighbor highlights before it is needed. */
export async function loadGraphHoverDetails(): Promise<void> {
  detailsModule ??= await import('./hover-details.js')
}

/**
 * Hover feedback shared by the DOM input and the framework components. The
 * cursor is always there. Tooltips and highlights load when an app turns them
 * on, which is long before a person has moved the pointer onto an item.
 */
export function createGraphHoverEffects<N, E>(
  surface: HTMLElement,
  host: GraphHoverEffectHost<N, E>,
  options: () => GraphHoverEffectOptions<N, E>,
  hooks: GraphHoverEffectHooks<N, E> = {}
): GraphHoverEffects<N, E> {
  let hovered: PickResult<N, E> | null = null
  let panning = false
  let details: GraphHoverDetails<N, E> | undefined
  let loading = false
  let disposed = false

  const start = (isNew = false): void => {
    if (details || disposed) return
    const { tooltip, highlightNeighbors } = options()
    if (!tooltip && !highlightNeighbors) return
    if (detailsModule) {
      stopWaiting?.()
      details = detailsModule.createGraphHoverDetails(
        surface,
        host,
        options,
        hooks,
        tools
      )
      if (!isNew) details.refresh()
      if (hovered) details.hover(hovered)
    } else if (!loading) {
      loading = true
      loadGraphHoverDetails().then(
        () => start(),
        (error: unknown) => {
          // Tried again with the next frame or movement.
          loading = false
          globalThis.console?.warn(
            'GraphSpotlight could not load the code for tooltips and highlights.',
            error
          )
        }
      )
    }
  }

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

  const stopWaiting = host.onAnyLifecycle?.(({ type }) => {
    // Options can change at any time, and a selection has its own highlight.
    if (type === 'render:after') start()
  })
  start(true)

  return {
    hover(pick) {
      hovered = pick?.type === 'node' || pick?.type === 'edge' ? pick : null
      updateCursor()
      if (details) details.hover(pick)
      else start()
    },
    pan(active) {
      panning = active
      if (active) details?.hideTooltip()
      updateCursor()
    },
    hideTooltip() {
      details?.hideTooltip()
    },
    dispose() {
      disposed = true
      stopWaiting?.()
      details?.dispose()
      hovered = null
      panning = false
      if (cursor) updateCursor()
    }
  }
}
