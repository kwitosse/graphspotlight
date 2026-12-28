import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'

import { createGraphRows, ROW_ATTRIBUTE, type GraphRows } from './card-rows.js'
import { cardAround } from './node-card-host.js'
import type { NodeContentStore } from './node-cards.js'

export interface GraphRowOptions {
  /** Names the row for `sourceRow` and `targetRow`. Unique within its node. */
  readonly id: string
  /** `false` leaves clicks and keys to the card. Defaults to true. */
  readonly selectable?: boolean
}

export interface AttachedGraphRow {
  update(options: GraphRowOptions): void
  dispose(): void
}

/** Tells all rows of a graph about changes that each would have to look for. */
interface RowWatch {
  readonly listeners: Set<() => void>
  stop(): void
}
const watches = new WeakMap<GraphRows, RowWatch>()

/**
 * Makes an element inside a card a row that edges can connect to. The element
 * has to be in the page already. Outside a card it stays plain content.
 */
export function attachGraphRow(
  element: HTMLElement,
  options: GraphRowOptions
): AttachedGraphRow {
  let card: ReturnType<typeof cardAround>
  let rows: GraphRows | undefined
  let unwatch: (() => void) | undefined
  let isDisposed = false
  let { id, selectable = true } = options
  let isButton = false
  let isSelected = false

  const set = (name: string, value: string | null) => {
    if (value === null) element.removeAttribute(name)
    else if (element.getAttribute(name) !== value)
      element.setAttribute(name, value)
  }
  const paint = () => {
    const mark = card && rows ? rows.mark(card.key, id) : 0
    const wasButton = isButton
    isSelected = (mark & 4) > 0
    isButton = selectable && (mark & 1) > 0
    set(ROW_ATTRIBUTE, id)
    set('data-selected', isSelected ? 'true' : null)
    set('data-on-path', (mark & 2) > 0 ? 'true' : null)
    set('data-selectable', isButton ? 'true' : null)
    if (!isButton && !wasButton) return
    set('role', isButton ? 'button' : null)
    set('aria-pressed', isButton ? String(isSelected) : null)
    // Hundreds of rows would be too many stops for the Tab key.
    const isStop =
      isSelected || cardOf(card?.store, card?.key)?.selected === true
    set('tabindex', isButton ? (isStop ? '0' : '-1') : null)
  }
  const onFocus = () => {
    if (isButton) rows?.reveal(element)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      !card ||
      !isButton ||
      event.defaultPrevented ||
      event.target !== element
    )
      return
    const isToggle = event.key === 'Enter' || event.key === ' '
    if (!isToggle && !(event.key === 'Escape' && isSelected)) return
    event.preventDefault()
    event.stopPropagation()
    rows?.select(
      isToggle && !isSelected ? { nodeId: card.id, rowId: id } : null
    )
  }

  element.addEventListener('focus', onFocus)
  element.addEventListener('keydown', onKeyDown)
  paint()
  // Frameworks tell about an element before they tell about the card around it.
  queueMicrotask(() => {
    card = isDisposed ? undefined : cardAround(element)
    if (!card) return
    rows = card.store.rows(createGraphRows)
    unwatch = watchRows(rows, card.store, element, paint)
    paint()
    rows.touch()
  })

  return {
    update(next) {
      ;({ id, selectable = true } = next)
      paint()
      rows?.touch()
    },
    dispose() {
      isDisposed = true
      unwatch?.()
      element.removeEventListener('focus', onFocus)
      element.removeEventListener('keydown', onKeyDown)
      rows?.touch()
    }
  }
}

const cardOf = (store: NodeContentStore<unknown> | undefined, key?: string) =>
  store?.get().find((card) => card.key === key)

function watchRows(
  rows: GraphRows,
  store: NodeContentStore<unknown>,
  element: HTMLElement,
  listener: () => void
): () => void {
  let watch = watches.get(rows)
  if (!watch) {
    watch = startWatch(rows, store, element)
    watches.set(rows, watch)
    // The app can have chosen a row before there was any.
    queueMicrotask(rows.update)
  }
  const { listeners, stop } = watch
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    stop()
    watches.delete(rows)
  }
}

function startWatch(
  rows: GraphRows,
  store: NodeContentStore<unknown>,
  element: HTMLElement
): RowWatch {
  const listeners = new Set<() => void>()
  const tell = () => {
    for (const listener of [...listeners]) listener()
  }
  const selectedKeys = () =>
    store
      .get()
      .filter(({ selected }) => selected)
      .map(({ key }) => key)
      .join('\n')
  let selected = selectedKeys()
  const stopRows = rows.subscribe(tell)
  const stopCards = store.subscribe(() => {
    const next = selectedKeys()
    if (next === selected) return
    selected = next
    tell()
  })
  // Content that comes or goes can move a row while its card keeps its size.
  const layer = element.closest(`[${CARD_ATTRIBUTE}]`)?.parentElement
  const observer =
    layer && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => rows.touch())
      : undefined
  if (layer)
    observer?.observe(layer, {
      childList: true,
      characterData: true,
      subtree: true
    })
  return {
    listeners,
    stop() {
      stopRows()
      stopCards()
      observer?.disconnect()
    }
  }
}
