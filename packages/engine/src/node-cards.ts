import type { GraphId } from '@graphspotlight/core'
import type {
  CanvasNodeVisual,
  CanvasVisualsOptions,
  GraphLayerContext,
  RenderNode,
  RenderThemeInput
} from '@graphspotlight/renderer'
import {
  largeGraphTools,
  type CardVisual
} from '@graphspotlight/renderer/internal'

import {
  rowIdAt,
  type createGraphRows,
  type GraphRows,
  type RowProps
} from './card-rows.js'
import type { GraphEngineLayoutOptions } from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'
import { isGroupViewNode } from './grouped-view.js'
import { keptMeasurements } from './node-measurements.js'
import type { GraphLayerRegistrar } from './structure.js'
import type { GraphStyleRules, NodeStyleRule } from './style-rules.js'

/** What your component knows about the node that it draws. */
export interface GraphNodeContent<NodeData = unknown> {
  readonly id: GraphId
  readonly label: string | null
  readonly data: NodeData | undefined
  readonly selected: boolean
  readonly hovered: boolean
  /** Cards get no marker unless your theme sets `pin`, so draw your own. */
  readonly pinned: boolean
}

/** A node with its place and look on the screen. */
export interface Card<NodeData> extends GraphNodeContent<NodeData> {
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
  /** Moves the layer with the camera without rendering the component. */
  attach(element: HTMLElement | null): void
  /**
   * Called by the component after the framework has written the cards. Reads the sizes
   * of those that are `resized` or have none yet. Reading all of them would lay
   * out the page in the middle of a camera move.
   */
  measured(
    cards: ReadonlyMap<string, HTMLElement>,
    resized?: ReadonlySet<Element>
  ): void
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
    layers: GraphLayerRegistrar<NodeData, unknown>,
    onNewSizes: (first: boolean) => void
  ): () => void
}

/** Above this number, only cards near the visible area come at once. */
const MOUNT_ALL_UP_TO = 200
const OVERSCAN = 200
const STEP_DELAY_MS = 32
/** Longer than a frame of a slow computer. */
const MOVE_REST_MS = 100
/** After the last step of a pan. */
const LAYER_REST_MS = 200
/** Large components come one by one, so that the page still answers. */
const AHEAD_BUDGET_MS = 8
const AHEAD_STEP = 16

const nearTo =
  ({ zoom, center, width, height }: GraphLayerContext['viewport']) =>
  ({ position, size }: RenderNode): boolean =>
    Math.abs(position.x - center.x) * zoom <
      width / 2 + OVERSCAN + (size.width / 2) * zoom &&
    Math.abs(position.y - center.y) * zoom <
      height / 2 + OVERSCAN + (size.height / 2) * zoom

export function createNodeContentStore<NodeData>(): NodeContentStore<NodeData> {
  let cards: readonly Card<NodeData>[] = []
  let element: HTMLElement | null = null
  let transform = ''
  let engine: GraphEngine<NodeData, unknown> | null = null
  let onNewSizes: ((first: boolean) => void) | null = null
  let isFirst = true
  let elements: ReadonlyMap<string, HTMLElement> = new Map()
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
  let aheadStep = AHEAD_STEP

  let lastView: GraphLayerContext<NodeData, unknown>['viewport'] | null = null
  let endOfMove: ReturnType<typeof setTimeout> | undefined
  /**
   * In a pan, the browser only has to move a layer of its own. Text in it would
   * stay blurred in a zoom, and at rest it would only take memory.
   */
  const keepLayer = (view: typeof lastView) => {
    const isPan =
      view !== null &&
      lastView !== null &&
      view.zoom === lastView.zoom &&
      (view.center.x !== lastView.center.x ||
        view.center.y !== lastView.center.y)
    lastView = view ?? lastView
    if (view === null) return
    clearTimeout(endOfMove)
    const layer = isPan ? 'transform' : ''
    if (element && element.style.willChange !== layer)
      element.style.willChange = layer
    if (isPan) endOfMove = setTimeout(() => keepLayer(lastView), LAYER_REST_MS)
  }

  /** What the cards show, and the nodes that need one when they come into view. */
  let shown: {
    readonly snapshot: GraphLayerContext<NodeData, unknown>['snapshot']
    readonly missing: readonly RenderNode<NodeData>[]
  } | null = null

  /**
   * Most frames of a move bring no new card. Then nothing has to look at all
   * nodes, and the steps that wait for a rest wait for the next one.
   */
  const onlyMoved = (context: GraphLayerContext<NodeData, unknown>) => {
    const { snapshot, viewport } = context
    const last = shown?.snapshot
    if (
      !last ||
      last.nodes !== snapshot.nodes ||
      last.interaction !== snapshot.interaction ||
      (last.viewport.zoom === viewport.zoom &&
        last.viewport.center.x === viewport.center.x &&
        last.viewport.center.y === viewport.center.y) ||
      last.viewport.width !== viewport.width ||
      last.viewport.height !== viewport.height ||
      shown!.missing.some(nearTo(viewport))
    )
      return false
    planStep(context, MOVE_REST_MS)
    return true
  }

  const planStep = (
    context: GraphLayerContext<NodeData, unknown>,
    delay: number
  ) => {
    nextStep = setTimeout(() => {
      const start = performance.now()
      update(context, true)
      // The framework has written the cards by then.
      queueMicrotask(() => {
        aheadStep =
          performance.now() - start > AHEAD_BUDGET_MS
            ? Math.max(1, aheadStep >> 1)
            : Math.min(AHEAD_STEP, aheadStep * 2)
      })
    }, delay)
  }

  const update = (
    context: GraphLayerContext<NodeData, unknown>,
    isResting = false
  ) => {
    const { snapshot, viewport } = context
    clearTimeout(nextStep)
    const { zoom, center, width, height } = viewport
    keepLayer(isResting ? null : viewport)
    transform = `matrix(${zoom},0,0,${zoom},${width / 2 - center.x * zoom},${height / 2 - center.y * zoom})`
    if (element) element.style.transform = transform
    if (!isResting && onlyMoved(context)) return
    const { interaction } = snapshot
    const selected = new Set(interaction.selectedNodeIds.map(String))
    const near = nearTo(viewport)
    const own = snapshot.nodes.filter(
      (node) => node.style.visible && !isGroupViewNode(node.key)
    )
    let wanted = own.length <= MOUNT_ALL_UP_TO ? own : own.filter(near)
    // The first layout waits for sizes, also when the camera looks elsewhere.
    if (isFirst && wanted.length === 0) wanted = own.slice(0, AHEAD_STEP)
    const previous = new Map(cards.map((card) => [card.key, card]))
    const isWanted = new Set(wanted)
    const step =
      wanted === own
        ? undefined
        : largeGraphTools()?.nextCards(own, isWanted, {
            isMounted: ({ key }) => previous.has(key),
            distance: ({ position }) =>
              Math.max(
                (Math.abs(position.x - center.x) * zoom) / width,
                (Math.abs(position.y - center.y) * zoom) / height
              ),
            isResting,
            isSameGraph: snapshot.nodes === shownNodes,
            aheadStep: isFirst ? 0 : aheadStep
          })
    shownNodes = snapshot.nodes
    // The next frame of a movement comes before that. At rest, only the cards
    // are missing, so the canvas needs no paint.
    if (step && !step.isDone) planStep(context, STEP_DELAY_MS)
    const hidden = new Set<RenderNode<NodeData>>()
    publish(
      (step?.shown ?? wanted).map((node) => {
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
        // Nobody sees where a card outside of the view moves to, so it only
        // hides until it is needed.
        if (
          old &&
          !isWanted.has(node) &&
          (old.x !== next.x || old.y !== next.y)
        ) {
          Object.assign(next, { x: old.x, y: old.y, placed: false })
          hidden.add(node)
        }
        return old &&
          (Object.keys(next) as (keyof typeof next)[]).every(
            (name) => old[name] === next[name]
          )
          ? old
          : next
      })
    )
    const mounted = new Set(step?.shown ?? wanted)
    shown = {
      snapshot,
      missing: own.filter((node) => !mounted.has(node) || hidden.has(node))
    }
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
      const known = new Map(
        engine
          .getNodeMeasurements()
          .map((size) => [String(size.id), size] as const)
      )
      const updates: { id: GraphId; width: number; height: number }[] = []
      for (const [key, card] of elements) {
        // The app can remove a node before the framework removes its card.
        const id = engine.store.getNode(key)?.id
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
      const first = isFirst
      isFirst = false
      if (first || hasNew) onNewSizes?.(first)
    },
    connect(nextEngine, layers, callback) {
      engine = nextEngine
      onNewSizes = callback
      isFirst = true
      // Nothing measures cards again that stay the same in a new graph.
      keptMeasurements.add(nextEngine)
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
      // Closed groups are drawn, so there can be nothing to measure.
      if (
        nextEngine.viewSnapshot().nodes.every(({ key }) => isGroupViewNode(key))
      ) {
        isFirst = false
        callback(true)
      } else nextEngine.render()
      return () => {
        keptMeasurements.delete(nextEngine)
        clearTimeout(nextStep)
        clearTimeout(endOfMove)
        handle.dispose()
        if (engine !== nextEngine) return
        engine = null
        onNewSizes = null
        publish([])
      }
    }
  }
}

const NOTHING: CardVisual<unknown, unknown> = {
  isCard: true,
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

/** The Canvas keeps the edges. It draws no body below a card. */
export const cardVisuals = <NodeData, EdgeData>(
  visuals: CanvasVisualsOptions<NodeData, EdgeData> | undefined
): CanvasVisualsOptions<NodeData, EdgeData> => ({
  ...visuals,
  node: (node, snapshot) =>
    isGroupViewNode(node.key)
      ? (visuals?.node?.(node, snapshot) ?? null)
      : (NOTHING as CanvasNodeVisual<NodeData, EdgeData>)
})

/** No label below a card either. */
export const cardRules = <NodeData, EdgeData>(
  rules: GraphStyleRules<NodeData, EdgeData> | undefined
): GraphStyleRules<NodeData, EdgeData> => ({
  ...rules,
  nodes: [...(rules?.nodes ?? []), HIDDEN_LABELS]
})

/** A pin below a card would stick out at its corner. */
export const cardTheme = (
  theme: RenderThemeInput | undefined
): RenderThemeInput | undefined =>
  theme?.pin === undefined ? { ...theme, pin: false } : theme

/**
 * Cards are large: a layout has to know their size, and few of them fit into
 * the first view.
 */
export const cardLayoutOptions = (
  appOwnsCamera: boolean
): GraphEngineLayoutOptions => ({
  measureNodes: { padding: 16 },
  ...(!appOwnsCamera && {
    fitToView: { padding: 24, extent: 'rendered', maxZoom: 1.25 }
  })
})
