import type { GraphExploration, ExplorationItem } from './exploration.js'

/** Mount an optional semantic alternative alongside the Canvas; never owns the engine.
 * Dispose before destroying the controller. DOM focus elsewhere is never captured.
 */
export function attachGraphCompanion(
  container: HTMLElement,
  controller: GraphExploration,
  options: { readonly label?: string; readonly searchLabel?: string } = {}
): () => void {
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
  root.append(label, status)
  for (const [type, title] of [
    ['node', 'Nodes'],
    ['edge', 'Edges']
  ] as const) {
    const heading = document.createElement('h2')
    heading.textContent = title
    const list = document.createElement('ul')
    list.setAttribute('aria-label', title)
    lists.set(type, list)
    root.append(heading, list)
  }
  const rows = new Map<
    string,
    {
      element: HTMLLIElement
      button: HTMLButtonElement
      checkbox: HTMLInputElement
      reason: HTMLSpanElement
      item: ExplorationItem
    }
  >()
  const cleanupRows = new Map<string, () => void>()
  const onInput = () => controller.setQuery(search.value)
  search.addEventListener('input', onInput)
  container.append(root)

  function render() {
    const state = controller.getState()
    if (search.value !== state.query) search.value = state.query
    if (status.textContent !== state.announcement)
      status.textContent = state.announcement
    const nextKeys = new Set(state.items.map((item) => item.key))
    for (const [key, row] of rows) {
      if (nextKeys.has(key)) continue
      const ownedFocus = row.element.contains(document.activeElement)
      cleanupRows.get(key)?.()
      cleanupRows.delete(key)
      row.element.remove()
      rows.delete(key)
      if (ownedFocus) search.focus()
    }
    for (const item of state.items) {
      let row = rows.get(item.key)
      if (!row) {
        const element = document.createElement('li')
        element.dataset.graphoraItem = item.key
        const button = document.createElement('button')
        button.type = 'button'
        const selectionLabel = document.createElement('label')
        const checkbox = document.createElement('input')
        checkbox.type = 'checkbox'
        selectionLabel.append(checkbox, ' Select')
        const reason = document.createElement('span')
        element.append(button, selectionLabel, reason)
        const created = { element, button, checkbox, reason, item }
        const focus = () => controller.focus(created.item.target)
        const select = () =>
          controller.select(created.item.target, checkbox.checked)
        button.addEventListener('focus', focus)
        button.addEventListener('click', focus)
        checkbox.addEventListener('change', select)
        cleanupRows.set(item.key, () => {
          button.removeEventListener('focus', focus)
          button.removeEventListener('click', focus)
          checkbox.removeEventListener('change', select)
        })
        row = created
        rows.set(item.key, row)
        lists.get(item.target.type)!.append(element)
      }
      row.item = item
      row.button.textContent = item.label
      row.button.setAttribute(
        'aria-label',
        `Focus ${item.target.type} ${item.label}`
      )
      row.checkbox.setAttribute(
        'aria-label',
        `Select ${item.target.type} ${item.label}`
      )
      row.checkbox.checked = item.selected
      row.element.dataset.focused = String(item.focused)
      if (!item.visible && row.element.contains(document.activeElement))
        search.focus()
      row.button.disabled = !item.visible
      row.checkbox.disabled = !item.visible
      row.reason.textContent =
        item.hiddenReason === null ? '' : ` ${item.hiddenReason}`
    }
    // Reconcile source ordering only when it changed, retaining keyed controls.
    // Moving a focused element may blur it in browsers, so restore that same control.
    for (const [type, list] of lists) {
      let anchor = list.firstElementChild
      for (const item of state.items.filter(
        (item) => item.target.type === type
      )) {
        const row = rows.get(item.key)!
        if (row.element !== anchor) {
          const active = document.activeElement
          const ownedFocus = row.element.contains(active)
          list.insertBefore(row.element, anchor)
          if (ownedFocus && active !== null && 'focus' in active)
            (active as HTMLElement).focus({ preventScroll: true })
        }
        anchor = row.element.nextElementSibling
      }
    }
  }
  const unsubscribe = controller.subscribe(render)
  render()
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    unsubscribe()
    search.removeEventListener('input', onInput)
    for (const cleanup of cleanupRows.values()) cleanup()
    cleanupRows.clear()
    rows.clear()
    root.remove()
  }
}
