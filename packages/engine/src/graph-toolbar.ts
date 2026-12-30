import type { GraphId } from '@graphspotlight/core'
import type { GraphItemRef } from '@graphspotlight/renderer'

import {
  cleanEntries,
  findShortcut,
  fitIcon,
  isEmptyElement,
  isSubmenu,
  type GraphMenuEntry,
  type GraphMenuRowEntry
} from './context-menu-entries.js'
import { openMenuPanel, type MenuPanel } from './context-menu-panel.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  findItems,
  graphSurface,
  isGraphKey,
  itemName,
  keepAttributes,
  markRow,
  paintPanel,
  PANEL_STYLE,
  recordOf,
  ROW_STYLE,
  rowHeight,
  showsSameItem,
  keepSelectionReport,
  type GraphItem,
  type GraphItemControlOptions
} from './graph-items.js'
import { createItemsPlace } from './item-place.js'
import { dangerColor, drawPath } from './menu-icon.js'
import {
  ariaShortcut,
  isApple,
  matchesShortcut,
  shortcutText
} from './menu-shortcut.js'
import type { GraphPopoverSide } from './graph-popover.js'
import { MARGIN, moveInGraph, placeBeside } from './place-beside.js'

export interface GraphToolbarTexts<NodeData = unknown, EdgeData = unknown> {
  /**
   * What screen readers call the toolbar. Defaults to `Actions for Berlin` or
   * `Actions for 3 items`.
   */
  readonly toolbar?: (items: readonly GraphItem<NodeData, EdgeData>[]) => string
  /** Leaves a submenu on small screens. Defaults to `Back`. */
  readonly back?: string
  /** Shows while the entries of a submenu load. Defaults to `Loading…`. */
  readonly loading?: string
  /** Shows when they cannot load. Defaults to `Could not load`. */
  readonly failed?: string
  /** Shows in a submenu without entries. Defaults to `Nothing to choose`. */
  readonly empty?: string
}

export interface GraphToolbarOptions<NodeData = unknown, EdgeData = unknown> {
  /**
   * The buttons for these items, with the same entries as in a context menu. An
   * entry with an icon shows only the icon and tells its label on hover and
   * focus. An entry with `items` opens a menu. Without buttons and without
   * content of its own, the toolbar stays away.
   */
  readonly items?: (
    items: readonly GraphItem<NodeData, EdgeData>[],
    engine: GraphEngine<NodeData, EdgeData>
  ) => readonly GraphMenuEntry[]
  /**
   * The nodes that the toolbar belongs to. An empty list closes it. Without
   * `nodeIds` and `edgeIds`, it belongs to everything that is selected.
   */
  readonly nodeIds?: readonly GraphId[]
  /** The edges that the toolbar belongs to. */
  readonly edgeIds?: readonly GraphId[]
  /**
   * The preferred side. Without enough room there, the toolbar takes another
   * one. Defaults to `top`.
   */
  readonly side?: GraphPopoverSide
  /** Translate the texts. */
  readonly labels?: GraphToolbarTexts<NodeData, EdgeData>
  /**
   * Called with the items that the toolbar belongs to, again when their data
   * changes, and with an empty list when it closes.
   */
  readonly onItemsChange?: (
    items: readonly GraphItem<NodeData, EdgeData>[]
  ) => void
  /** Gets the error when buttons cannot be made or entries cannot load. */
  readonly onError?: (error: unknown) => void
}

export interface GraphToolbarHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the toolbar and gives the element back as it was. */
  (): void
  update(options: GraphToolbarOptions<NodeData, EdgeData>): void
}

/** A button that keeps its element while its entry changes. */
interface Slot {
  readonly button: HTMLButtonElement
  readonly lead: HTMLElement
  readonly name: HTMLElement
  readonly arrow: HTMLElement
  entry: GraphMenuRowEntry
  icon?: GraphMenuRowEntry['icon']
  cleanup?: void | (() => void)
}

const ARROW_DOWN = 'M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z'
const FOCUSABLE =
  'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]'
/** A mouse that rests on a button shows its label. */
const TIP_MS = 400

/**
 * Turns an element into a toolbar at a node, an edge or everything that is
 * selected. It follows its items when the camera or the nodes move, and stays
 * inside the graph. The element's own children sit before the buttons. Put the
 * element inside the element of the graph, and mount the engine first. Works
 * with every renderer.
 */
export function attachGraphToolbar<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphToolbarOptions<NodeData, EdgeData> = {}
): GraphToolbarHandle<NodeData, EdgeData> {
  type Item = GraphItem<NodeData, EdgeData>
  const mounted = graphSurface(engine)
  if (mounted === null)
    throw new Error('Mount the engine before attaching a toolbar.')
  const surface = mounted
  const document = element.ownerDocument
  const window = document.defaultView!
  const apple = isApple(window)
  const listeners = new window.AbortController()
  const { signal } = listeners
  const restore = keepAttributes(element, ['style', 'role', 'aria-label'])
  const findPlace = createItemsPlace(engine['state'])
  const bar = create(document, 'div')
  const tip = create(document, 'div')
  tip.setAttribute('aria-hidden', 'true')
  let options = initialOptions
  keepSelectionReport(engine, options as GraphItemControlOptions)
  let active = true
  let items: readonly Item[] = []
  let refs: readonly GraphItemRef[] = []
  let entries: ReturnType<typeof cleanEntries> = []
  let slots: Slot[] = []
  let seen: readonly unknown[] = []
  /** Someone drags, pans or selects in the graph. */
  let isPressed = false
  let menu: { panel: MenuPanel; slot: Slot; view: string } | null = null
  let tipTimer = 0
  let focusedBefore: HTMLElement | null = null

  const followsSelection = () =>
    options.nodeIds === undefined && options.edgeIds === undefined
  const focused = () =>
    (element.getRootNode() as Document | ShadowRoot)
      .activeElement as HTMLElement | null
  const report = (error: unknown) => {
    if (options.onError) options.onError(error)
    else window.reportError(error)
  }
  const cameraKey = () => {
    const { center, zoom } = engine.getViewport()
    return `${center.x},${center.y},${zoom}`
  }

  function readItems(): readonly Item[] {
    const view = engine.getViewState()
    if (view.status !== 'current') return []
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    return followsSelection()
      ? findItems(view.snapshot, selectedNodeIds, selectedEdgeIds)
      : findItems(view.snapshot, options.nodeIds ?? [], options.edgeIds ?? [])
  }

  function readEntries(): typeof entries {
    if (items.length === 0 || !options.items) return []
    try {
      return cleanEntries(options.items(items, engine))
    } catch (error) {
      report(error)
      return []
    }
  }

  const leaveToGraph = () => {
    const before = focusedBefore?.isConnected ? focusedBefore : surface
    before.focus({ preventScroll: true })
  }

  function hideTip(): void {
    window.clearTimeout(tipTimer)
    tip.style.display = 'none'
  }

  /** The label of an icon, its keys, and why a button is off. */
  function showTip({ button, entry }: Slot): void {
    hideTip()
    if (menu) return
    const keys = isSubmenu(entry) ? undefined : entry.shortcut
    const first = [
      entry.icon ? entry.label : '',
      keys ? shortcutText(keys, apple) : ''
    ].filter(Boolean)
    if (first.length === 0 && !entry.description) return
    tip.replaceChildren(
      ...first.map((text, index) =>
        create(
          document,
          'span',
          index > 0 || !entry.icon ? 'opacity:0.75;' : '',
          text
        )
      ),
      ...(entry.description
        ? [create(document, 'span', 'width:100%;', entry.description)]
        : [])
    )
    tip.style.cssText = `${PANEL_STYLE}position:absolute;left:0;top:0;display:flex;flex-wrap:wrap;gap:0 12px;width:max-content;max-width:min(240px,${engine.getViewport().width - 2 * MARGIN}px);padding:4px 8px;font-size:12px;pointer-events:none;`
    paintPanel(tip, engine.getTheme())
    const outer = element.getBoundingClientRect()
    const box = button.getBoundingClientRect()
    const area = surface.getBoundingClientRect()
    const scale = outer.width / element.offsetWidth || 1
    const { offsetWidth: width, offsetHeight: height } = tip
    const middle = (box.left + box.right) / 2 - (width / 2) * scale
    const left = Math.max(
      area.left + MARGIN * scale,
      Math.min(middle, area.right - (MARGIN + width) * scale)
    )
    const fitsAbove = outer.top - area.top >= (height + 6) * scale
    tip.style.left = `${(left - outer.left) / scale - 1}px`
    tip.style.top = fitsAbove
      ? `${-height - 6}px`
      : `${element.offsetHeight + 4}px`
  }

  function closeMenu(returnFocus = true): void {
    if (!menu) return
    const { panel, slot } = menu
    menu = null
    const hadFocus = panel.element.contains(focused())
    panel.remove()
    slot.button.setAttribute('aria-expanded', 'false')
    paintButton(slot)
    if (returnFocus && hadFocus) slot.button.focus({ preventScroll: true })
  }

  function openMenu(slot: Slot): void {
    const { entry, button } = slot
    if (!isSubmenu(entry)) return
    hideTip()
    let loaded: readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>
    try {
      loaded = typeof entry.items === 'function' ? entry.items() : entry.items
    } catch (error) {
      loaded = Promise.reject(error as Error)
    }
    const panel = openMenuPanel({
      parent: surface,
      theme: engine.getTheme(),
      name: entry.label,
      titled: false,
      entries: loaded,
      content: null,
      at: button.getBoundingClientRect(),
      texts: () => options.labels ?? {},
      close: () => {
        closeMenu()
        askAgain()
      },
      onError: report
    })
    menu = { panel, slot, view: cameraKey() }
    button.setAttribute('aria-expanded', 'true')
    paintButton(slot)
  }

  /** What an entry did can change the buttons, for example from pin to unpin. */
  function askAgain(): void {
    window.queueMicrotask(() => {
      seen = []
      refresh()
    })
  }

  function run(entry: GraphMenuRowEntry): void {
    if (entry.disabled || isSubmenu(entry)) return
    hideTip()
    entry.onSelect()
    askAgain()
  }

  function paintButton({ button, entry }: Slot): void {
    const isOn =
      menu?.slot.button === button || (!isSubmenu(entry) && entry.checked)
    markRow(button, Boolean(isOn) || button.matches(':hover'))
    button.style.boxShadow =
      !isSubmenu(entry) && entry.checked
        ? 'inset 0 0 0 1px color-mix(in srgb, currentColor 45%, transparent)'
        : 'none'
  }

  function createSlot(entry: GraphMenuRowEntry): Slot {
    const button = create(document, 'button')
    button.type = 'button'
    const lead = create(
      document,
      'span',
      'display:flex;align-items:center;justify-content:center;width:18px;height:18px;'
    )
    lead.setAttribute('aria-hidden', 'true')
    const name = create(document, 'span')
    const arrow = create(document, 'span', 'display:flex;margin:0 -4px;')
    arrow.setAttribute('aria-hidden', 'true')
    arrow.append(drawPath(document, ARROW_DOWN, 14))
    const slot: Slot = { button, lead, name, arrow, entry }
    button.append(lead, name, arrow)
    button.addEventListener('click', () => {
      if (slot.entry.disabled) return
      if (!isSubmenu(slot.entry)) run(slot.entry)
      else if (menu?.slot === slot) closeMenu()
      else {
        closeMenu(false)
        openMenu(slot)
      }
    })
    button.addEventListener('pointerenter', (event) => {
      paintButton(slot)
      if (event.pointerType === 'touch') return
      window.clearTimeout(tipTimer)
      tipTimer = window.setTimeout(() => showTip(slot), TIP_MS)
    })
    button.addEventListener('pointerleave', () => {
      paintButton(slot)
      hideTip()
    })
    button.addEventListener('focus', () => {
      for (const { button: other } of slots)
        other.tabIndex = other === button ? 0 : -1
      if (button.matches(':focus-visible')) showTip(slot)
    })
    button.addEventListener('blur', hideTip)
    return slot
  }

  function drawSlot(slot: Slot, entry: GraphMenuRowEntry): void {
    const { button, lead, name, arrow } = slot
    const { label, icon, description, disabled } = entry
    slot.entry = entry
    if (icon !== slot.icon) {
      slot.cleanup?.()
      lead.replaceChildren()
      slot.icon = icon
      slot.cleanup =
        typeof icon === 'function'
          ? icon(lead)
          : icon
            ? lead.append(drawPath(document, icon, 18))
            : undefined
      fitIcon(lead)
    }
    lead.style.display = icon ? 'flex' : 'none'
    if (name.textContent !== label) name.textContent = label
    name.style.display = icon ? 'none' : ''
    const opens = isSubmenu(entry)
    arrow.style.display = opens ? 'flex' : 'none'
    const size = rowHeight()
    button.style.cssText = `${ROW_STYLE}flex:none;justify-content:center;gap:4px;width:auto;max-width:100%;min-width:${size}px;min-height:${size}px;padding:4px ${icon ? 6 : 10}px;outline-offset:-2px;`
    if (disabled) button.style.cursor = 'default'
    for (const part of [lead, name, arrow])
      part.style.opacity = disabled ? '0.6' : ''
    if (!opens && entry.danger && !disabled)
      button.style.color = dangerColor(engine.getTheme())
    const attributes: Record<string, string | undefined> = {
      'aria-label': label,
      'aria-description': description,
      'aria-disabled': disabled ? 'true' : undefined,
      'aria-pressed':
        opens || entry.checked === undefined
          ? undefined
          : String(entry.checked),
      'aria-keyshortcuts':
        !opens && entry.shortcut
          ? ariaShortcut(entry.shortcut, apple)
          : undefined,
      'aria-haspopup': opens ? 'menu' : undefined,
      'aria-expanded': opens ? String(menu?.slot === slot) : undefined
    }
    for (const [attribute, value] of Object.entries(attributes))
      if (value === undefined) button.removeAttribute(attribute)
      else button.setAttribute(attribute, value)
    paintButton(slot)
  }

  /** Changes the buttons in place, so that a press on one is not lost. */
  function drawEntries(): void {
    const theme = engine.getTheme()
    const before = slots
    const current = before.find(({ button }) => button === focused())
    const currentLabel = current?.entry.label
    const currentAt = current ? before.indexOf(current) : -1
    const next: Slot[] = []
    const children: Element[] = []
    const lines = Array.from(bar.children).filter(
      (child) => child.localName === 'div'
    )
    for (const entry of entries) {
      if (entry === 'separator') {
        const line = (lines.shift() ?? create(document, 'div')) as HTMLElement
        line.setAttribute('role', 'separator')
        line.setAttribute('aria-orientation', 'vertical')
        line.style.cssText = `align-self:stretch;margin:4px;border-left:1px solid ${theme.edge.stroke};`
        children.push(line)
        continue
      }
      const slot = before[next.length] ?? createSlot(entry)
      next.push(slot)
      children.push(slot.button)
    }
    slots = next
    // A menu of an entry that is gone would act on the wrong items.
    if (menu) {
      const entry = entries[children.indexOf(menu.slot.button)]
      const stays =
        entry &&
        entry !== 'separator' &&
        isSubmenu(entry) &&
        entry.label === menu.slot.entry.label
      if (!stays) closeMenu()
    }
    const buttons = entries.filter((entry) => entry !== 'separator')
    slots.forEach((slot, index) => drawSlot(slot, buttons[index]!))
    if (
      children.length !== bar.children.length ||
      children.some((child, index) => child !== bar.children[index])
    )
      bar.replaceChildren(...children)
    for (const slot of before.slice(slots.length)) slot.cleanup?.()
    const target =
      currentAt < 0
        ? undefined
        : (slots.find(({ entry }) => entry.label === currentLabel) ??
          slots[Math.min(currentAt, slots.length - 1)])
    if (target && target.button !== focused())
      target.button.focus({ preventScroll: true })
    if (
      !slots.some(({ button }) => button.tabIndex === 0 && button === focused())
    )
      slots.forEach(({ button }, index) => {
        button.tabIndex = index === 0 ? 0 : -1
      })
  }

  /** Bindings leave an empty box behind while there is no content. */
  const hasContent = () =>
    Array.from(element.children).some(
      (child) =>
        child !== bar &&
        child !== tip &&
        (child.localName !== 'div' || !isEmptyElement(child as HTMLElement))
    )

  function draw(): void {
    const { width } = engine.getViewport()
    const { style } = element
    const visibility =
      style.display !== 'none' && style.visibility === 'visible'
        ? 'visible'
        : 'hidden'
    // A new toolbar is hidden until `place` has found its position.
    style.cssText = `${PANEL_STYLE}position:absolute;left:0;top:0;z-index:100;display:flex;flex-wrap:wrap;align-items:center;gap:4px;visibility:${visibility};width:max-content;max-width:${Math.max(0, width - 2 * MARGIN)}px;padding:3px;pointer-events:${isPressed ? 'none' : 'auto'};box-shadow:0 2px 8px #0000003d;transform:${style.transform};`
    paintPanel(element, engine.getTheme())
    bar.style.cssText = `display:${entries.length > 0 ? 'flex' : 'none'};flex-wrap:wrap;align-items:center;gap:2px;max-width:100%;`
    const count = items.length
    element.setAttribute(
      'aria-label',
      options.labels?.toolbar?.(items) ??
        `Actions for ${count === 1 ? itemName(items[0]!) : `${count} items`}`
    )
  }

  function hide(): void {
    hideTip()
    if (element.contains(focused())) leaveToGraph()
    closeMenu(false)
    element.style.display = 'none'
  }

  function place(): void {
    if (element.style.display === 'none') return
    if (menu && menu.view !== cameraKey()) closeMenu()
    const target = findPlace(refs)
    if (target === null) {
      // It comes back with its items.
      if (!element.contains(focused())) element.style.visibility = 'hidden'
      return
    }
    const { width, height } = engine.getViewport()
    const size = { width: element.offsetWidth, height: element.offsetHeight }
    moveInGraph(
      element,
      surface,
      placeBeside(target, size, { width, height }, options.side)
    )
    element.style.visibility = 'visible'
  }

  const isShown = () => items.length > 0 && (entries.length > 0 || hasContent())

  function refresh(): void {
    if (!active) return
    const view = engine.getViewState()
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    const { width, height } = engine.getViewport()
    const now = [
      view.status === 'current' && view.snapshot,
      selectedNodeIds,
      selectedEdgeIds,
      engine.getTheme(),
      width,
      height,
      options
    ]
    if (now.some((value, index) => value !== seen[index])) {
      const next = readItems()
      const isSame =
        next.length === items.length &&
        next.every((item, index) => showsSameItem(item, items[index]!))
      // While a node is dragged, only its place changes.
      const onlyMoves =
        isPressed &&
        isSame &&
        now.slice(1).every((value, index) => value === seen[index + 1])
      seen = now
      if (!isSame) {
        items = next
        refs = next.map((item) => ({ type: item.type, id: recordOf(item).id }))
      }
      if (!onlyMoves) {
        entries = readEntries()
        if (isShown()) {
          draw()
          drawEntries()
        } else hide()
      }
      if (!isSame) options.onItemsChange?.(items)
    }
    place()
  }

  function moveFocus(event: KeyboardEvent, from: number): void {
    const isRightToLeft = window.getComputedStyle(element).direction === 'rtl'
    const last = slots.length - 1
    const step = isRightToLeft ? -1 : 1
    const next = {
      ArrowRight: from + step,
      ArrowLeft: from - step,
      Home: 0,
      End: last
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    slots[(next + slots.length) % slots.length]!.button.focus()
  }

  const findEntry = (event: KeyboardEvent) =>
    findShortcut(entries, (shortcut) => matchesShortcut(event, shortcut, apple))

  element.addEventListener(
    'keydown',
    (event) => {
      if (event.defaultPrevented) return
      if (event.key === 'Escape') {
        // Escape must not also close a dialog around the graph.
        event.preventDefault()
        event.stopPropagation()
        leaveToGraph()
        return
      }
      const at = slots.findIndex(({ button }) => button === event.target)
      if (at < 0) return
      // The graph must not move with the same key.
      if (event.key !== 'Tab') event.stopPropagation()
      const entry = findEntry(event)
      if (entry) {
        event.preventDefault()
        run(entry)
      } else if (event.key === 'ArrowDown' && isSubmenu(slots[at]!.entry)) {
        event.preventDefault()
        slots[at]!.button.click()
      } else moveFocus(event, at)
    },
    { signal }
  )
  element.addEventListener(
    'focusin',
    ({ relatedTarget }) => {
      const before = relatedTarget as HTMLElement | null
      if (
        before &&
        surface.contains(before) &&
        !element.contains(before) &&
        !menu?.panel.element.contains(before)
      )
        focusedBefore = before
    },
    { signal }
  )
  surface.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') hideTip()
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        !isGraphKey(surface, event.target) ||
        items.length === 0
      )
        return
      if (event.altKey && event.key === 'F10') {
        const target =
          slots.find(({ button }) => button.tabIndex === 0)?.button ??
          element.querySelector<HTMLElement>(FOCUSABLE)
        if (!target || element.style.visibility !== 'visible') return
        event.preventDefault()
        target.focus({ preventScroll: true })
        return
      }
      // With other items than the selected ones, a key could hit the wrong one.
      const entry = followsSelection() && findEntry(event)
      if (!entry) return
      event.preventDefault()
      run(entry)
    },
    { signal }
  )
  // Below a finger or a mouse that drags, the toolbar must not take over.
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (event.composedPath().includes(element)) return
      isPressed = true
      element.style.pointerEvents = 'none'
      hideTip()
    },
    { signal, capture: true }
  )
  for (const type of ['pointerup', 'pointercancel'] as const)
    window.addEventListener(
      type,
      () => {
        if (!isPressed) return
        isPressed = false
        element.style.pointerEvents = 'auto'
        askAgain()
      },
      { signal, capture: true }
    )
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!menu) return
      const path = event.composedPath()
      // The button that opened the menu closes it with its own click.
      if (
        !path.includes(menu.panel.element) &&
        !path.includes(menu.slot.button)
      )
        closeMenu(false)
    },
    { signal, capture: true }
  )
  window.addEventListener('blur', () => closeMenu(false), { signal })

  element.setAttribute('role', 'toolbar')
  element.style.display = 'none'
  element.append(bar, tip)
  tip.style.display = 'none'
  // Own content can load later or grow.
  const sizes =
    window.ResizeObserver && new window.ResizeObserver(() => active && place())
  sizes?.observe(element)
  const contents = new window.MutationObserver(() => {
    if (!active || isShown() === (element.style.display !== 'none')) return
    seen = []
    refresh()
  })
  contents.observe(element, { childList: true, subtree: true })
  refresh()
  const stopRender = engine.onLifecycle('render:after', refresh)
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    active = false
    hide()
  })

  return Object.assign(
    () => {
      active = false
      closeMenu(false)
      hideTip()
      listeners.abort()
      sizes?.disconnect()
      contents.disconnect()
      stopRender()
      stopDestroy()
      for (const { cleanup } of slots) cleanup?.()
      bar.remove()
      tip.remove()
      restore()
    },
    {
      update(next: GraphToolbarOptions<NodeData, EdgeData>) {
        options = next
        keepSelectionReport(engine, next as GraphItemControlOptions)
        refresh()
      }
    }
  )
}
