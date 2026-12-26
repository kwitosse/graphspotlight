import * as React from 'react'
import type { GraphSnapshot } from '@graphspotlight/core'
import {
  defaultGraphTooltip,
  placeGraphTooltip,
  styleGraphTooltip,
  type GraphTooltipItem,
  type GraphTooltipPlace
} from '@graphspotlight/interactions'

/** Returns the tooltip content for an item, or null for no tooltip. */
export type GraphTooltipRender<NodeData = unknown, EdgeData = unknown> = (
  item: GraphTooltipItem<NodeData, EdgeData>
) => React.ReactNode

interface TooltipState<NodeData, EdgeData> {
  readonly item: GraphTooltipItem<NodeData, EdgeData>
  readonly graph: GraphSnapshot<NodeData, EdgeData>
  readonly place: GraphTooltipPlace | undefined
}

export interface TooltipStore<NodeData, EdgeData> {
  get(): TooltipState<NodeData, EdgeData> | null
  set(state: TooltipState<NodeData, EdgeData> | null): void
  subscribe(listener: () => void): () => void
}

/** Keeps hover updates out of the Graph render. */
export function createTooltipStore<N, E>(): TooltipStore<N, E> {
  let state: TooltipState<N, E> | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(next) {
      state = next
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}

export function GraphTooltip<N, E>(props: {
  readonly store: TooltipStore<N, E>
  readonly render: true | GraphTooltipRender<N, E>
}): React.ReactElement | null {
  const { store, render } = props
  const state = React.useSyncExternalStore(
    store.subscribe,
    store.get,
    () => null
  )
  const item = state?.item
  // Runs when the element attaches, before the browser paints.
  const place = React.useCallback(
    (element: HTMLDivElement | null) => {
      if (element === null || item === undefined) return
      styleGraphTooltip(element)
      placeGraphTooltip(element, item, state?.place)
    },
    [item, state?.place]
  )
  if (state === null) return null
  const content =
    render === true
      ? defaultGraphTooltip(state.item, state.graph)
      : render(state.item)
  if (content === null || content === undefined || content === false)
    return null
  return React.createElement('div', { ref: place }, content)
}
