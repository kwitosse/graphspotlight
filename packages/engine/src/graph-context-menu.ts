import type { Point } from '@graphspotlight/core'
import type {
  GraphItemRef,
  PickResult,
  WorldPoint
} from '@graphspotlight/renderer'
import {
  screenToWorld,
  graphScreenPoint,
  isCardTarget
} from '@graphspotlight/renderer/internal'

import {
  cleanEntries,
  findShortcut,
  isLater,
  type GraphMenuEntries
} from './context-menu-entries.js'
import {
  openMenuPanel,
  type MenuPanel,
  type MenuPlace
} from './context-menu-panel.js'
import type { GraphEngine } from './graph-engine.js'
import {
  findItem,
  graphSurface,
  itemName,
  recordOf,
  type GraphItem
} from './graph-items.js'
import { isApple, matchesShortcut } from './menu-shortcut.js'

/** What a menu is for: a node, an edge, or a point on the background. */
export type GraphMenuTarget<NodeData = unknown, EdgeData = unknown> =
  | GraphItem<NodeData, EdgeData>
  | { readonly type: 'canvas'; readonly position: WorldPoint }

export interface GraphContextMenuTexts {
  /** Name of the menu on the background. Defaults to `Graph`. */
  readonly canvas?: string
  /** Leaves a submenu on small screens. Defaults to `Back`. */
  readonly back?: string
  /** Shows while entries load. Defaults to `Loading…`. */
  readonly loading?: string
  /** Shows when entries cannot load. Defaults to `Could not load`. */
  readonly failed?: string
  /** Shows in a submenu without entries. Defaults to `Nothing to choose`. */
  readonly empty?: string
}

export interface GraphContextMenuOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  /**
   * The entries for a node, an edge or the background. Without entries, the
   * browser shows its own menu. Pass the engine on to `getHideMenuItems`. A
   * promise shows a sign until the entries are there. A key press in the graph
   * also calls it, to find the `shortcut` of an entry.
   */
  readonly items?: (
    target: GraphMenuTarget<NodeData, EdgeData>,
    engine: GraphEngine<NodeData, EdgeData>
  ) => GraphMenuEntries
  /**
   * An element of your own above the entries, or null for none. The menu takes it
   * in when it opens and removes it when it closes.
   */
  readonly content?: (
    target: GraphMenuTarget<NodeData, EdgeData>
  ) => HTMLElement | null
  /** Translate the texts. */
  readonly labels?: GraphContextMenuTexts
  /** Reports what the menu has opened for, and null when it closes. */
  readonly onOpenChange?: (
    target: GraphMenuTarget<NodeData, EdgeData> | null
  ) => void
  /** Gets the error when entries cannot load. */
  readonly onError?: (error: unknown) => void
}

export interface GraphContextMenuHandle<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** Closes the menu and stops listening. */
  (): void
  update(options: GraphContextMenuOptions<NodeData, EdgeData>): void
  /**
   * Opens the menu for a node or an edge, or for the background with `null`. With
   * `anchor`, such as a button, the menu opens at this element, and a second call
   * closes it. Returns false when no menu is open afterwards.
   */
  open(item: GraphItemRef | null, anchor?: Element): boolean
  close(): void
}

const LONG_PRESS_MS = 500
const LONG_PRESS_MOVE = 10

const pointPlace = (x: number, y: number): MenuPlace => ({
  left: x,
  top: y,
  right: x,
  bottom: y
})
/** The surface, its drawing or a node card, but not a panel above it. */
export function isGraphDrawing(
  surface: HTMLElement,
  target: EventTarget | null
): boolean {
  if (target === surface) return true
  const element = target as Element
  if (isCardTarget(surface, element)) return true
  return (
    element.localName === 'canvas' &&
    (element.parentElement === surface ||
      element.closest('[data-graphora-renderer="webgl"]')?.parentElement ===
        surface)
  )
}

/**
 * Opens a menu on a right click, a long press, the menu key or Shift+F10. Mount
 * the engine first. The menu leaves a right click to the app when a listener
 * has already prevented its default. Works with every renderer.
 */
export function attachGraphContextMenu<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphContextMenuOptions<NodeData, EdgeData>
): GraphContextMenuHandle<NodeData, EdgeData> {
  const mounted = graphSurface(engine)
  if (mounted === null)
    throw new Error('Mount the engine before attaching a context menu.')
  const surface = mounted
  const document = surface.ownerDocument
  const window = document.defaultView!
  const listeners = new window.AbortController()
  const { signal } = listeners
  let options = initialOptions
  let menu: MenuPanel | null = null
  let menuTarget: GraphMenuTarget<NodeData, EdgeData> | null = null
  let menuAnchor: Element | undefined
  let checkedView: unknown
  let itemsLoadLater = false
  let focusedBefore: HTMLElement | null = null
  let openedAt = engine.getViewport()
  let press: { id: number; x: number; y: number; timer: number } | null = null

  const isGraph = (target: EventTarget | null) =>
    isGraphDrawing(surface, target)
  /** Keys arrive at the surface or at the hidden list of its items. */
  const isGraphKey = (target: EventTarget | null) =>
    target === surface ||
    ((target as Element).parentElement === surface &&
      (target as Element).hasAttribute('data-graphspotlight-item-list'))

  function targetOf(
    pick: PickResult<NodeData, EdgeData> | null,
    position: WorldPoint
  ): GraphMenuTarget<NodeData, EdgeData> {
    const item =
      pick?.type === 'node'
        ? findItem(engine.viewSnapshot(), 'node', pick.nodeId)
        : pick?.type === 'edge'
          ? findItem(engine.viewSnapshot(), 'edge', pick.edgeId)
          : undefined
    return item ?? { type: 'canvas', position }
  }

  const report = (error: unknown) => {
    if (options.onError) options.onError(error)
    else window.reportError(error)
  }

  /** Returns false when there is nothing to show. */
  function open(
    target: GraphMenuTarget<NodeData, EdgeData>,
    at: MenuPlace,
    anchor?: Element
  ): boolean {
    const entries = options.items?.(target, engine) ?? []
    itemsLoadLater = isLater(entries)
    const hasEntries = isLater(entries) || cleanEntries(entries).length > 0
    close(false)
    const content = options.content?.(target) ?? null
    if (!hasEntries && !content) return false
    focusedBefore = (surface.getRootNode() as Document | ShadowRoot)
      .activeElement as HTMLElement | null
    openedAt = engine.getViewport()
    checkedView = readView()
    menuTarget = target
    menuAnchor = anchor
    const isCanvas = target.type === 'canvas'
    menu = openMenuPanel({
      parent: surface,
      theme: engine.getTheme(),
      name: isCanvas ? (options.labels?.canvas ?? 'Graph') : itemName(target),
      titled: !isCanvas,
      entries,
      content,
      at,
      texts: () => options.labels ?? {},
      close: () => close(),
      onError: report
    })
    options.onOpenChange?.(target)
    return true
  }

  function close(returnFocus = true): void {
    const panel = menu
    if (!panel) return
    menu = null
    menuTarget = null
    menuAnchor = undefined
    const hadFocus = panel.element.contains(
      (surface.getRootNode() as Document | ShadowRoot).activeElement
    )
    panel.remove()
    if (returnFocus && hadFocus) {
      const before = focusedBefore?.isConnected ? focusedBefore : surface
      before.focus({ preventScroll: true })
    }
    options.onOpenChange?.(null)
  }

  /** Null while the view waits for a repair. */
  const readView = () => {
    const view = engine.getViewState()
    return view.status === 'current' ? view.snapshot : null
  }
  /** Data that arrives while the menu is open can remove its item. */
  function isTargetGone(): boolean {
    const view = readView()
    if (!menuTarget || menuTarget.type === 'canvas' || !view) return false
    if (view === checkedView) return false
    checkedView = view
    return !findItem(view, menuTarget.type, recordOf(menuTarget).id)
  }

  function openAt(event: MouseEvent): boolean {
    const point = graphScreenPoint(surface, event)
    return open(
      targetOf(engine.pick(point), screenToWorld(engine.getViewport(), point)),
      pointPlace(event.clientX, event.clientY)
    )
  }

  /** What the keyboard acts on, and where it is in the graph. */
  function keyboardTarget() {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    const pick = engine.pickFocused(
      selectedNodeIds.length > 0
        ? { type: 'node', id: selectedNodeIds.at(-1)! }
        : selectedEdgeIds.length > 0
          ? { type: 'edge', id: selectedEdgeIds.at(-1)! }
          : undefined,
      true
    )
    const viewport = engine.getViewport()
    const { x, y } =
      pick && 'screenPoint' in pick
        ? pick.screenPoint
        : { x: viewport.width / 2, y: viewport.height / 2 }
    return {
      target: targetOf(pick, screenToWorld(viewport, { x, y })),
      point: { x, y }
    }
  }

  /** From the graph to the page, on which the graph can be scaled. */
  function inPage({ x, y }: Point): MenuPlace {
    const { width, height } = engine.getViewport()
    const box = surface.getBoundingClientRect()
    return pointPlace(
      box.left + (x / width) * box.width,
      box.top + (y / height) * box.height
    )
  }

  function openForKeyboard(): boolean {
    const { target, point } = keyboardTarget()
    return open(target, inPage(point))
  }

  /** Runs the entry with this shortcut, as if a person had opened the menu. */
  function runShortcut(event: KeyboardEvent): void {
    if (!options.items || itemsLoadLater) return
    // Keys that only move, and modifiers on their own.
    if (/^(Arrow|Control|Shift|Alt|Meta|Tab|Unidentified|Dead)/.test(event.key))
      return
    const entries = options.items(keyboardTarget().target, engine)
    if (isLater(entries)) {
      // Do not ask a server again with every key.
      itemsLoadLater = true
      entries.catch(report)
      return
    }
    const apple = isApple(window)
    const entry = findShortcut(entries, (shortcut) =>
      matchesShortcut(event, shortcut, apple)
    )
    if (!entry) return
    event.preventDefault()
    entry.onSelect()
  }

  function openFor(item: GraphItemRef | null, anchor?: Element): boolean {
    if (menu && anchor && menuAnchor === anchor) {
      close()
      return false
    }
    const found = item && findItem(engine.viewSnapshot(), item.type, item.id)
    if (item && !found) return false
    const bounds = item && engine.getItemPlace(item)?.bounds
    const { width, height, ...viewport } = engine.getViewport()
    const point = bounds
      ? {
          x: (bounds.left + bounds.right) / 2,
          y: (bounds.top + bounds.bottom) / 2
        }
      : { x: width / 2, y: height / 2 }
    return open(
      found ?? {
        type: 'canvas',
        position: screenToWorld({ ...viewport, width, height }, point)
      },
      anchor ? anchor.getBoundingClientRect() : inPage(point),
      anchor
    )
  }

  const stopPress = () => {
    if (press) window.clearTimeout(press.timer)
    press = null
  }
  surface.addEventListener(
    'contextmenu',
    (event) => {
      if (event.defaultPrevented || !isGraph(event.target)) return
      const isTouch = (event as PointerEvent).pointerType === 'touch'
      // A long press can open the menu before the browser asks for one.
      if (isTouch && menu) event.preventDefault()
      else if (openAt(event)) {
        event.preventDefault()
        if (isTouch) endGesture(event as PointerEvent)
      }
      stopPress()
    },
    { signal }
  )
  surface.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        !isGraphKey(event.target)
      )
        return
      const isMenuKey =
        event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')
      if (!isMenuKey || event.altKey || event.ctrlKey || event.metaKey)
        runShortcut(event)
      else if (openForKeyboard()) event.preventDefault()
    },
    { signal }
  )

  /** The finger must not also drag, pan or select when it leaves the graph. */
  function endGesture({ target, pointerId }: PointerEvent): void {
    target?.dispatchEvent(
      new window.PointerEvent('pointercancel', {
        pointerId,
        pointerType: 'touch',
        bubbles: true
      })
    )
  }
  surface.addEventListener(
    'pointerdown',
    (event) => {
      const isFirst = press === null
      stopPress()
      if (
        event.pointerType !== 'touch' ||
        !event.isPrimary ||
        !isFirst ||
        !isGraph(event.target)
      )
        return
      const { pointerId: id, clientX: x, clientY: y } = event
      const { target } = event
      const timer = window.setTimeout(() => {
        press = null
        if (openAt(event)) endGesture({ target, pointerId: id } as PointerEvent)
      }, LONG_PRESS_MS)
      press = { id, x, y, timer }
    },
    { signal }
  )
  surface.addEventListener(
    'pointermove',
    ({ pointerId, clientX, clientY }) => {
      if (
        press?.id === pointerId &&
        Math.hypot(clientX - press.x, clientY - press.y) > LONG_PRESS_MOVE
      )
        stopPress()
    },
    { signal }
  )
  for (const type of ['pointerup', 'pointercancel'] as const)
    surface.addEventListener(type, stopPress, { signal })
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!menu) return
      const path = event.composedPath()
      // The button that opened the menu closes it with its own click.
      if (path.includes(menu.element)) return
      if (!menuAnchor || !path.includes(menuAnchor)) close(false)
    },
    { signal, capture: true }
  )
  window.addEventListener('blur', () => close(false), { signal })

  const stopRender = engine.onLifecycle('render:after', () => {
    if (!menu) return
    const { center, zoom } = engine.getViewport()
    // The item is no longer next to the menu.
    if (
      zoom !== openedAt.zoom ||
      center.x !== openedAt.center.x ||
      center.y !== openedAt.center.y ||
      isTargetGone()
    )
      close()
  })
  const dispose = () => {
    stopPress()
    listeners.abort()
    stopRender()
    stopDestroy()
    close()
  }
  const stopDestroy = engine.onLifecycle('engine:destroyed', dispose)

  return Object.assign(dispose, {
    update(next: GraphContextMenuOptions<NodeData, EdgeData>) {
      options = next
    },
    open: openFor,
    close: () => close()
  })
}
