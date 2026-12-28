import * as React from 'react'
import type { GraphNodeContent, GraphStyleRules } from '@graphspotlight/engine'
import {
  cardRules,
  cardTheme,
  cardVisuals,
  type Card,
  type NodeContentStore
} from '@graphspotlight/engine/internal'
import type {
  CanvasVisualsOptions,
  RenderThemeInput
} from '@graphspotlight/renderer'
import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'
import { CardContext } from './rows.js'

export type GraphNodeRender<NodeData = unknown> = (
  node: GraphNodeContent<NodeData>
) => React.ReactNode

/** The Canvas keeps the edges. It draws no body, label or pin below a card. */
export function useNodeContentLook<NodeData, EdgeData>(
  enabled: boolean,
  visuals: CanvasVisualsOptions<NodeData, EdgeData> | undefined,
  styleRules: GraphStyleRules<NodeData, EdgeData> | undefined,
  theme: RenderThemeInput | undefined
) {
  const look = React.useMemo(
    () => (enabled ? cardVisuals(visuals) : visuals),
    [enabled, visuals]
  )
  const rules = React.useMemo(
    () => (enabled ? cardRules(styleRules) : styleRules),
    [enabled, styleRules]
  )
  const colors = React.useMemo(
    () => (enabled ? cardTheme(theme) : theme),
    [enabled, theme]
  )
  return { visuals: look, styleRules: rules, theme: colors }
}

const CardView = React.memo(function CardView<NodeData>({
  card,
  render,
  rows,
  observe
}: {
  readonly card: Card<NodeData>
  readonly render: GraphNodeRender<NodeData>
  readonly rows: NodeContentStore<NodeData>['rows']
  readonly observe: (key: string, element: HTMLElement | null) => void
}) {
  const ref = React.useCallback(
    (element: HTMLElement | null) => observe(card.key, element),
    [observe, card.key]
  )
  const { id, label, data, selected, hovered, pinned } = card
  const context = React.useMemo(
    () => ({ id, nodeSelected: selected, rows }),
    [id, selected, rows]
  )
  return React.createElement(
    'div',
    {
      ref,
      [CARD_ATTRIBUTE]: '',
      'data-selected': selected || undefined,
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        width: 'max-content',
        transform: `translate(${card.x}px,${card.y}px) translate(-50%,-50%)`,
        opacity: card.opacity,
        visibility: card.placed ? 'visible' : 'hidden',
        pointerEvents: 'auto',
        // A drag moves the card instead of selecting its text.
        userSelect: 'none',
        WebkitUserSelect: 'none',
        outline:
          selected || card.focused ? `2px solid ${card.ring}` : undefined,
        outlineOffset: 2,
        zIndex: selected || hovered ? 1 : undefined
      }
    },
    React.createElement(
      CardContext.Provider,
      { value: context },
      render({ id, label, data, selected, hovered, pinned })
    )
  )
}) as <NodeData>(props: {
  readonly key: string
  readonly card: Card<NodeData>
  readonly render: GraphNodeRender<NodeData>
  readonly rows: NodeContentStore<NodeData>['rows']
  readonly observe: (key: string, element: HTMLElement | null) => void
}) => React.ReactElement

/** The cards of `renderNode`, placed over the Canvas. */
export function NodeContent<NodeData>({
  store,
  render
}: {
  readonly store: NodeContentStore<NodeData>
  readonly render: GraphNodeRender<NodeData>
}): React.ReactElement {
  const cards = React.useSyncExternalStore(
    store.subscribe,
    store.get,
    store.get
  )
  const elements = React.useRef(new Map<string, HTMLElement>()).current
  const observer = React.useRef<ResizeObserver | null>(null)
  const observe = React.useCallback(
    (key: string, element: HTMLElement | null) => {
      const old = elements.get(key)
      if (old && old !== element) observer.current?.unobserve(old)
      if (element) {
        elements.set(key, element)
        observer.current?.observe(element)
      } else elements.delete(key)
    },
    [elements]
  )
  React.useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const current = new ResizeObserver((entries) =>
      store.measured(elements, new Set(entries.map(({ target }) => target)))
    )
    observer.current = current
    for (const element of elements.values()) current.observe(element)
    return () => {
      current.disconnect()
      observer.current = null
    }
  }, [store, elements])
  // Before the browser paints, so that no frame shows a wrong size.
  const mounted = cards.length
  const keys = React.useMemo(
    () => cards.map(({ key }) => key).join('\n'),
    [cards]
  )
  // React warns about layout effects on a server. The import must not look at the
  // page, and the choice never changes while a component is mounted.
  const useSizeEffect =
    typeof document === 'undefined' ? React.useEffect : React.useLayoutEffect
  useSizeEffect(() => {
    if (mounted > 0) store.measured(elements)
  }, [store, elements, mounted, keys])
  return React.createElement(
    'div',
    {
      onScrollCapture: ({ target, currentTarget }: React.UIEvent) => {
        // The browser scrolls to a focused element, but here the camera moves.
        if (target === currentTarget) currentTarget.scrollTo(0, 0)
        else store.currentRows()?.touch()
      },
      style: {
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        // Above the drawing, below the buttons and panels.
        zIndex: 1
      }
    },
    React.createElement(
      'div',
      {
        ref: store.attach,
        style: {
          position: 'absolute',
          left: 0,
          top: 0,
          transformOrigin: '0 0'
        }
      },
      cards.map((card) =>
        React.createElement(CardView<NodeData>, {
          key: card.key,
          card,
          render,
          rows: store.rows,
          observe
        })
      )
    )
  )
}
