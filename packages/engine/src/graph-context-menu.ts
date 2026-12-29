import type { PickResult, WorldPoint } from '@graphspotlight/renderer'
import {
  screenToWorld,
  graphScreenPoint,
  isCardTarget
} from '@graphspotlight/renderer/internal'

import type { GraphEngine } from './graph-engine.js'
import {
  create,
  findItem,
  graphSurface,
  itemName,
  markRow,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight,
  type GraphItem
} from './graph-items.js'

/** What a menu is for: a node, an edge, or a point on the background. */
export type GraphMenuTarget<NodeData = unknown, EdgeData = unknown> =
  | GraphItem<NodeData, EdgeData>
  | { readonly type: 'canvas'; readonly position: WorldPoint }

export interface GraphMenuItem {
  readonly label: string
  readonly onSelect: () => void
  readonly disabled?: boolean
}

/** `separator` draws a line. Empty entries are left out. */
export type GraphMenuEntry =
  GraphMenuItem | 'separator' | false | null | undefined

export interface GraphContextMenuTexts {
  /** Name of the menu on the background. Defaults to `Graph`. */
  readonly canvas?: string
}

export interface GraphContextMenuOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  /**
   * The entries for a node, an edge or the background. Without entries, the
   * browser shows its own menu. Pass the engine on to `getHideMenuItems`.
   */
  readonly items: (
    target: GraphMenuTarget<NodeData, EdgeData>,
    engine: GraphEngine<NodeData, EdgeData>
  ) => readonly GraphMenuEntry[]
  /** Translate the names that screen readers announce. */
  readonly labels?: GraphContextMenuTexts
}

export interface GraphContextMenuHandle<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** Closes the menu and stops listening. */
  (): void
  update(options: GraphContextMenuOptions<NodeData, EdgeData>): void
  close(): void
}

const LONG_PRESS_MS = 500
const LONG_PRESS_MOVE = 10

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
  let menu: HTMLElement | null = null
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

  /** Returns false when there is nothing to show. */
  function open(
    target: GraphMenuTarget<NodeData, EdgeData>,
    x: number,
    y: number
  ): boolean {
    const entries = options.items(target, engine).filter((entry) => !!entry)
    if (!entries.some((entry) => typeof entry === 'object')) return false
    close(false)
    focusedBefore = (surface.getRootNode() as Document | ShadowRoot)
      .activeElement as HTMLElement | null
    const element = create(
      document,
      'div',
      `${PANEL_STYLE}position:fixed;inset:auto;z-index:1000;min-width:160px;max-width:min(280px,calc(100vw - 16px));max-height:calc(100vh - 16px);margin:0;padding:4px;overflow:auto;box-shadow:0 4px 16px #0000004d;`
    )
    paintPanel(element, engine.getTheme())
    element.setAttribute('role', 'menu')
    const name =
      target.type === 'canvas'
        ? (options.labels?.canvas ?? 'Graph')
        : itemName(target)
    element.setAttribute('aria-label', name)
    if (target.type !== 'canvas') {
      const title = create(
        document,
        'div',
        'padding:4px 10px;opacity:0.75;overflow-wrap:anywhere;',
        name
      )
      title.setAttribute('aria-hidden', 'true')
      element.append(title)
    }
    for (const entry of entries) {
      if (entry === 'separator') {
        const line = create(
          document,
          'div',
          'margin:4px 0;border-top:1px solid;'
        )
        line.style.borderColor = engine.getTheme().edge.stroke
        line.setAttribute('role', 'separator')
        element.append(line)
        continue
      }
      const row = create(document, 'button', ROW_STYLE, entry.label)
      row.type = 'button'
      row.tabIndex = -1
      row.style.minHeight = `${rowHeight()}px`
      row.setAttribute('role', 'menuitem')
      if (entry.disabled) {
        row.setAttribute('aria-disabled', 'true')
        row.style.opacity = '0.6'
        row.style.cursor = 'default'
      }
      row.addEventListener('pointermove', () => row.focus())
      row.addEventListener('focus', () => markRow(row, true))
      row.addEventListener('blur', () => markRow(row, false))
      row.addEventListener('click', () => {
        if (entry.disabled) return
        close()
        entry.onSelect()
      })
      element.append(row)
    }
    element.addEventListener('keydown', onMenuKey)
    // The menu key also requests a menu from the browser, now for this one.
    element.addEventListener('contextmenu', (event) => event.preventDefault())
    surface.append(element)
    menu = element
    openedAt = engine.getViewport()
    // The top layer keeps it whole when the graph or a parent clips.
    if ('showPopover' in element) {
      element.popover = 'manual'
      element.showPopover()
    }
    const { offsetWidth: width, offsetHeight: height } = element
    const fits = (at: number, size: number, room: number) =>
      Math.max(8, at + size + 8 <= room ? at : Math.min(at, room - 8) - size)
    element.style.left = `${fits(x, width, window.innerWidth)}px`
    element.style.top = `${fits(y, height, window.innerHeight)}px`
    rowsOf(element)[0]?.focus({ preventScroll: true })
    return true
  }

  const rowsOf = (element: HTMLElement) =>
    Array.from(element.querySelectorAll<HTMLElement>('[role="menuitem"]'))

  function close(returnFocus = true): void {
    const element = menu
    if (!element) return
    menu = null
    const hadFocus = element.contains(
      (surface.getRootNode() as Document | ShadowRoot).activeElement
    )
    element.remove()
    if (!returnFocus || !hadFocus) return
    const before = focusedBefore?.isConnected ? focusedBefore : surface
    before.focus({ preventScroll: true })
  }

  function onMenuKey(event: KeyboardEvent): void {
    if (!menu || event.altKey || event.ctrlKey || event.metaKey) return
    const rows = rowsOf(menu)
    const current = rows.indexOf(event.target as HTMLElement)
    const last = rows.length - 1
    const { key } = event
    let next: number
    if (key === 'ArrowDown') next = current === last ? 0 : current + 1
    else if (key === 'ArrowUp') next = current <= 0 ? last : current - 1
    else if (key === 'Home') next = 0
    else if (key === 'End') next = last
    else if (key === 'Escape' || key === 'Tab') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    } else if (key.length === 1 && key !== ' ') {
      // A letter leads to the next entry that starts with it.
      const order = [...rows.slice(current + 1), ...rows.slice(0, current + 1)]
      next = rows.indexOf(
        order.find((row) =>
          row.textContent!.toLowerCase().startsWith(key.toLowerCase())
        )!
      )
      if (next < 0) return
    } else return
    event.preventDefault()
    event.stopPropagation()
    rows[next]?.focus()
  }

  function openAt(event: MouseEvent): boolean {
    const point = graphScreenPoint(surface, event)
    return open(
      targetOf(engine.pick(point), screenToWorld(engine.getViewport(), point)),
      event.clientX,
      event.clientY
    )
  }

  function openForKeyboard(): boolean {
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
    const box = surface.getBoundingClientRect()
    return open(
      targetOf(pick, screenToWorld(viewport, { x, y })),
      // The graph can be scaled on the page.
      box.left + (x / viewport.width) * box.width,
      box.top + (y / viewport.height) * box.height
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
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !(
          event.key === 'ContextMenu' ||
          (event.shiftKey && event.key === 'F10')
        ) ||
        !isGraphKey(event.target)
      )
        return
      if (openForKeyboard()) event.preventDefault()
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
      if (menu && !event.composedPath().includes(menu)) close(false)
    },
    { signal, capture: true }
  )
  window.addEventListener('blur', () => close(false), { signal })

  const stopRender = engine.onLifecycle('render:after', () => {
    const { center, zoom } = engine.getViewport()
    // The item is no longer next to the menu.
    if (
      zoom !== openedAt.zoom ||
      center.x !== openedAt.center.x ||
      center.y !== openedAt.center.y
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
    close: () => close()
  })
}
