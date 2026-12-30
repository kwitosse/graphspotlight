import type { GraphMenuItem } from './context-menu-entries.js'
import type { GraphId, GraphNode } from '@graphspotlight/core'
import type { GraphLayerContext, RenderNode } from '@graphspotlight/renderer'
import { graphScreenPoint } from '@graphspotlight/renderer/internal'

import { cameraToShow } from './camera-to-show.js'
import { TARGET_PIXELS, type CollapseControl } from './collapse-control.js'
import { createCollapseControlLayer, nodeCorner } from './collapse-controls.js'
import { sceneExtentItems, visibleNodeKeys } from './engine-camera.js'
import { isGraphDrawing, type GraphMenuTarget } from './graph-context-menu.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  focusGraph,
  graphSurface,
  moveCamera,
  nodeName,
  UNSEEN_STYLE,
  type GraphItemControlOptions
} from './graph-items.js'
import {
  close as closeEntry,
  LoadedNeighbors,
  type GraphNeighbors,
  type Opened
} from './loaded-neighbors.js'
import { getGraphLayers, missingLayersError } from './structure.js'
import { setViewPart } from './view-parts.js'

export type { GraphNeighbors }

export interface GraphNeighborRequest<NodeData = unknown> {
  /** The node that someone opened. */
  readonly node: GraphNode<NodeData>
  /** Undefined at first, then the `next` of the answer before. */
  readonly next: unknown
  /** Pass it on to `fetch`. It ends requests that nobody needs any more. */
  readonly signal: AbortSignal
}

export interface GraphExpandTexts {
  /** Defaults to `Show neighbors`. */
  readonly show?: string
  /** Defaults to `Show more neighbors`. */
  readonly showMore?: string
  /** Defaults to `Hide neighbors`. */
  readonly hide?: string
  /** Defaults to `Stop loading`. */
  readonly stop?: string
  /** Defaults to `Loading failed. Try again`. */
  readonly retry?: string
  /**
   * Announces what appeared. `left` is undefined when nobody knows how many are
   * missing. Defaults to `25 neighbors of Ada added, 295 more`.
   */
  readonly added?: (
    name: string,
    count: number,
    left: number | undefined
  ) => string
  /** Defaults to `No more neighbors of Ada`. */
  readonly none?: (name: string) => string
  /** Announces what closed. Defaults to `25 neighbors of Ada hidden`. */
  readonly hidden?: (name: string, count: number) => string
}

export interface GraphExpandOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends Pick<GraphItemControlOptions, 'onViewportChange'> {
  /**
   * Returns the neighbors of a node and the edges to them, for example from your
   * server. All at once or in parts, with `next`.
   */
  readonly load: (
    request: GraphNeighborRequest<NodeData>
  ) =>
    | GraphNeighbors<NodeData, EdgeData>
    | PromiseLike<GraphNeighbors<NodeData, EdgeData>>
  /**
   * How many neighbors a node has in all, if your data says so. The button then
   * shows how many are missing, and nodes without more have no button.
   */
  readonly neighborCount?: (node: GraphNode<NodeData>) => number | undefined
  /** Most nodes that appear in one step. Defaults to 25. */
  readonly pageSize?: number
  /**
   * Which nodes have a button. `active` stands for the one under the pointer and
   * the selected ones. Defaults to `active`.
   */
  readonly buttons?: 'active' | 'all' | 'none'
  /** Opens and closes a node on a double click. Defaults to true. */
  readonly doubleClick?: boolean
  /**
   * Moves the camera when new nodes are outside of the view, only as far as
   * needed. Defaults to true.
   */
  readonly fitToView?: boolean
  /**
   * Moves other nodes aside where new ones find no place near their node. Defaults
   * to false: everything stays, and new nodes go further out.
   */
  readonly makeRoom?: boolean
  /** Nodes that are open at first. Read once. */
  readonly defaultOpened?: readonly GraphId[]
  /** Translate the texts. */
  readonly labels?: GraphExpandTexts
  /** Reports the opened nodes after each change. */
  readonly onOpenedChange?: (nodeIds: readonly GraphId[]) => void
  /**
   * Receives what `load` throws. The node shows it in any case, and people can
   * try again. Without `onError`, it is thrown.
   */
  readonly onError?: (error: unknown) => void
}

export interface GraphExpandHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the control and all nodes that it brought into the graph. */
  (): void
  update(options: GraphExpandOptions<NodeData, EdgeData>): void
  /** Shows neighbors of a node, or the next part of them. */
  open(nodeId: GraphId): void
  /** Hides the neighbors that no other opened node needs. */
  close(nodeId: GraphId): void
  getOpened(): readonly GraphId[]
}

/** What the history of the graph keeps: each opened node with a count. */
export type NeighborsPart = readonly (readonly [GraphId, number])[]

type State = 'closed' | 'loading' | 'failed' | 'open'

const VIEW_PADDING = 40
/** The pointer needs this long to get from a node to its button. */
const LEAVE_MS = 400
/** Answers in a row without anything new before a person has to ask again. */
const MAX_EMPTY_ANSWERS = 5

const TEXTS = {
  show: 'Show neighbors',
  showMore: 'Show more neighbors',
  hide: 'Hide neighbors',
  stop: 'Stop loading',
  retry: 'Loading failed. Try again',
  added: (name: string, count: number, left: number | undefined) =>
    `${count} ${count === 1 ? 'neighbor' : 'neighbors'} of ${name} added${left === 0 ? '' : left === undefined ? ', more available' : `, ${left} more`}`,
  none: (name: string) => `No more neighbors of ${name}`,
  hidden: (name: string, count: number) =>
    `${count} ${count === 1 ? 'neighbor' : 'neighbors'} of ${name} hidden`
}

/**
 * Lets people grow the graph from a node: a button on it or a double click loads
 * its neighbors and shows them beside it, and closes them again. Nodes that were
 * there keep their places, and what the app passes always comes first. Mount the
 * engine first. Works with every renderer. The buttons need one that draws
 * layers.
 */
export function attachGraphExpand<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphExpandOptions<NodeData, EdgeData>
): GraphExpandHandle<NodeData, EdgeData> {
  type Entry = Opened<NodeData, EdgeData>
  const state = engine['state']
  const mounted = graphSurface(engine)
  if (mounted === null)
    throw new Error('Mount the engine before letting people open neighbors.')
  if (state.openNeighbors)
    throw new Error('This graph already lets people open neighbors.')
  validate(initialOptions)
  const surface = mounted
  const document = surface.ownerDocument
  let options = initialOptions
  let active = true
  const loaded = new LoadedNeighbors<NodeData, EdgeData>(engine)
  state.openNeighbors = loaded
  const { entries } = loaded
  /** Changes that wait until a layout or a drag is over. */
  const waiting = new Map<Entry, () => void>()
  /** Nodes to open as soon as the graph has them. */
  const wanted = new Map<string, number>()
  for (const id of options.defaultOpened ?? []) wanted.set(String(id), 0)

  const status = create(document, 'div', UNSEEN_STYLE)
  status.setAttribute('role', 'status')
  surface.append(status)

  const text = <Name extends keyof typeof TEXTS>(
    name: Name
  ): (typeof TEXTS)[Name] =>
    (options.labels?.[name] as (typeof TEXTS)[Name] | undefined) ?? TEXTS[name]
  const nameOf = (entry: Entry) => {
    const node = engine.store.getNode(entry.key)
    return node ? nodeName(node) : entry.key
  }

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    // Nobody waits for the answer who could catch it.
    else
      globalThis.queueMicrotask(() => {
        throw error
      })
  }

  const stateOf = (entry: Entry | undefined): State =>
    !entry
      ? 'closed'
      : entry.request || waiting.has(entry)
        ? 'loading'
        : entry.error !== null
          ? 'failed'
          : entry.isOpen
            ? 'open'
            : 'closed'

  /** Neighbors that the graph lacks. NaN when there may be some. */
  function countLeft(node: GraphNode<NodeData>): number {
    const entry = entries.get(node.key)
    if (entry?.isLoaded) return loaded.countLeft(entry)
    const count = options.neighborCount?.(node)
    return count === undefined
      ? NaN
      : Math.max(0, count - (neighborCounts().get(node.key)?.size ?? 0))
  }
  let countedIn: unknown
  let counted: ReadonlyMap<string, ReadonlySet<string>> = new Map()
  /** The neighbors that are in the graph already. */
  function neighborCounts(): typeof counted {
    const { edges } = engine.snapshot()
    if (countedIn === edges) return counted
    countedIn = edges
    const found = new Map<string, Set<string>>()
    const add = (key: string, other: string) => {
      if (key === other) return
      const others = found.get(key)
      if (others) others.add(other)
      else found.set(key, new Set([other]))
    }
    for (const { sourceKey, targetKey } of edges) {
      add(sourceKey, targetKey)
      add(targetKey, sourceKey)
    }
    return (counted = found)
  }

  let reported = ''
  function changed(): void {
    engine.invalidateRender()
    notify()
  }
  function notify(): void {
    const open = getOpened()
    const now = JSON.stringify(open)
    if (now === reported) return
    reported = now
    options.onOpenedChange?.(open)
  }
  const getOpened = (): readonly GraphId[] =>
    [...entries.values()].flatMap(({ isOpen, id }) => (isOpen ? id : []))

  const isBusy = () =>
    engine.getDiagnostics().runtime.activeLayouts > 0 ||
    engine.getInteractionState().draggingNodeId !== null
  /** A layout would move everything again and take the camera with it. */
  function whenIdle(entry: Entry, run: () => void): void {
    if (isBusy()) waiting.set(entry, run)
    else run()
  }
  function look(): void {
    if (!active || isBusy()) return
    for (const [entry, run] of waiting) {
      waiting.delete(entry)
      run()
    }
    for (const [key, shown] of wanted) {
      const node = engine.store.getNode(key)
      if (!node) continue
      wanted.delete(key)
      if (shown > 0) restore(node.id, shown)
      else open(node.id)
    }
  }

  function apply(movesCamera: boolean): number {
    const added = loaded.apply(options.makeRoom === true)
    if (movesCamera && added.size > 0 && options.fitToView !== false)
      show(added)
    return added.size
  }

  /** Brings the new nodes into view, together with the one they belong to. */
  function show(added: ReadonlySet<string>): void {
    const keys = new Set(added)
    for (const { sourceKey, targetKey } of engine.snapshot().edges)
      for (const [key, other] of [
        [sourceKey, targetKey],
        [targetKey, sourceKey]
      ] as const)
        if (added.has(key) && entries.get(other)?.isOpen) keys.add(other)
    const read = () =>
      cameraToShow(
        state,
        engine.getViewport(),
        sceneExtentItems(state, visibleNodeKeys(state, keys)),
        { padding: VIEW_PADDING, together: true }
      ).camera
    const transition = state.layoutTransition
    const camera = transition ? transition.readFinal(read) : read()
    if (!camera) return
    if (!transition)
      return void moveCamera(engine, camera, {
        onViewportChange: options.onViewportChange
      })
    // One movement for the nodes and the camera.
    transition.aimCamera({ ...engine.getViewport(), ...camera })
    const stop = engine.onLifecycle('render:after', () => {
      if (state.layoutTransition === transition) return
      stop()
      if (active) options.onViewportChange?.(engine.getViewport())
    })
  }

  function open(nodeId: GraphId): void {
    if (!active) return
    if (!engine.store.getNode(nodeId)) return
    const entry = loaded.entry(nodeId)
    if (entry.request || waiting.has(entry)) return
    entry.error = null
    if (entry.isLoaded && (loaded.countReady(entry) > 0 || entry.next === null))
      whenIdle(entry, () => reveal(entry))
    else void request(entry, () => reveal(entry))
    changed()
  }

  function reveal(entry: Entry): void {
    loaded.showMore(entry, options.pageSize ?? 25)
    const count = apply(true)
    const left = loaded.countLeft(entry)
    status.textContent =
      count > 0
        ? text('added')(
            nameOf(entry),
            count,
            Number.isNaN(left) ? undefined : left
          )
        : text('none')(nameOf(entry))
    changed()
  }

  async function request(entry: Entry, done: () => void): Promise<void> {
    const controller = new AbortController()
    entry.request = controller
    entry.error = null
    const { signal } = controller
    try {
      for (let empty = 0; empty < MAX_EMPTY_ANSWERS; empty++) {
        const node = engine.store.getNode(entry.key)
        if (!node) return
        const answer = await options.load({
          node,
          next: entry.next ?? undefined,
          signal
        })
        // Closed, or the node is gone.
        if (signal.aborted) return
        loaded.add(entry, answer)
        if (loaded.countReady(entry) > 0 || entry.next === null) break
      }
      entry.request = null
      whenIdle(entry, done)
      changed()
    } catch (error) {
      if (signal.aborted) return
      entry.request = null
      entry.error = String(error instanceof Error ? error.message : error)
      status.textContent = `${nameOf(entry)}: ${text('retry')}`
      changed()
      report(error)
    }
  }

  function close(nodeId: GraphId): void {
    const entry = entries.get(String(nodeId))
    wanted.delete(String(nodeId))
    if (!active || !entry) return
    closeEntry(entry)
    waiting.delete(entry)
    whenIdle(entry, () => {
      const before = engine.snapshot().nodes.length
      apply(false)
      const count = before - engine.snapshot().nodes.length
      if (count > 0) status.textContent = text('hidden')(nameOf(entry), count)
      changed()
    })
    changed()
  }

  /** Stops only the request. What is open stays open. */
  function stop(entry: Entry): void {
    entry.request?.abort()
    entry.request = null
    waiting.delete(entry)
    changed()
  }

  /** Shows as many neighbors as an earlier step did. */
  function restore(id: GraphId, shown: number): void {
    const entry = loaded.entry(id)
    const finish = () => {
      loaded.restore(entry, shown)
      apply(false)
      changed()
    }
    if (entry.isLoaded) whenIdle(entry, finish)
    else if (!entry.request) void request(entry, finish)
  }

  // The buttons.
  let hovered: string | null = null
  let leaving: ReturnType<typeof setTimeout> | undefined
  let buttonRoot: HTMLElement | null = null
  /** Keeps the button while the pointer is on its way to it. */
  function trackPointer(): void {
    const { hoveredNodeId } = engine.getInteractionState()
    const key = hoveredNodeId === null ? null : String(hoveredNodeId)
    if (key === hovered) {
      clearTimeout(leaving)
      leaving = undefined
      return
    }
    if (key !== null) {
      clearTimeout(leaving)
      leaving = undefined
      hovered = key
      engine.invalidateRender()
      return
    }
    leaving ??= setTimeout(leave, LEAVE_MS)
  }
  function leave(): void {
    leaving = undefined
    if (!active) return
    if (buttonRoot?.querySelector('button:hover,button:focus-visible')) {
      leaving = setTimeout(leave, LEAVE_MS)
      return
    }
    hovered = null
    engine.invalidateRender()
  }

  function* controls(
    layer: GraphLayerContext<NodeData, EdgeData>
  ): Iterable<CollapseControl<readonly [GraphId, 'open' | 'close' | 'stop']>> {
    const { buttons = 'active' } = options
    if (buttons === 'none') return
    const selected = new Set(
      engine.getInteractionState().selectedNodeIds.map(String)
    )
    for (const shown of layer.snapshot.nodes) {
      const { key } = shown
      const entry = entries.get(key)
      const now = stateOf(entry)
      if (
        buttons === 'active' &&
        key !== hovered &&
        !selected.has(key) &&
        now !== 'loading' &&
        now !== 'failed'
      )
        continue
      const node = engine.store.getNode(key)
      const corner = node && nodeCorner(layer, shown)
      if (!corner) continue
      const { id } = node
      const left = countLeft(node)
      const canClose = entry !== undefined && loaded.canClose(entry)
      const base = {
        key: `${key}\0+`,
        ...corner,
        // People use an open node, so its buttons stay, also over a name.
        ...((canClose || now !== 'closed') && { node: { id } }),
        align: 'center'
      } as const
      const named = (label: string) => `${label}: ${nodeName(node)}`
      if (now === 'loading') {
        yield {
          ...base,
          id: [id, 'stop'],
          name: named(text('stop')),
          collapsed: !entry!.isOpen,
          text: '…'
        }
        continue
      }
      const [plus, minus] =
        left !== 0 && canClose
          ? bothCorners(layer, shown, corner)
          : [corner, corner]
      if (now === 'failed')
        yield {
          ...base,
          ...plus,
          id: [id, 'open'],
          name: named(text('retry')),
          title: entry!.error!,
          collapsed: !entry!.isOpen,
          text: '!'
        }
      else if (left !== 0)
        yield {
          ...base,
          ...plus,
          id: [id, 'open'],
          name: named(text(canClose ? 'showMore' : 'show')),
          collapsed: !canClose,
          text: `+${left || ''}`
        }
      if (canClose)
        yield {
          ...base,
          ...minus,
          key: `${key}\0-`,
          id: [id, 'close'],
          name: named(text('hide')),
          collapsed: false,
          text: '−'
        }
    }
  }
  const layers =
    state.renderer && getGraphLayers<NodeData, EdgeData>(state.renderer)
  const layer = createCollapseControlLayer(
    'graphspotlight-neighbor-controls',
    controls,
    ([id, action]: readonly [GraphId, 'open' | 'close' | 'stop']) => {
      const entry = entries.get(String(id))
      if (action === 'open') open(id)
      else if (action === 'close') close(id)
      else if (entry) stop(entry)
    },
    ([id], others) => {
      const other = others.find((control) => control.id[0] === id)
      if (other) other.button.focus({ preventScroll: true })
      else focusGraph(surface)
    }
  )
  const buttonLayer = layers?.addLayer({
    ...layer,
    mount(root, context) {
      buttonRoot = root
      return layer.mount(root, context)
    }
  })
  if (!layers && options.buttons !== undefined && options.buttons !== 'none')
    report(missingLayersError('Drawing buttons to open neighbors'))

  const listeners = new AbortController()
  surface.addEventListener(
    'dblclick',
    (event) => {
      if (options.doubleClick === false || event.defaultPrevented) return
      if (!isGraphDrawing(surface, event.target)) return
      const pick = engine.pick(graphScreenPoint(surface, event))
      const node =
        pick?.type === 'node' ? engine.store.getNode(pick.nodeId) : undefined
      if (!node) return
      const entry = entries.get(node.key)
      if (stateOf(entry) === 'loading') return
      if (countLeft(node) !== 0) open(node.id)
      else if (entry && loaded.canClose(entry)) close(node.id)
    },
    { signal: listeners.signal }
  )

  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') return dispose()
    if (type === 'render:after') trackPointer()
    if (waiting.size + wanted.size > 0) globalThis.queueMicrotask(look)
  })
  const stopGraph = engine.onAny(() => {
    loaded.follow()
    if (!active) return
    globalThis.queueMicrotask(() => {
      if (!active) return
      for (const entry of waiting.keys())
        if (entries.get(entry.key) !== entry) waiting.delete(entry)
      look()
      notify()
    })
  })
  const removePart = setViewPart<NodeData, EdgeData, NeighborsPart>(
    engine,
    'neighbors',
    {
      read: () =>
        [...entries.values()].flatMap(({ isOpen, id, shown }) =>
          isOpen ? [[id, shown] as const] : []
        ),
      write(next) {
        if (!active) return
        const kept = new Set(next.map(([id]) => String(id)))
        for (const entry of [...entries.values()])
          if (!kept.has(entry.key)) closeEntry(entry)
        const known = next.filter(
          ([id]) => entries.get(String(id))?.isLoaded === true
        )
        for (const [id, shown] of known) loaded.restore(loaded.entry(id), shown)
        apply(false)
        for (const [id, shown] of next)
          if (!entries.get(String(id))?.isLoaded) wanted.set(String(id), shown)
        look()
        changed()
      }
    }
  )

  function dispose(): void {
    if (!active) return
    active = false
    clearTimeout(leaving)
    listeners.abort()
    removePart()
    stopEvents()
    stopGraph()
    buttonLayer?.dispose()
    status.remove()
    for (const entry of entries.values()) closeEntry(entry)
    if (!state.destroyed) loaded.apply(false)
    state.openNeighbors = null
  }

  look()
  engine.invalidateRender()
  const handle = Object.assign(() => dispose(), {
    update(next: GraphExpandOptions<NodeData, EdgeData>) {
      try {
        validate(next)
      } catch (error) {
        if (!next.onError) throw error
        next.onError(error)
        return
      }
      const before = options
      options = next
      if (
        active &&
        (before.buttons !== next.buttons ||
          before.neighborCount !== next.neighborCount ||
          before.labels !== next.labels)
      )
        engine.invalidateRender()
    },
    open,
    close,
    getOpened
  })
  menus.set(engine, (id) => {
    const node = engine.store.getNode(id)
    const entry = entries.get(String(id))
    if (!active || !node) return []
    const now = stateOf(entry)
    const left = countLeft(node)
    const canClose = entry !== undefined && loaded.canClose(entry)
    const label = now === 'failed' ? 'retry' : canClose ? 'showMore' : 'show'
    return [
      ...(now === 'loading'
        ? [{ label: text('stop'), onSelect: () => stop(entry!) }]
        : left !== 0 || now === 'failed'
          ? [
              {
                label: `${text(label)}${left ? ` (${left})` : ''}`,
                onSelect: () => open(id)
              }
            ]
          : []),
      ...(canClose ? [{ label: text('hide'), onSelect: () => close(id) }] : [])
    ]
  })
  return handle
}

const menus = new WeakMap<object, (id: GraphId) => readonly GraphMenuItem[]>()

/**
 * Entries for a context menu that open and close the neighbors of a node. Empty
 * for everything else, for a node that has no more, and without a `GraphExpand`.
 */
export function getExpandMenuItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  target: GraphMenuTarget<NodeData, EdgeData>
): readonly GraphMenuItem[] {
  return target.type === 'node'
    ? (menus.get(engine)?.(target.node.id) ?? [])
    : []
}

/** Two buttons need a corner each. */
function bothCorners<N, E>(
  layer: GraphLayerContext<N, E>,
  node: RenderNode<N>,
  corner: { readonly x: number; readonly y: number }
) {
  const { x } = layer.worldToScreen(node.position)
  // On top of a large circle, they stand side by side.
  const away = Math.max(corner.x - x, TARGET_PIXELS / 2 + 1)
  return [
    { x: x + away, y: corner.y },
    { x: x - away, y: corner.y }
  ] as const
}

function validate({
  load,
  pageSize = 25
}: {
  readonly load: unknown
  readonly pageSize?: number
}): void {
  if (typeof load !== 'function')
    throw new TypeError(
      'Opening neighbors needs a `load` function that returns the neighbors of a node.'
    )
  if (!(Number.isInteger(pageSize) && pageSize > 0))
    throw new TypeError(
      'The `pageSize` of opened neighbors must be a whole number from 1.'
    )
}
