import type { GraphEdge } from '@graphspotlight/core'
import { edgeNames, resultEdgeNames } from './companion-names.js'
import { companionSource } from './companion-source.js'
import type { GraphExploration, ExplorationItem } from './exploration.js'
import { LIST_ATTRIBUTE } from './input-target.js'

// Radio buttons of two lists on one page must not share a group.
let groups = 0

/** Mount an optional semantic alternative alongside the Canvas; never owns the engine.
 * Dispose before destroying the controller. DOM focus elsewhere is never captured.
 */
export function attachGraphCompanion(
  container: HTMLElement,
  controller: GraphExploration,
  options: {
    readonly label?: string
    readonly searchLabel?: string
    /** Maximum result rows per page. Omit to show all matches. */
    readonly pageSize?: number
    /**
     * Give each item one control that focuses and selects it, instead of a
     * focus button and a separate checkbox. Also omits empty sections.
     */
    readonly compact?: boolean
  } = {}
): () => void {
  const { pageSize, compact = false } = options
  if (
    pageSize !== undefined &&
    (!Number.isSafeInteger(pageSize) || pageSize < 1)
  )
    throw new RangeError(
      'Graph companion pageSize must be a positive safe integer.'
    )
  const document = container.ownerDocument
  const root = document.createElement('section')
  root.setAttribute('aria-label', options.label ?? 'Graph items')
  root.className = 'graphora-companion'
  const label = document.createElement('label')
  label.textContent = options.searchLabel ?? 'Search graph items'
  const search = document.createElement('input')
  search.type = 'search'
  label.append(search)
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  status.setAttribute('aria-atomic', 'true')
  const lists = new Map<'node' | 'edge', HTMLUListElement>()
  const headings = new Map<'node' | 'edge', HTMLHeadingElement>()
  root.append(label)
  if (!compact) root.append(status)
  const pager = pageSize === undefined ? null : document.createElement('div')
  let previous: HTMLButtonElement | undefined
  let next: HTMLButtonElement | undefined
  let page = 0
  let query: string | undefined
  const previousPage = () => {
    page--
    render()
  }
  const nextPage = () => {
    page++
    render()
  }
  if (pager) {
    pager.setAttribute('role', 'group')
    pager.setAttribute('aria-label', 'Result pages')
    previous = document.createElement('button')
    previous.type = 'button'
    previous.textContent = 'Previous page'
    previous.addEventListener('click', previousPage)
    next = document.createElement('button')
    next.type = 'button'
    next.textContent = 'Next page'
    next.addEventListener('click', nextPage)
    pager.append(previous, next)
    root.append(pager)
  }
  for (const [type, title] of [
    ['node', 'Nodes'],
    ['edge', 'Edges']
  ] as const) {
    const heading = document.createElement('h2')
    heading.textContent = title
    const list = document.createElement('ul')
    list.setAttribute('aria-label', title)
    lists.set(type, list)
    headings.set(type, heading)
    root.append(heading, list)
  }
  // Focus lengthens the status. Below the lists, a wrapped line cannot move a
  // row away between pointer down and up.
  if (compact) root.append(status)
  const rows = new Map<
    string,
    {
      element: HTMLLIElement
      name: HTMLElement
      button: HTMLButtonElement | null
      checkbox: HTMLInputElement
      reason: HTMLSpanElement
      item: ExplorationItem
    }
  >()
  const cleanupRows = new Map<string, () => void>()
  const source = companionSource(controller)
  const group = `graphspotlight-companion-${++groups}`
  let edges: readonly GraphEdge[] | undefined
  let names: ReturnType<typeof edgeNames> = new Map()
  let restoringFocus = false
  const onInput = () => controller.setQuery(search.value)
  search.addEventListener('input', onInput)
  container.append(root)

  function activeElement() {
    const tree = root.getRootNode() as Document | ShadowRoot
    return (tree.activeElement as HTMLElement | null) ?? null
  }

  function render() {
    const state = controller.getState()
    const active = activeElement()
    if (query !== state.query) {
      query = state.query
      page = 0
    }
    if (search.value !== state.query) search.value = state.query
    if (source) {
      const current = source.edges()
      if (current !== edges) names = edgeNames(current)
      edges = current
    } else names = resultEdgeNames(state.items)
    const total = state.items.length
    let items = state.items
    let announcement = state.announcement
    // The graph's own list already announces its focused item.
    const announcedElsewhere = active?.hasAttribute(LIST_ATTRIBUTE) === true
    if (state.focus && announcedElsewhere)
      announcement =
        announcement.slice(0, announcement.indexOf(' selected.') + 10) +
        (state.stale ? ' View unavailable.' : '')
    const focusedName =
      !announcedElsewhere &&
      state.focus?.type === 'edge' &&
      names.get(String(state.focus.edgeId))
    if (focusedName) {
      const plain = ` Focused ${focusedName.label}.`
      const qualified = ` Focused ${focusedName.title}.`
      const index = announcement.lastIndexOf(plain)
      announcement =
        index < 0
          ? announcement + qualified
          : announcement.slice(0, index) +
            qualified +
            announcement.slice(index + plain.length)
    }

    let fallback: HTMLElement | undefined
    if (pageSize !== undefined && previous && next) {
      page = Math.min(page, Math.max(0, Math.ceil(total / pageSize) - 1))
      const start = page * pageSize
      const end = Math.min(start + pageSize, total)
      items = state.items.slice(start, end)
      const range = `${total === 0 ? 0 : start + 1}–${end} of ${total} matches`
      const summary = `${total} matches`
      announcement = announcement.startsWith(summary + ': ')
        ? range + announcement.slice(summary.length)
        : `${range}. ${announcement}`
      previous.disabled = page === 0
      next.disabled = end === total
      if (active === previous && previous.disabled)
        fallback = next.disabled ? search : next
      if (active === next && next.disabled)
        fallback = previous.disabled ? search : previous
    }
    if (status.textContent !== announcement) status.textContent = announcement
    const nextKeys = new Set(items.map((item) => item.key))
    for (const [key, row] of rows) {
      if (nextKeys.has(key)) continue
      if (row.element.contains(active)) fallback = search
      cleanupRows.get(key)?.()
      cleanupRows.delete(key)
      row.element.remove()
      rows.delete(key)
    }
    let focusedRow: HTMLLIElement | undefined
    for (const item of items) {
      let row = rows.get(item.key)
      if (!row) {
        const element = document.createElement('li')
        element.dataset.graphoraItem = item.key
        const button = compact ? null : document.createElement('button')
        const name = button ?? document.createElement('span')
        const selectionLabel = document.createElement('label')
        const checkbox = document.createElement('input')
        checkbox.type = source?.singleSelection ? 'radio' : 'checkbox'
        if (source?.singleSelection) checkbox.name = group
        const reason = document.createElement('span')
        if (button) {
          button.type = 'button'
          selectionLabel.append(checkbox, ' Select')
          element.append(button, selectionLabel, reason)
        } else {
          selectionLabel.append(checkbox, ' ', name)
          element.append(selectionLabel, reason)
        }
        const created = { element, name, button, checkbox, reason, item }
        const focus = () => {
          if (!restoringFocus) controller.focus(created.item.target)
        }
        const select = () => {
          controller.select(created.item.target, checkbox.checked)
          // A host that owns the selection may not have accepted the change,
          // and a radio button has already cleared the others.
          for (const { checkbox, item } of rows.values())
            checkbox.checked = item.selected
        }
        const onKeyDown = (event: KeyboardEvent) => {
          if (event.key !== 'Enter') return
          // Enter would submit a surrounding form instead of selecting.
          event.preventDefault()
          if (!event.repeat) checkbox.click()
        }
        const focusable = button ?? checkbox
        focusable.addEventListener('focus', focus)
        button?.addEventListener('click', focus)
        checkbox.addEventListener('change', select)
        if (compact) checkbox.addEventListener('keydown', onKeyDown)
        cleanupRows.set(item.key, () => {
          focusable.removeEventListener('focus', focus)
          button?.removeEventListener('click', focus)
          checkbox.removeEventListener('change', select)
          checkbox.removeEventListener('keydown', onKeyDown)
        })
        row = created
        rows.set(item.key, row)
        lists.get(item.target.type)!.append(element)
      }
      row.item = item
      const name =
        item.target.type === 'edge' && names.get(String(item.target.edgeId))
      const title = name ? name.title : item.label
      if (row.name.textContent !== title) row.name.textContent = title
      row.button?.setAttribute(
        'aria-label',
        `Focus ${item.target.type} ${title}`
      )
      row.checkbox.setAttribute(
        'aria-label',
        `Select ${item.target.type} ${title}`
      )
      row.checkbox.checked = item.selected
      row.element.dataset.focused = String(item.focused)
      if (row.element.contains(active)) {
        if (item.visible) focusedRow = row.element
        else fallback = search
      }
      if (row.button) row.button.disabled = !item.visible
      row.checkbox.disabled = !item.visible
      row.reason.textContent =
        item.hiddenReason === null ? '' : ` ${item.hiddenReason}`
    }
    // Moving a keyed row may blur its control even if the row survives.
    for (const [type, list] of lists) {
      let anchor = list.firstElementChild
      for (const item of items.filter((item) => item.target.type === type)) {
        const row = rows.get(item.key)!
        if (row.element !== anchor) list.insertBefore(row.element, anchor)
        anchor = row.element.nextElementSibling
      }
      if (compact)
        headings.get(type)!.hidden = list.hidden = !list.firstElementChild
    }
    if (fallback) fallback.focus()
    else if (active && focusedRow && activeElement() !== active) {
      restoringFocus = true
      try {
        active.focus({ preventScroll: true })
      } finally {
        restoringFocus = false
      }
    }
  }
  const unsubscribe = controller.subscribe(render)
  const unsubscribeSource = source?.subscribe(() => {
    if (source.edges() !== edges) render()
  })
  render()
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    unsubscribe()
    unsubscribeSource?.()
    search.removeEventListener('input', onInput)
    previous?.removeEventListener('click', previousPage)
    next?.removeEventListener('click', nextPage)
    for (const cleanup of cleanupRows.values()) cleanup()
    cleanupRows.clear()
    rows.clear()
    root.remove()
  }
}
