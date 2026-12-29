import type { ResolvedTheme } from '@graphspotlight/renderer'
import { renderColorScheme } from '@graphspotlight/renderer/internal'

import {
  cleanEntries,
  findShortcut,
  fitIcon,
  isLater,
  isSubmenu,
  type GraphMenuEntries,
  type GraphMenuEntry,
  type GraphMenuRowEntry,
  type GraphSubmenu
} from './context-menu-entries.js'
import {
  create,
  markRow,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight
} from './graph-items.js'
import {
  ariaShortcut,
  isApple,
  matchesShortcut,
  shortcutText
} from './menu-shortcut.js'

export interface MenuPanelTexts {
  readonly back?: string
  readonly loading?: string
  readonly failed?: string
  readonly empty?: string
}

export interface MenuPanelOptions {
  /** Where the panel goes in the page. */
  readonly parent: HTMLElement
  readonly theme: ResolvedTheme
  readonly name: string
  /** Shows the name above the entries. */
  readonly titled: boolean
  readonly entries: GraphMenuEntries
  /** Own content between the name and the entries. */
  readonly content: HTMLElement | null
  /** The point of the press, or the box of a button. */
  readonly at: MenuPlace
  readonly texts: () => MenuPanelTexts
  /** Closes the menu and gives the focus back. */
  readonly close: () => void
  readonly onError: (error: unknown) => void
}

export interface MenuPlace {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

export interface MenuPanel {
  readonly element: HTMLElement
  remove(): void
}

/** One list of entries: the menu itself, or a submenu that is open. */
interface Level {
  readonly panel: HTMLElement
  readonly list: HTMLElement
  /** The row that opened it. */
  readonly owner: HTMLElement | null
  readonly cleanups: (() => void)[]
  /** Places it again after its size has changed. */
  readonly place: () => void
}

interface Row {
  readonly label: string
  readonly item?: GraphMenuRowEntry
}

const SVG = 'http://www.w3.org/2000/svg'
const CHECK = 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'
const ARROW = 'M9.3 6.7 14.6 12l-5.3 5.3 1.4 1.4 6.7-6.7-6.7-6.7z'
const SMALL =
  'flex:none;display:flex;align-items:center;justify-content:center;'
const PANEL = `${PANEL_STYLE}position:fixed;inset:auto;z-index:1000;min-width:160px;max-width:min(320px,calc(100vw - 16px));max-height:calc(100vh - 16px);margin:0;padding:4px;overflow:auto;box-shadow:0 4px 16px #0000004d;`
/** Room between the menu and the edge of the window. */
const MARGIN = 8
/** A mouse that rests on an entry opens its submenu. */
const HOVER_MS = 120
/** A mouse on its way to an open submenu can cross other entries. */
const CROSS_MS = 300

/** Shows a menu. The caller decides when it closes. */
export function openMenuPanel(options: MenuPanelOptions): MenuPanel {
  const { parent, theme, close, content, texts } = options
  const document = parent.ownerDocument
  const window = document.defaultView!
  const apple = isApple(window)
  const isRightToLeft = window.getComputedStyle(parent).direction === 'rtl'
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches === true
  const isDark = renderColorScheme(theme) === 'dark'
  const danger = isDark ? '#ff8a7d' : '#a01818'
  const rowsByElement = new WeakMap<Element, Row>()
  const levels: Level[] = []
  let timer = 0
  let lastX = 0
  let hovered: HTMLElement | null = null
  let removed = false

  const stopTimer = () => {
    window.clearTimeout(timer)
    timer = 0
  }
  const startTimer = (run: () => void, milliseconds: number) => {
    timer = window.setTimeout(() => {
      timer = 0
      run()
    }, milliseconds)
  }
  const focused = () =>
    (parent.getRootNode() as Document | ShadowRoot).activeElement
  const rowsOf = ({ list }: Level) =>
    Array.from(list.children).flatMap((child) => {
      const row = child.matches('[role="none"]')
        ? child.firstElementChild
        : child
      return row && rowsByElement.has(row) ? [row as HTMLElement] : []
    })
  const focus = (element: HTMLElement | undefined) =>
    element?.focus({ preventScroll: true })
  const reveal = (row: HTMLElement | undefined) => {
    focus(row)
    row?.scrollIntoView?.({ block: 'nearest' })
  }

  function drawIcon(path: string, size: number): SVGSVGElement {
    const picture = document.createElementNS(SVG, 'svg')
    picture.setAttribute('viewBox', '0 0 24 24')
    picture.setAttribute('width', String(size))
    picture.setAttribute('height', String(size))
    picture.setAttribute('fill', 'currentColor')
    const shape = document.createElementNS(SVG, 'path')
    shape.setAttribute('d', path)
    picture.append(shape)
    return picture
  }

  function createRow(label: string, role: string, isDisabled = false) {
    const row = create(document, 'button', ROW_STYLE)
    row.type = 'button'
    row.tabIndex = -1
    row.style.minHeight = `${rowHeight()}px`
    row.style.outlineOffset = '-2px'
    row.setAttribute('role', role)
    const text = create(document, 'span', 'flex:1;min-width:0;')
    const name = create(document, 'span', '', label)
    text.append(name)
    row.append(text)
    if (isDisabled) {
      row.setAttribute('aria-disabled', 'true')
      row.style.cursor = 'default'
      name.style.opacity = '0.6'
    }
    row.addEventListener('focus', () => markRow(row, true))
    row.addEventListener('blur', () => {
      // The way to an open submenu stays marked.
      if (row.getAttribute('aria-expanded') !== 'true') markRow(row, false)
    })
    return { row, text }
  }

  function drawEntry(
    item: GraphMenuRowEntry,
    hasLead: boolean,
    level: Level
  ): HTMLElement {
    const { label, icon, description, disabled } = item
    const checked = isSubmenu(item) ? undefined : item.checked
    const { row, text } = createRow(
      label,
      checked === undefined ? 'menuitem' : 'menuitemcheckbox',
      disabled
    )
    rowsByElement.set(row, { label, item })
    if (hasLead) {
      const lead = create(document, 'span', `${SMALL}width:18px;height:18px;`)
      lead.setAttribute('aria-hidden', 'true')
      if (disabled) lead.style.opacity = '0.6'
      if (typeof icon === 'function') {
        const cleanup = icon(lead)
        fitIcon(lead)
        if (cleanup) level.cleanups.push(cleanup)
      } else if (icon) lead.append(drawIcon(icon, 18))
      else if (checked) lead.append(drawIcon(CHECK, 18))
      row.prepend(lead)
    }
    if (checked !== undefined) {
      row.setAttribute('aria-checked', String(checked))
      // The icon keeps its place, so the mark goes to the end.
      if (icon) {
        const mark = create(document, 'span', `${SMALL}width:18px;`)
        mark.setAttribute('aria-hidden', 'true')
        if (checked) mark.append(drawIcon(CHECK, 18))
        row.append(mark)
      }
    }
    if (description) {
      text.append(
        create(
          document,
          'span',
          'display:block;font-size:12px;opacity:0.8;',
          description
        )
      )
      // The name stays short, and the reason follows it.
      row.setAttribute('aria-label', label)
      row.setAttribute('aria-description', description)
    }
    if (isSubmenu(item)) {
      const arrow = create(
        document,
        'span',
        `${SMALL}margin-inline-end:-4px;${isRightToLeft ? 'transform:scaleX(-1);' : ''}`
      )
      arrow.setAttribute('aria-hidden', 'true')
      arrow.append(drawIcon(ARROW, 16))
      row.append(arrow)
      row.setAttribute('aria-haspopup', 'menu')
      row.setAttribute('aria-expanded', 'false')
      row.addEventListener('click', () => !disabled && openLevel(row, true))
      const wrapper = create(document, 'div')
      wrapper.setAttribute('role', 'none')
      wrapper.append(row)
      return wrapper
    }
    if (item.danger && !disabled) row.style.color = danger
    if (item.shortcut) {
      row.setAttribute('aria-keyshortcuts', ariaShortcut(item.shortcut, apple))
    }
    // Nobody needs keys for a finger.
    if (item.shortcut && !isCoarse) {
      const keys = create(
        document,
        'span',
        'flex:none;margin-inline-start:16px;opacity:0.75;',
        shortcutText(item.shortcut, apple)
      )
      keys.setAttribute('aria-hidden', 'true')
      row.append(keys)
    }
    row.addEventListener('click', () => {
      if (disabled) return
      close()
      item.onSelect()
    })
    return row
  }

  /** A line that says why there are no entries, for example while they load. */
  function drawNote(level: Level, label: string): void {
    const { row } = createRow(label, 'menuitem', true)
    rowsByElement.set(row, { label })
    level.list.append(row)
  }

  function drawEntries(level: Level, entries: readonly GraphMenuEntry[]): void {
    const clean = cleanEntries(entries)
    const hasLead = clean.some(
      (entry) =>
        entry !== 'separator' &&
        (entry.icon || (!isSubmenu(entry) && entry.checked !== undefined))
    )
    for (const entry of clean) {
      if (entry !== 'separator') {
        level.list.append(drawEntry(entry, hasLead, level))
        continue
      }
      const line = create(document, 'div', 'margin:4px 0;border-top:1px solid;')
      line.style.borderColor = theme.edge.stroke
      line.setAttribute('role', 'separator')
      level.list.append(line)
    }
    if (clean.length === 0)
      drawNote(level, texts().empty ?? 'Nothing to choose')
  }

  /** Draws what is there now. Entries that load later replace a note. */
  function fill(level: Level, entries: GraphMenuEntries): void {
    if (!isLater(entries)) {
      drawEntries(level, entries)
      return
    }
    drawNote(level, texts().loading ?? 'Loading…')
    const note = level.list.lastElementChild!
    const finish = (draw: () => void) => {
      if (removed || !levels.includes(level)) return
      const hadFocus = focused() === note
      note.remove()
      draw()
      level.place()
      if (hadFocus) focus(rowsOf(level).find((row) => !isBack(row)))
    }
    entries.then(
      (loaded) => finish(() => drawEntries(level, loaded)),
      (error: unknown) => {
        finish(() => drawNote(level, texts().failed ?? 'Could not load'))
        options.onError(error)
      }
    )
  }
  const isBack = (row: HTMLElement) => row.hasAttribute('data-back')

  /** Shows the panel above everything, also when the graph or a parent clips. */
  function show(panel: HTMLElement): void {
    if (!('showPopover' in panel)) return
    panel.popover = 'manual'
    panel.showPopover()
  }
  const clamp = (at: number, size: number, room: number) =>
    Math.max(MARGIN, Math.min(at, room - MARGIN - size))

  function placeRoot(panel: HTMLElement): void {
    const { at } = options
    const { offsetWidth: width, offsetHeight: height } = panel
    const start = isRightToLeft ? at.right - width : at.left
    const other = isRightToLeft ? at.left : at.right - width
    const fitsBeside =
      start >= MARGIN && start + width + MARGIN <= window.innerWidth
    panel.style.left = `${clamp(fitsBeside ? start : other, width, window.innerWidth)}px`
    const fitsBelow = at.bottom + height + MARGIN <= window.innerHeight
    panel.style.top = `${clamp(fitsBelow ? at.bottom : at.top - height, height, window.innerHeight)}px`
  }

  function openLevel(owner: HTMLElement, takesFocus: boolean): void {
    stopTimer()
    const depth = levels.findIndex((level) => rowsOf(level).includes(owner))
    const { item, label } = rowsByElement.get(owner)!
    const outer = levels[depth]!
    let level = levels[depth + 1]
    if (level?.owner !== owner) {
      closeFrom(depth + 1)
      const panel = create(document, 'div', PANEL)
      paintPanel(panel, theme)
      panel.setAttribute('role', 'menu')
      panel.setAttribute('aria-label', label)
      owner.parentElement!.append(panel)
      owner.setAttribute('aria-expanded', 'true')
      markRow(owner, true)
      const place = () => placeBeside(level!, owner, outer.panel)
      level = { panel, list: panel, owner, cleanups: [], place }
      levels.push(level)
      const { items } = item as GraphSubmenu
      try {
        fill(level, typeof items === 'function' ? items() : items)
      } catch (error) {
        drawNote(level, texts().failed ?? 'Could not load')
        options.onError(error)
      }
      show(panel)
      place()
    }
    if (takesFocus)
      focus(rowsOf(level).find((row) => !isBack(row)) ?? rowsOf(level)[0])
  }

  function placeBeside(
    level: Level,
    owner: HTMLElement,
    outer: HTMLElement
  ): void {
    const { panel, list } = level
    const box = outer.getBoundingClientRect()
    const { offsetWidth: width } = panel
    const rightAt = box.right - 2
    const leftAt = box.left + 2 - width
    const fitsRight = rightAt + width + MARGIN <= window.innerWidth
    const fitsLeft = leftAt >= MARGIN
    const goesLeft = isRightToLeft ? fitsLeft : !fitsRight && fitsLeft
    const isStacked = !fitsRight && !fitsLeft
    // On a phone, the submenu covers the menu and needs a way back.
    if (isStacked && !rowsOf(level).some(isBack)) {
      const { row } = createRow(texts().back ?? 'Back', 'menuitem')
      rowsByElement.set(row, { label: texts().back ?? 'Back' })
      row.setAttribute('data-back', '')
      const arrow = create(
        document,
        'span',
        `${SMALL}width:18px;${isRightToLeft ? '' : 'transform:scaleX(-1);'}`
      )
      arrow.setAttribute('aria-hidden', 'true')
      arrow.append(drawIcon(ARROW, 16))
      row.prepend(arrow)
      row.addEventListener('click', () => {
        closeFrom(levels.indexOf(level))
        focus(owner)
      })
      list.prepend(row)
      panel.style.minWidth = `${box.width}px`
      panel.style.minHeight = `${box.height}px`
    }
    const { offsetWidth, offsetHeight } = panel
    const x = isStacked ? box.left : goesLeft ? leftAt : rightAt
    // The first entry lies next to the entry that opened it.
    const y = isStacked ? box.top : owner.getBoundingClientRect().top - 5
    panel.style.left = `${clamp(x, offsetWidth, window.innerWidth)}px`
    panel.style.top = `${clamp(y, offsetHeight, window.innerHeight)}px`
  }

  function closeFrom(depth: number): void {
    stopTimer()
    while (levels.length > depth) {
      const { panel, owner, cleanups } = levels.pop()!
      if (owner) {
        owner.setAttribute('aria-expanded', 'false')
        // The focus stays in the menu.
        if (panel.contains(focused())) focus(owner)
        else if (focused() !== owner) markRow(owner, false)
      }
      for (const cleanup of cleanups) cleanup()
      panel.remove()
    }
  }

  function rowAt(target: EventTarget | null): [HTMLElement, number] | null {
    const row = (target as Element).closest<HTMLElement>('[role^="menuitem"]')
    const depth = levels.findIndex((level) =>
      row ? rowsOf(level).includes(row) : false
    )
    return row && depth >= 0 ? [row, depth] : null
  }

  function onPointerMove(event: PointerEvent): void {
    const { clientX: x } = event
    const from = lastX
    lastX = x
    const found = rowAt(event.target)
    // A finger opens a submenu with a tap.
    if (!found || event.pointerType === 'touch') return
    const [row, depth] = found
    if (row === hovered && timer !== 0) return
    hovered = row
    stopTimer()
    const visit = () => {
      if (levels[depth + 1]?.owner === row) return
      closeFrom(depth + 1)
      if (focused() !== row) focus(row)
      if (
        row.getAttribute('aria-expanded') === 'false' &&
        row.getAttribute('aria-disabled') !== 'true'
      )
        startTimer(() => openLevel(row, false), HOVER_MS)
    }
    const inner = levels[depth + 1]
    if (inner && inner.owner !== row) {
      const { left, right } = inner.panel.getBoundingClientRect()
      const middle = (left + right) / 2
      if (Math.abs(x - middle) < Math.abs(from - middle)) {
        startTimer(visit, CROSS_MS)
        return
      }
    }
    visit()
  }

  function onKeyDown(event: KeyboardEvent): void {
    const { key } = event
    const found = rowAt(event.target)
    const take = () => {
      event.preventDefault()
      event.stopPropagation()
    }
    if (event.defaultPrevented) return
    if (!found && content?.contains(event.target as Node)) {
      // The content uses its own keys.
      if (key === 'Escape') {
        take()
        close()
      } else if (key === 'Tab') moveTab(event)
      return
    }
    const depth = found?.[1] ?? 0
    const level = levels[depth]!
    // A key of an entry goes before the search for its first letter.
    const shown = rowsOf(level).flatMap((row) => {
      const item = rowsByElement.get(row)!.item
      return item && !isSubmenu(item) ? [item] : []
    })
    const direct = findShortcut(shown, (shortcut) =>
      matchesShortcut(event, shortcut, apple)
    )
    if (direct) {
      take()
      close()
      direct.onSelect()
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (key === 'Escape') {
      take()
      if (depth === 0) close()
      else closeFrom(depth)
      return
    }
    if (key === 'Tab') {
      if (content) moveTab(event)
      else {
        take()
        close()
      }
      return
    }
    const [opens, returns] = isRightToLeft
      ? ['ArrowLeft', 'ArrowRight']
      : ['ArrowRight', 'ArrowLeft']
    if (key === opens || key === returns) {
      take()
      if (key === returns) {
        if (depth > 0) closeFrom(depth)
      } else if (
        found &&
        found[0].hasAttribute('aria-haspopup') &&
        found[0].getAttribute('aria-disabled') !== 'true'
      )
        openLevel(found[0], true)
      return
    }
    const rows = rowsOf(level)
    const current = found ? rows.indexOf(found[0]) : -1
    const last = rows.length - 1
    let next: number
    if (key === 'ArrowDown') next = current === last ? 0 : current + 1
    else if (key === 'ArrowUp') next = current <= 0 ? last : current - 1
    else if (key === 'Home') next = 0
    else if (key === 'End') next = last
    else if (key.length === 1 && key !== ' ') {
      // A letter leads to the next entry that starts with it.
      const order = [...rows.slice(current + 1), ...rows.slice(0, current + 1)]
      next = rows.indexOf(
        order.find((row) =>
          rowsByElement
            .get(row)!
            .label.toLowerCase()
            .startsWith(key.toLowerCase())
        )!
      )
    } else return
    take()
    if (next < 0) return
    // An open submenu belongs to the entry that people leave.
    if (rows[next] !== levels[depth + 1]?.owner) closeFrom(depth + 1)
    reveal(rows[next])
  }

  /** Tab goes through the own content and the entries, and stays inside. */
  function moveTab(event: KeyboardEvent): void {
    const stops = [
      ...Array.from(
        content!.querySelectorAll<HTMLElement>(
          'a[href],button,input,select,textarea,[tabindex]'
        )
      )
    ].filter(
      (element) =>
        element.tabIndex >= 0 &&
        !(element as HTMLButtonElement).disabled &&
        element.getClientRects().length > 0
    )
    const firstRow = rowsOf(levels[0]!)[0]
    if (firstRow) stops.push(firstRow)
    const now = focused()
    const isInRows = levels.some(({ list }) => list.contains(now))
    const at = isInRows ? stops.length - 1 : stops.indexOf(now as HTMLElement)
    const next = event.shiftKey
      ? at <= 0
        ? stops.length - 1
        : at - 1
      : (at + 1) % stops.length
    event.preventDefault()
    event.stopPropagation()
    if (isInRows) closeFrom(1)
    focus(stops[next])
  }

  const root = create(document, 'div', PANEL)
  paintPanel(root, theme)
  root.setAttribute('role', content ? 'dialog' : 'menu')
  root.setAttribute('aria-label', options.name)
  if (options.titled) {
    const title = create(
      document,
      'div',
      'padding:4px 10px;opacity:0.75;overflow-wrap:anywhere;',
      options.name
    )
    title.setAttribute('aria-hidden', 'true')
    root.append(title)
  }
  let list = root
  if (content) {
    const area = create(document, 'div', 'padding:4px 10px 8px;')
    area.append(content)
    list = create(document, 'div')
    list.setAttribute('role', 'menu')
    list.setAttribute('aria-label', options.name)
    root.append(area, list)
    root.tabIndex = -1
    root.style.outline = 'none'
  }
  const level: Level = {
    panel: root,
    list,
    owner: null,
    cleanups: [],
    place: () => placeRoot(root)
  }
  levels.push(level)
  if (content && !isLater(options.entries) && !cleanEntries(options.entries)[0])
    list.remove()
  else fill(level, options.entries)
  root.addEventListener('keydown', onKeyDown)
  root.addEventListener('pointermove', onPointerMove)
  // The menu key also requests a menu from the browser, now for this one.
  root.addEventListener('contextmenu', (event) => event.preventDefault())
  parent.append(root)
  show(root)
  placeRoot(root)
  // Own content can load later or grow.
  const Observer = content ? window.ResizeObserver : undefined
  const observer = Observer && new Observer(() => placeRoot(root))
  observer?.observe(root)
  focus(content ? root : rowsOf(level)[0])

  return {
    element: root,
    remove() {
      if (removed) return
      removed = true
      observer?.disconnect()
      closeFrom(0)
      content?.remove()
    }
  }
}
