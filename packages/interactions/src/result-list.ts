import type { ExplorationTarget } from './exploration.js'

export interface GraphResultListRow {
  readonly key: string
  readonly target: ExplorationTarget
  readonly label: string
  readonly description: string
  readonly available: boolean
  readonly unavailableReason: string | null
}
export interface GraphResultListState {
  readonly status:
    'idle' | 'pending' | 'ready' | 'empty' | 'filtered' | 'stale' | 'error'
  readonly message: string
  readonly rows: readonly GraphResultListRow[]
}
export interface GraphResultListOptions {
  readonly label?: string
  readonly onActivate?: (target: ExplorationTarget) => void
}
export interface GraphResultListHandle {
  update(state: GraphResultListState): void
  dispose(): void
}

/** Optional native semantic result presentation. Does not compute, select or own a graph. */
export function attachGraphResultList(
  container: HTMLElement,
  options: GraphResultListOptions = {}
): GraphResultListHandle {
  const document = container.ownerDocument
  const root = document.createElement('section')
  root.className = 'graphora-result-list'
  root.setAttribute(
    'aria-label',
    options.label ?? 'Graph investigation results'
  )
  root.tabIndex = -1
  const status = document.createElement('div')
  status.setAttribute('aria-live', 'polite')
  status.setAttribute('aria-atomic', 'true')
  const list = document.createElement('ol')
  list.setAttribute(
    'aria-label',
    options.label ?? 'Graph investigation results'
  )
  root.append(status, list)
  container.append(root)
  let disposed = false
  // Inside a shadow root, the document reports only the root's host.
  const activeElement = () =>
    ((root.getRootNode?.() as Document | undefined) ?? document).activeElement
  const rows = new Map<
    string,
    {
      element: HTMLLIElement
      button: HTMLButtonElement
      description: HTMLSpanElement
      value: GraphResultListRow
      activate: () => void
    }
  >()
  return {
    update(state) {
      if (disposed) return
      const keys = new Set<string>()
      for (const row of state.rows) {
        if (keys.has(row.key))
          throw new Error('Graph result list keys must be unique.')
        keys.add(row.key)
      }
      const focused = activeElement()
      const ownedFocus = root.contains(focused)
      root.setAttribute('aria-busy', String(state.status === 'pending'))
      root.dataset.status = state.status
      status.setAttribute('role', state.status === 'error' ? 'alert' : 'status')
      if (status.textContent !== state.message)
        status.textContent = state.message
      for (const [key, row] of rows)
        if (!keys.has(key)) {
          row.button.removeEventListener('click', row.activate)
          row.element.remove()
          rows.delete(key)
        }
      for (const [index, value] of state.rows.entries()) {
        let row = rows.get(value.key)
        if (!row) {
          const element = document.createElement('li')
          element.dataset.graphoraResult = value.key
          const button = document.createElement('button')
          button.type = 'button'
          const description = document.createElement('span')
          element.append(button, description)
          const created = {
            element,
            button,
            description,
            value,
            activate() {
              if (!disposed && created.value.available)
                options.onActivate?.(created.value.target)
            }
          }
          button.addEventListener('click', created.activate)
          row = created
          rows.set(value.key, row)
        }
        row.value = value
        row.button.textContent = value.label
        row.button.disabled = !value.available || !options.onActivate
        row.description.textContent = ` ${value.description}${value.unavailableReason ? ` — ${value.unavailableReason}` : ''}`
        const current = list.children.item(index)
        if (current !== row.element) list.insertBefore(row.element, current)
      }
      if (ownedFocus) {
        const button = focused as HTMLButtonElement | null
        if (!root.contains(focused) || button?.disabled)
          root.focus({ preventScroll: true })
        else if (activeElement() !== focused)
          (focused as HTMLElement).focus({ preventScroll: true })
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const row of rows.values())
        row.button.removeEventListener('click', row.activate)
      rows.clear()
      root.remove()
    }
  }
}
