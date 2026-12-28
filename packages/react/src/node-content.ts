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
import {
  CardContext,
  rowIdAt,
  type createGraphRows,
  type GraphRows,
  type RowProps
} from './rows.js'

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
  /**
   * Called by the component after React has written the cards. Reads the sizes
   * of those that are `resized` or have none yet. Reading all of them would lay
   * out the page in the middle of a camera move.
   */
  measured(
    cards: ReadonlyMap<string, HTMLElement>,
    resized?: ReadonlySet<Element>
  ): void
  /**
   * A new graph drops all sizes, but nothing measures cards that stay the same.
   * Call it before a layout of that graph.
   */
  keepSizes(): void
  /** The rows in the cards. The first row that is rendered brings the code. */
  readonly rows: (create: typeof createGraphRows) => GraphRows
  /** Null while no card has rows. */
  currentRows(): GraphRows | null
  /** Passes on the props of `Graph` after each render. */
  updateRows(props: RowProps): void
  /** Remembers what the pointer pressed, because the click comes from the graph. */
  press(target: EventTarget | null): void
  /** The graph was clicked. Null when it was not a node. */
  click(nodeId: GraphId | null): void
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
/** New cards in one frame while the camera moves. */
const MOVING_STEP = 4
/** Cards that come or go at once after that. */
const RESTING_STEP = 16
const STEP_DELAY_MS = 32

export function createNodeContentStore<NodeData>(): NodeContentStore<NodeData> {
  let cards: readonly Card<NodeData>[] = []
  let element: HTMLElement | null = null
  let transform = ''
  let engine: GraphEngine<NodeData, unknown> | null = null
  let onNewSizes: ((first: boolean) => void) | null = null
  let isFirst = true
  let elements: ReadonlyMap<string, HTMLElement> = new Map()
  const sizes = new Map<string, { width: number; height: number }>()
  let rows: GraphRows | null = null
  let rowProps: RowProps = {
    isCurved: false,
    selectable: false,
    onReveal() {}
  }
  let pressed: EventTarget | null = null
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

  let shownNodes: readonly RenderNode<NodeData>[] | null = null
  let nextStep: ReturnType<typeof setTimeout> | undefined

  /**
   * While only the camera moves, cards come a few at a time, nearest to the
   * middle first. The others go when it rests.
   */
  const inSteps = (
    own: readonly RenderNode<NodeData>[],
    wanted: readonly RenderNode<NodeData>[],
    isMounted: (key: string) => boolean,
    distance: (node: RenderNode<NodeData>) => number,
    isResting: boolean
  ): readonly RenderNode<NodeData>[] => {
    const missing = wanted.filter(({ key }) => !isMounted(key))
    // After a jump, most of the view would be empty.
    if (missing.length > wanted.length / 2) return wanted
    const isWanted = new Set(wanted)
    const leaving = own.filter(
      (node) => isMounted(node.key) && !isWanted.has(node)
    )
    const byDistance = (a: RenderNode<NodeData>, b: RenderNode<NodeData>) =>
      distance(a) - distance(b)
    const late = new Set(
      missing.sort(byDistance).slice(isResting ? RESTING_STEP : MOVING_STEP)
    )
    const kept = new Set(
      isResting ? leaving.sort(byDistance).slice(0, -RESTING_STEP) : leaving
    )
    return late.size + kept.size === 0
      ? wanted
      : own.filter(
          (node) => kept.has(node) || (isWanted.has(node) && !late.has(node))
        )
  }

  const update = (
    context: GraphLayerContext<NodeData, unknown>,
    isResting = false
  ) => {
    const { snapshot, viewport } = context
    clearTimeout(nextStep)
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
    const shown =
      snapshot.nodes === shownNodes && wanted !== own
        ? inSteps(
            own,
            wanted,
            (key) => previous.has(key),
            ({ position }) =>
              Math.max(
                Math.abs(position.x - center.x) / width,
                Math.abs(position.y - center.y) / height
              ),
            isResting
          )
        : wanted
    shownNodes = snapshot.nodes
    // The next frame of a movement comes before that. At rest, only the cards
    // are missing, so the canvas needs no paint.
    if (shown !== wanted)
      nextStep = setTimeout(() => update(context, true), STEP_DELAY_MS)
    publish(
      shown.map((node) => {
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

  const keepSizes = () => {
    if (!engine || sizes.size === 0) return
    const known = new Set(
      engine.getNodeMeasurements().map(({ id }) => String(id))
    )
    const { nodes } = engine.snapshot()
    const keys = new Set(nodes.map(({ key }) => key))
    for (const key of sizes.keys()) if (!keys.has(key)) sizes.delete(key)
    const updates = nodes.flatMap(({ id, key }) => {
      const size = sizes.get(key)
      return size && !known.has(key) ? [{ id, ...size }] : []
    })
    if (updates.length > 0) engine.updateNodeMeasurements(updates)
  }

  return {
    get: () => cards,
    keepSizes,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    attach(next) {
      element = next
      if (element) element.style.transform = transform
    },
    rows: (create) =>
      (rows ??= create({
        engine: () => engine as GraphEngine<unknown, unknown> | null,
        props: () => rowProps,
        elements: () => elements
      })),
    currentRows: () => rows,
    updateRows(props) {
      rowProps = props
      rows?.update()
    },
    press(target) {
      pressed = target
    },
    click(nodeId) {
      if (!rows) return
      const rowId = nodeId === null ? null : rowIdAt(pressed)
      const isSelected =
        rowId !== null && (rows.mark(String(nodeId), rowId) & 4) > 0
      rows.select(
        nodeId === null || rowId === null || isSelected
          ? null
          : { nodeId, rowId }
      )
    },
    measured(next, resized) {
      elements = next
      if (!engine) return
      rows?.measure()
      const ids = new Map(cards.map(({ key, id }) => [key, id]))
      const known = new Map(
        engine
          .getNodeMeasurements()
          .map((size) => [String(size.id), size] as const)
      )
      const updates: { id: GraphId; width: number; height: number }[] = []
      for (const [key, card] of elements) {
        const id = ids.get(key)
        const old = known.get(key)
        if (old && !resized?.has(card)) continue
        // Offsets are free of the camera zoom. A hidden page has no sizes.
        const { offsetWidth: width, offsetHeight: height } = card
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
      for (const { id, width, height } of updates)
        sizes.set(String(id), { width, height })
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
      const stopListening = nextEngine.on('graph:loaded', () =>
        // The engine drops the sizes after this event.
        queueMicrotask(keepSizes)
      )
      return () => {
        stopListening()
        clearTimeout(nextStep)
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
