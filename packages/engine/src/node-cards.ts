import type { GraphId } from '@graphspotlight/core'
import type {
  CanvasNodeVisual,
  CanvasVisualsOptions,
  GraphLayerContext,
  RenderNode,
  RenderSnapshot,
  RenderThemeInput
} from '@graphspotlight/renderer'
import {
  largeGraphTools,
  type CardVisual,
  type SleepingCards
} from '@graphspotlight/renderer/internal'

import { createCardGroups, type CardGroup } from './card-groups.js'
import { revealFocus } from './card-focus.js'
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
  /** The same list as long as no card comes, goes or changes its turn. */
  readonly groups: () => readonly CardGroup[]
  readonly card: (key: string) => Card<NodeData> | undefined
  readonly subscribe: (listener: () => void) => () => void
  /** Called when the content of this card changes, so the others need no look. */
  readonly subscribeCard: (key: string, listener: () => void) => () => void
  /**
   * The store places the element from now on, so that a move renders no
   * component. Null when the element goes, but not if another one than `old` is
   * there by then.
   */
  attachCard(key: string, element: HTMLElement | null, old?: HTMLElement): void
  /** Moves the layer with the camera without rendering the component. */
  attach(element: HTMLElement | null): void
  /**
   * Called by the component after the framework has written new cards. Reads the
   * sizes of those that have none yet. The store follows later changes itself.
   */
  measured(): void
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
/** Further out, the browser skips a card until the camera comes closer. */
const SLEEP_OVERSCAN = 400
/** Waking cards costs time, so they only sleep once the camera rests for long. */
const SLEEP_AFTER_MS = 1_000
const STEP_DELAY_MS = 32
/** Longer than a frame of a slow computer. */
const MOVE_REST_MS = 100
/** After the last step of a pan. */
const LAYER_REST_MS = 200
/** Large components come one by one, so that the page still answers. */
const AHEAD_BUDGET_MS = 8
const AHEAD_STEP = 16

const nearTo =
  (
    { zoom, center, width, height }: GraphLayerContext['viewport'],
    margin = OVERSCAN
  ) =>
  ({ position, size }: RenderNode): boolean =>
    Math.abs(position.x - center.x) * zoom <
      width / 2 + margin + (size.width / 2) * zoom &&
    Math.abs(position.y - center.y) * zoom <
      height / 2 + margin + (size.height / 2) * zoom

export function createNodeContentStore<NodeData>(): NodeContentStore<NodeData> {
  let cards: readonly Card<NodeData>[] = []
  let element: HTMLElement | null = null
  let transform = ''
  let engine: GraphEngine<NodeData, unknown> | null = null
  let onNewSizes: ((first: boolean) => void) | null = null
  let isFirst = true
  let rows: GraphRows | null = null
  let rowProps: RowProps = {
    isCurved: false,
    selectable: false,
    onReveal() {}
  }
  let pressed: EventTarget | null = null
  const listeners = new Set<() => void>()

  let byKey = new Map<string, Card<NodeData>>()
  /** The node behind each card, to know at once which ones are as before. */
  let sources = new Map<string, RenderNode<NodeData>>()
  const cardGroups = createCardGroups()
  let groups: readonly CardGroup[] = []
  /** The groups with cards in front of all others. */
  const raised = new Map<string, HTMLElement>()
  const raisedIn = new WeakMap<HTMLElement, number>()
  const cardListeners = new Map<string, Set<() => void>>()
  const attached = new Map<string, HTMLElement>()
  const sizes = new Map<string, Size>()
  /** Where the page layout has the cards. A transform moves them from there. */
  const homes = new Map<string, { readonly x: number; readonly y: number }>()
  const movedCards = new Set<string>()
  let sleeping: SleepingCards | undefined
  let observer: ResizeObserver | undefined

  const place = (card: Card<NodeData>) => {
    const element = attached.get(card.key)
    if (!element) return
    const home = homes.get(card.key) ?? card
    homes.set(card.key, home)
    const isMoved = home.x !== card.x || home.y !== card.y
    if (isMoved) movedCards.add(card.key)
    else movedCards.delete(card.key)
    placeCard(element, card, {
      home,
      size: sizes.get(card.key),
      isAsleep: sleeping?.has(card.key) === true
    })
    raise(
      card.key,
      card.selected || card.hovered ? element.parentElement : null
    )
  }

  /** A card in front of all others needs its group there too. */
  const raise = (key: string, group: HTMLElement | null) => {
    const old = raised.get(key) ?? null
    if (old === group) return
    const count = (of: HTMLElement, by: number) => {
      const next = (raisedIn.get(of) ?? 0) + by
      raisedIn.set(of, next)
      of.style.zIndex = next > 0 ? '1' : ''
    }
    if (old) count(old, -1)
    if (group) count(group, 1)
    if (group) raised.set(key, group)
    else raised.delete(key)
  }

  const publish = (next: readonly Card<NodeData>[]) => {
    const isSameList =
      next.length === cards.length &&
      next.every(({ key }, i) => key === cards[i]!.key)
    const changed: { card: Card<NodeData>; old?: Card<NodeData> }[] = []
    for (const card of next) {
      const old = byKey.get(card.key)
      if (old !== card) changed.push({ card, ...(old && { old }) })
    }
    if (isSameList && changed.length === 0) return
    cards = next
    if (isSameList) for (const { card } of changed) byKey.set(card.key, card)
    else {
      byKey = new Map(next.map((card) => [card.key, card]))
      groups = cardGroups.of(next.map(({ key }) => key))
    }
    for (const { card, old } of changed)
      if (!old || PLACE.some((name) => old[name] !== card[name])) place(card)
    for (const listener of [...listeners]) listener()
    for (const { card, old } of changed) {
      const own = cardListeners.get(card.key)
      if (own && !(old && isSameContent(old, card)))
        for (const listener of [...own]) listener()
    }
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

  /**
   * A cursor is inherited, so each new one on the graph would restyle every
   * element in every card. They take it over only while the pointer is on one.
   */
  const takeCursor = () => {
    const cursor = element?.parentElement?.parentElement?.style.cursor
    if (element) element.style.cursor = cursor || 'inherit'
  }

  const followFocus = ({ target }: FocusEvent) => {
    const viewport = revealFocus(target, element, engine)
    if (viewport) rowProps.onReveal(viewport)
  }

  /** What the cards show, and the nodes that need one when they come into view. */
  let shown: {
    readonly snapshot: GraphLayerContext<NodeData, unknown>['snapshot']
    readonly missing: readonly RenderNode<NodeData>[]
  } | null = null
  let asleep: readonly RenderNode<NodeData>[] = []
  /**
   * Once the camera reaches a sleeping card, those behind it wake too. Any one
   * of them makes the browser paint, so many small groups cost more.
   */
  const wake = (viewport: GraphLayerContext['viewport']) => {
    if (!asleep.some(nearTo(viewport))) return
    const isNext = nearTo(
      viewport,
      Math.max(SLEEP_OVERSCAN, viewport.width / 2, viewport.height / 2)
    )
    const still: RenderNode<NodeData>[] = []
    for (const node of asleep)
      if (!isNext(node)) still.push(node)
      else if (sleeping?.wake(node.key)) {
        const card = byKey.get(node.key)
        const own = attached.get(node.key)
        if (own) observe(own)
        if (card) place(card)
      }
    asleep = still
  }

  let nap: ReturnType<typeof setTimeout> | undefined
  const planNap = (
    context: GraphLayerContext<NodeData, unknown>,
    delay = SLEEP_AFTER_MS
  ) => {
    clearTimeout(nap)
    nap = setTimeout(() => {
      nap = undefined
      // Many cards with a transform of their own make each camera move slower.
      for (const key of movedCards) {
        homes.delete(key)
        const card = byKey.get(key)
        if (card) place(card)
      }
      movedCards.clear()
      const { nodes } = shown?.snapshot ?? context.snapshot
      if (nodes.length <= MOUNT_ALL_UP_TO) return
      sleeping ??= largeGraphTools()?.createSleepingCards()
      const isNear = nearTo(lastView ?? context.viewport, SLEEP_OVERSCAN)
      const far = nodes.filter((node) => byKey.has(node.key) && !isNear(node))
      const isMore = sleeping?.sleep(
        far.map(({ key }) => [key, attached.get(key)] as const)
      )
      asleep = nodes.filter(({ key }) => sleeping?.has(key))
      // The browser looks at all others in every frame.
      for (const { key } of asleep) observer?.unobserve(attached.get(key)!)
      if (isMore) planNap(context, STEP_DELAY_MS)
    }, delay)
  }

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
    wake(viewport)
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
    if (
      !nap ||
      lastView?.zoom !== zoom ||
      lastView.center.x !== center.x ||
      lastView.center.y !== center.y
    )
      planNap(context)
    keepLayer(isResting ? null : viewport)
    transform = `matrix(${zoom},0,0,${zoom},${width / 2 - center.x * zoom},${height / 2 - center.y * zoom})`
    if (element) element.style.transform = transform
    if (!isResting && onlyMoved(context)) return
    // Nodes can have moved into the view.
    if (sleeping?.size && shown?.snapshot.nodes !== snapshot.nodes)
      asleep = snapshot.nodes.filter(({ key }) => sleeping!.has(key))
    wake(viewport)
    const { interaction } = snapshot
    if (byKey.has(String(interaction.hoveredNodeId))) takeCursor()
    const selected = new Set(interaction.selectedNodeIds.map(String))
    const near = nearTo(viewport)
    const own = snapshot.nodes.filter(
      (node) => node.style.visible && !isGroupViewNode(node.key)
    )
    if (snapshot.nodes !== shownNodes)
      cardGroups.assign(own.map(({ key }) => key))
    let wanted = own.length <= MOUNT_ALL_UP_TO ? own : own.filter(near)
    // The first layout waits for sizes, also when the camera looks elsewhere.
    if (isFirst && wanted.length === 0) wanted = own.slice(0, AHEAD_STEP)
    const previous = byKey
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
    const lit = litKeys(interaction)
    for (const key of litKeys(shown?.snapshot.interaction)) lit.add(key)
    const isSameInteraction = shown?.snapshot.interaction === interaction
    const nextSources = new Map<string, RenderNode<NodeData>>()
    publish(
      (step?.shown ?? wanted).map((node) => {
        nextSources.set(node.key, node)
        const isPinned = engine?.isNodePinned(node.key) === true
        const last = previous.get(node.key)
        if (
          last?.placed &&
          (isSameInteraction || !lit.has(node.key)) &&
          sources.get(node.key) === node &&
          last.pinned === isPinned
        )
          return last
        const next: Card<NodeData> = {
          key: node.key,
          id: node.id,
          label: node.label ?? null,
          data: node.data,
          selected: selected.has(node.key),
          hovered: String(interaction.hoveredNodeId) === node.key,
          pinned: isPinned,
          focused: String(interaction.focusedNodeId) === node.key,
          x: node.position.x,
          y: node.position.y,
          opacity: node.style.opacity,
          ring: node.style.stroke,
          placed: !node.needsLayout
        }
        // Nobody sees where a card outside of the view moves to, so it only
        // hides until it is needed.
        if (
          last &&
          !isWanted.has(node) &&
          (last.x !== next.x || last.y !== next.y)
        ) {
          Object.assign(next, { x: last.x, y: last.y, placed: false })
          hidden.add(node)
        }
        return last &&
          (Object.keys(next) as (keyof typeof next)[]).every(
            (name) => last[name] === next[name]
          )
          ? last
          : next
      })
    )
    sources = nextSources
    shown = {
      snapshot,
      missing: own.filter(
        (node) => !nextSources.has(node.key) || hidden.has(node)
      )
    }
  }

  /**
   * Reads the sizes of cards that are `resized` or have none yet. Reading all of
   * them would lay out the page in the middle of a camera move.
   */
  const measure = (resized?: ReadonlySet<Element>) => {
    if (!engine) return
    rows?.measure()
    const known = new Map(
      engine
        .getNodeMeasurements()
        .map((size) => [String(size.id), size] as const)
    )
    const resizedCards: Card<NodeData>[] = []
    const updates: { id: GraphId; width: number; height: number }[] = []
    for (const [key, card] of attached) {
      // The app can remove a node before the framework removes its card.
      const id = engine.store.getNode(key)?.id
      const old = known.get(key)
      // An animation can change a sleeping card, and it is read when it wakes.
      if (sleeping?.has(key) || (old && !resized?.has(card))) continue
      // Offsets are free of the camera zoom. A hidden page has no sizes.
      const { offsetWidth: width, offsetHeight: height } = card
      const size = sizes.get(key)
      const own = byKey.get(key)
      if (
        own &&
        width > 0 &&
        height > 0 &&
        (size?.width !== width || size.height !== height)
      ) {
        sizes.set(key, { width, height })
        resizedCards.push(own)
      }
      if (
        id !== undefined &&
        width > 0 &&
        height > 0 &&
        (old?.width !== width || old.height !== height)
      )
        updates.push({ id, width, height })
    }
    // After all reads, so that the page is laid out once.
    resizedCards.forEach(place)
    // Cards of a large graph that are not mounted yet get the largest size,
    // so that the layout leaves enough room for them.
    if (updates.length > 0 && isFirst) {
      const mounted = new Set(attached.keys())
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
  }

  const observe = (card: HTMLElement) => {
    if (typeof ResizeObserver === 'undefined') return
    observer ??= new ResizeObserver((entries) => {
      const seen = new Set<Element>(entries.map(({ target }) => target))
      for (const [key, card] of attached) {
        if (!seen.has(card)) continue
        const size = sizes.get(key)
        // The first call for a card only says that it is there.
        if (
          size?.width === card.offsetWidth &&
          size.height === card.offsetHeight
        )
          seen.delete(card)
      }
      if (seen.size > 0) measure(seen)
    })
    observer.observe(card)
  }

  return {
    get: () => cards,
    groups: () => groups,
    card: (key) => byKey.get(key),
    subscribeCard(key, listener) {
      const own = cardListeners.get(key) ?? new Set()
      cardListeners.set(key, own.add(listener))
      return () => {
        own.delete(listener)
        if (own.size === 0 && cardListeners.get(key) === own)
          cardListeners.delete(key)
      }
    },
    attachCard(key, next, gone) {
      const old = attached.get(key)
      if (gone && gone !== old) return
      if (old && old !== next) observer?.unobserve(old)
      sleeping?.wake(key)
      if (next) {
        attached.set(key, next)
        observe(next)
      } else {
        attached.delete(key)
        sizes.delete(key)
        homes.delete(key)
        raise(key, null)
      }
      const card = byKey.get(key)
      if (next && card) place(card)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    attach(next) {
      element?.removeEventListener('pointerover', takeCursor)
      element?.removeEventListener('focusin', followFocus)
      element = next
      if (!element) return
      element.style.transform = transform
      element.style.cursor = 'default'
      element.addEventListener('pointerover', takeCursor)
      element.addEventListener('focusin', followFocus)
    },
    rows: (create) =>
      (rows ??= create({
        engine: () => engine as GraphEngine<unknown, unknown> | null,
        props: () => rowProps,
        elements: () => attached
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
    measured: () => measure(),
    connect(nextEngine, layers, callback) {
      engine = nextEngine
      onNewSizes = callback
      isFirst = true
      // Nothing measures cards again that stay the same in a new graph.
      keptMeasurements.add(nextEngine)
      // A file of the graph shows other nodes instead, which takes this code.
      largeGraphTools()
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
        clearTimeout(nap)
        nap = undefined
        handle.dispose()
        if (engine !== nextEngine) return
        engine = null
        onNewSizes = null
        publish([])
      }
    }
  }
}

/** The cards that look different because of the pointer or the keyboard. */
const litKeys = (interaction?: RenderSnapshot['interaction']) =>
  new Set(
    interaction
      ? [
          interaction.hoveredNodeId,
          interaction.focusedNodeId,
          ...interaction.selectedNodeIds
        ].map(String)
      : []
  )

interface Size {
  readonly width: number
  readonly height: number
}

const CONTENT = [
  'id',
  'label',
  'data',
  'selected',
  'hovered',
  'pinned'
] as const satisfies readonly (keyof GraphNodeContent)[]

/** What the store writes itself. */
const PLACE = [
  'x',
  'y',
  'opacity',
  'ring',
  'focused',
  'selected',
  'hovered',
  'placed'
] as const satisfies readonly (keyof Card<unknown>)[]

export const isSameContent = <NodeData>(
  old: GraphNodeContent<NodeData>,
  next: GraphNodeContent<NodeData>
): boolean => CONTENT.every((name) => old[name] === next[name])

/**
 * The styles of a card that never change. Without a transform it would share
 * its stacking order with the content of other cards.
 */
export const CARD_STYLE = {
  position: 'absolute',
  isolation: 'isolate',
  // WebKit clears one pixel too little when the camera moves, and leaves lines of
  // old borders behind. A shadow makes it clear more, also if nobody sees it.
  boxShadow: '0 0 0 2px transparent',
  width: 'max-content',
  pointerEvents: 'auto',
  // A drag moves the card instead of selecting its text.
  userSelect: 'none',
  WebkitUserSelect: 'none',
  outlineOffset: '2px'
} as const

/** The element around the cards of one group. */
export const CARD_GROUP_STYLE = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  contain: 'size layout style'
} as const

/**
 * A card at rest has no transform. The browser sorts each transform into its
 * layers again in every frame of a camera move, which takes longest of all with
 * hundreds of cards.
 */
function placeCard(
  element: HTMLElement,
  card: Card<unknown>,
  {
    home,
    size,
    isAsleep
  }: {
    readonly home: { readonly x: number; readonly y: number }
    readonly size: Size | undefined
    readonly isAsleep: boolean
  }
): void {
  const { style } = element
  const { selected, x, y } = card
  element.toggleAttribute('data-selected', selected)
  const isMoved = home.x !== x || home.y !== y
  style.left = `${home.x - (size ? size.width / 2 : 0)}px`
  style.top = `${home.y - (size ? size.height / 2 : 0)}px`
  style.transform = [
    isMoved && `translate(${x - home.x}px,${y - home.y}px)`,
    !size && 'translate(-50%,-50%)'
  ]
    .filter(Boolean)
    .join(' ')
  style.opacity = String(card.opacity)
  style.visibility = card.placed && !isAsleep ? 'visible' : 'hidden'
  style.outline = selected || card.focused ? `2px solid ${card.ring}` : ''
  style.zIndex = selected || card.hovered ? '1' : ''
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
