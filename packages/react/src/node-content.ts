import * as React from 'react'
import type { GraphId } from '@graphspotlight/core'
import type {
  GraphEngine,
  GraphStyleRules,
  NodeStyleRule
} from '@graphspotlight/engine'
import { isGroupViewNode } from '@graphspotlight/engine/internal'
import type { MinimapLayerRegistrar } from '@graphspotlight/layer-minimap'
import type {
  CanvasNodeVisual,
  CanvasVisualsOptions,
  GraphLayerContext,
  RenderNode,
  RenderThemeInput
} from '@graphspotlight/renderer'
import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'

/** What `renderNode` knows about the node it draws. */
export interface GraphNodeContent<NodeData = unknown> {
  readonly id: GraphId
  readonly label: string | null
  readonly data: NodeData | undefined
  readonly selected: boolean
  readonly hovered: boolean
  /** Cards get no marker unless your theme sets `pin`, so draw your own. */
  readonly pinned: boolean
}

export type GraphNodeRender<NodeData = unknown> = (
  node: GraphNodeContent<NodeData>
) => React.ReactNode

interface Card<NodeData> extends GraphNodeContent<NodeData> {
  readonly key: string
  readonly x: number
  readonly y: number
  readonly opacity: number
  readonly focused: boolean
  readonly ring: string
  readonly placed: boolean
}

export interface NodeContentStore<NodeData> {
  readonly get: () => readonly Card<NodeData>[]
  readonly subscribe: (listener: () => void) => () => void
  /** Moves the layer with the camera without rendering React. */
  attach(element: HTMLElement | null): void
  /** Called by the component after React has written the cards. */
  measured(cards: ReadonlyMap<string, HTMLElement>): void
  /**
   * Connects the store to an engine. `onNewSizes` runs once the first cards
   * have their sizes, and again after nodes that came later were measured, so
   * that a layout can keep them apart.
   */
  connect(
    engine: GraphEngine<NodeData, unknown>,
    layers: MinimapLayerRegistrar<NodeData, unknown>,
    onNewSizes: (first: boolean) => void
  ): () => void
}

/** Above this number, only cards near the visible area are in the document. */
const MOUNT_ALL_UP_TO = 200
const OVERSCAN = 200

export function createNodeContentStore<NodeData>(): NodeContentStore<NodeData> {
  let cards: readonly Card<NodeData>[] = []
  let element: HTMLElement | null = null
  let transform = ''
  let engine: GraphEngine<NodeData, unknown> | null = null
  let onNewSizes: ((first: boolean) => void) | null = null
  let isFirst = true
  const listeners = new Set<() => void>()

  const publish = (next: readonly Card<NodeData>[]) => {
    if (
      next.length === cards.length &&
      next.every((card, i) => card === cards[i])
    )
      return
    cards = next
    for (const listener of [...listeners]) listener()
  }

  const update = ({
    snapshot,
    viewport
  }: GraphLayerContext<NodeData, unknown>) => {
    const { zoom, center, width, height } = viewport
    transform = `matrix(${zoom},0,0,${zoom},${width / 2 - center.x * zoom},${height / 2 - center.y * zoom})`
    if (element) element.style.transform = transform
    const { interaction } = snapshot
    const selected = new Set(interaction.selectedNodeIds.map(String))
    const near = (node: RenderNode<NodeData>) =>
      Math.abs(node.position.x - center.x) * zoom <
        width / 2 + OVERSCAN + (node.size.width / 2) * zoom &&
      Math.abs(node.position.y - center.y) * zoom <
        height / 2 + OVERSCAN + (node.size.height / 2) * zoom
    const own = snapshot.nodes.filter(
      (node) => node.style.visible && !isGroupViewNode(node.key)
    )
    const wanted = own.length <= MOUNT_ALL_UP_TO ? own : own.filter(near)
    const previous = new Map(cards.map((card) => [card.key, card]))
    publish(
      wanted.map((node) => {
        const next: Card<NodeData> = {
          key: node.key,
          id: node.id,
          label: node.label ?? null,
          data: node.data,
          selected: selected.has(node.key),
          hovered: String(interaction.hoveredNodeId) === node.key,
          pinned: engine?.isNodePinned(node.key) === true,
          focused: String(interaction.focusedNodeId) === node.key,
          x: node.position.x,
          y: node.position.y,
          opacity: node.style.opacity,
          ring: node.style.stroke,
          placed: !node.needsLayout
        }
        const old = previous.get(node.key)
        return old &&
          (Object.keys(next) as (keyof typeof next)[]).every(
            (name) => old[name] === next[name]
          )
          ? old
          : next
      })
    )
  }

  return {
    get: () => cards,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    attach(next) {
      element = next
      if (element) element.style.transform = transform
    },
    measured(elements) {
      if (!engine) return
      const ids = new Map(cards.map(({ key, id }) => [key, id]))
      const known = new Map(
        engine
          .getNodeMeasurements()
          .map((size) => [String(size.id), size] as const)
      )
      const updates: { id: GraphId; width: number; height: number }[] = []
      for (const [key, card] of elements) {
        const id = ids.get(key)
        // Offsets are free of the camera zoom. A hidden page has no sizes.
        const { offsetWidth: width, offsetHeight: height } = card
        const old = known.get(key)
        if (
          id !== undefined &&
          width > 0 &&
          height > 0 &&
          (old?.width !== width || old.height !== height)
        )
          updates.push({ id, width, height })
      }
      // Cards of a large graph that are not mounted yet get the largest size,
      // so that the layout leaves enough room for them.
      if (updates.length > 0 && isFirst) {
        const mounted = new Set(elements.keys())
        const width = Math.max(...updates.map((size) => size.width))
        const height = Math.max(...updates.map((size) => size.height))
        for (const { id, key } of engine.snapshot().nodes)
          if (!mounted.has(key) && !known.has(key))
            updates.push({ id, width, height })
      }
      const hasNew = updates.some(({ id }) => !known.has(String(id)))
      if (updates.length > 0) engine.updateNodeMeasurements(updates)
      const first = isFirst
      isFirst = false
      if (first || hasNew) onNewSizes?.(first)
    },
    connect(nextEngine, layers, callback) {
      engine = nextEngine
      onNewSizes = callback
      isFirst = true
      const handle = layers.addLayer({
        id: 'graphspotlight-node-content',
        type: 'html',
        coordinates: 'screen',
        input: 'pass-through',
        mount(_root, context) {
          update(context)
        },
        update(_root, context) {
          update(context)
        }
      })
      if (nextEngine.snapshot().nodes.length === 0) {
        isFirst = false
        callback(true)
      } else nextEngine.render()
      return () => {
        handle.dispose()
        if (engine !== nextEngine) return
        engine = null
        onNewSizes = null
        publish([])
      }
    }
  }
}

const NOTHING: CanvasNodeVisual = {
  measuredBody: 'replace',
  bounds: ({ size }) => ({
    minX: -size.width / 2,
    minY: -size.height / 2,
    maxX: size.width / 2,
    maxY: size.height / 2
  }),
  draw() {},
  hitTest: ({ x, y }, { node }) =>
    Math.abs(x) <= node.size.width / 2 && Math.abs(y) <= node.size.height / 2
}
const HIDDEN_LABELS: NodeStyleRule = {
  id: 'graphspotlight-node-content',
  when: (node) => !isGroupViewNode(node.key),
  appearance: { label: { visible: false } }
}

/** The Canvas keeps the edges. It draws no body, label or pin below a card. */
export function useNodeContentLook<NodeData, EdgeData>(
  enabled: boolean,
  visuals: CanvasVisualsOptions<NodeData, EdgeData> | undefined,
  styleRules: GraphStyleRules<NodeData, EdgeData> | undefined,
  theme: RenderThemeInput | undefined
) {
  const look = React.useMemo(
    (): CanvasVisualsOptions<NodeData, EdgeData> | undefined =>
      enabled
        ? {
            ...visuals,
            node: (node, snapshot) =>
              isGroupViewNode(node.key)
                ? (visuals?.node?.(node, snapshot) ?? null)
                : (NOTHING as CanvasNodeVisual<NodeData, EdgeData>)
          }
        : visuals,
    [enabled, visuals]
  )
  const rules = React.useMemo(
    (): GraphStyleRules<NodeData, EdgeData> | undefined =>
      enabled
        ? {
            ...styleRules,
            nodes: [...(styleRules?.nodes ?? []), HIDDEN_LABELS]
          }
        : styleRules,
    [enabled, styleRules]
  )
  // A marker below the card would stick out at its corner.
  const colors = React.useMemo(
    (): RenderThemeInput | undefined =>
      enabled && theme?.pin === undefined ? { ...theme, pin: false } : theme,
    [enabled, theme]
  )
  return { visuals: look, styleRules: rules, theme: colors }
}

const CardView = React.memo(function CardView<NodeData>({
  card,
  render,
  observe
}: {
  readonly card: Card<NodeData>
  readonly render: GraphNodeRender<NodeData>
  readonly observe: (key: string, element: HTMLElement | null) => void
}) {
  const ref = React.useCallback(
    (element: HTMLElement | null) => observe(card.key, element),
    [observe, card.key]
  )
  const { id, label, data, selected, hovered, pinned } = card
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
    render({ id, label, data, selected, hovered, pinned })
  )
}) as <NodeData>(props: {
  readonly key: string
  readonly card: Card<NodeData>
  readonly render: GraphNodeRender<NodeData>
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
    const current = new ResizeObserver(() => store.measured(elements))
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
          observe
        })
      )
    )
  )
}
