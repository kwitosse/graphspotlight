import * as React from 'react'
import type { GraphNodeContent, GraphStyleRules } from '@graphspotlight/engine'
import {
  CARD_GROUP_STYLE,
  CARD_STYLE,
  cardRules,
  cardTheme,
  cardVisuals,
  isSameContent,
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

interface CardViewProps<NodeData> {
  readonly cardKey: string
  readonly store: NodeContentStore<NodeData>
  readonly render: GraphNodeRender<NodeData>
  readonly observe: (key: string, element: HTMLElement | null) => void
}

interface CardGroupProps<NodeData> extends Omit<
  CardViewProps<NodeData>,
  'cardKey'
> {
  readonly keys: readonly string[]
}

/** The store places it, so it renders only when its content changes. */
const CardView = React.memo(function CardView<NodeData>({
  cardKey,
  store,
  render,
  observe
}: CardViewProps<NodeData>) {
  // Each card listens for itself. React would compare all of them otherwise.
  const subscribe = React.useCallback(
    (listener: () => void) => store.subscribeCard(cardKey, listener),
    [store, cardKey]
  )
  const [read] = React.useState(() => createReader(store, cardKey))
  const { id, label, data, selected, hovered, pinned } =
    React.useSyncExternalStore(subscribe, read, read)
  const ref = React.useCallback(
    (element: HTMLElement | null) => observe(cardKey, element),
    [observe, cardKey]
  )
  const { rows } = store
  const context = React.useMemo(
    () => ({ id, nodeSelected: selected, rows }),
    [id, selected, rows]
  )
  return React.createElement(
    'div',
    { ref, [CARD_ATTRIBUTE]: '', style: CARD_STYLE },
    React.createElement(
      CardContext.Provider,
      { value: context },
      render({ id, label, data, selected, hovered, pinned })
    )
  )
}) as <NodeData>(
  props: CardViewProps<NodeData> & { readonly key: string }
) => React.ReactElement

const CardGroupView = React.memo(function CardGroupView<NodeData>({
  keys,
  ...props
}: CardGroupProps<NodeData>) {
  return React.createElement(
    'div',
    { style: CARD_GROUP_STYLE },
    keys.map((key) =>
      React.createElement(CardView<NodeData>, { key, cardKey: key, ...props })
    )
  )
}) as <NodeData>(
  props: CardGroupProps<NodeData> & { readonly key: string }
) => React.ReactElement

/** Keeps the last content, because a node can be gone before its card is. */
function createReader<NodeData>(
  store: NodeContentStore<NodeData>,
  key: string
): () => Card<NodeData> {
  let last = store.card(key)!
  return () => {
    const next = store.card(key)
    if (next && !isSameContent(last, next)) last = next
    return last
  }
}

/** The cards of `renderNode`, placed over the Canvas. */
export function NodeContent<NodeData>({
  store,
  render
}: {
  readonly store: NodeContentStore<NodeData>
  readonly render: GraphNodeRender<NodeData>
}): React.ReactElement {
  const groups = React.useSyncExternalStore(
    store.subscribe,
    store.groups,
    store.groups
  )
  const elements = React.useRef(new Map<string, HTMLElement>()).current
  const observer = React.useRef<ResizeObserver | null>(null)
  const observe = React.useCallback(
    (key: string, element: HTMLElement | null) => {
      const old = elements.get(key)
      if (old && old !== element) observer.current?.unobserve(old)
      store.attachCard(key, element)
      if (element) {
        elements.set(key, element)
        observer.current?.observe(element)
      } else elements.delete(key)
    },
    [store, elements]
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
  // React warns about layout effects on a server. The import must not look at the
  // page, and the choice never changes while a component is mounted.
  const useSizeEffect =
    typeof document === 'undefined' ? React.useEffect : React.useLayoutEffect
  useSizeEffect(() => {
    if (groups.length > 0) store.measured(elements)
  }, [store, elements, groups])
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
      groups.map(({ key, keys }) =>
        React.createElement(CardGroupView<NodeData>, {
          key,
          keys,
          store,
          render,
          observe
        })
      )
    )
  )
}
