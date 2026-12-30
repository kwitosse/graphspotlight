import type { GraphEngine } from './graph-engine.js'
import {
  create,
  graphSurface,
  isOnNarrowGraph,
  rowHeight
} from './graph-items.js'

/** A panel on a phone may cover this part of the graph, and folds beyond it. */
const LARGEST_PART = 0.15

export interface PanelFold {
  /** Holds what folds away. */
  readonly body: HTMLElement
  /** Measures again, after the panel or its name has changed. */
  update(name: string): void
  dispose(): void
}

/**
 * Lets a panel start as a button where it would cover much of a narrow graph.
 * On wider graphs and for small panels, nothing changes. What a person chooses
 * stays.
 */
export function createPanelFold<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>
): PanelFold {
  const { ownerDocument: document } = element
  const body = create(document, 'div')
  const button = create(document, 'button')
  button.type = 'button'
  const caption = create(document, 'span', 'white-space:nowrap;')
  const arrow = create(document, 'span')
  arrow.setAttribute('aria-hidden', 'true')
  button.append(caption, arrow)
  element.append(body)
  let chosen: boolean | null = null
  let isOpen = true
  let width = engine.getViewport().width
  let ownWidth = ''

  function show(): void {
    body.style.display = isOpen ? 'block' : 'none'
    if (!isOpen) element.style.width = 'auto'
    else if (ownWidth) element.style.width = ownWidth
    arrow.textContent = isOpen ? '▴' : '▾'
    button.setAttribute('aria-expanded', String(isOpen))
  }
  function measure(): void {
    isOpen = true
    show()
    const surface = graphSurface(engine)
    const folds =
      surface !== null &&
      isOnNarrowGraph(engine, element) &&
      body.offsetWidth * body.offsetHeight >
        surface.clientWidth * surface.clientHeight * LARGEST_PART
    if (!folds) {
      button.remove()
      return
    }
    button.style.cssText = `display:flex;align-items:center;justify-content:space-between;gap:8px;box-sizing:border-box;width:calc(100% + 12px);min-height:${rowHeight()}px;margin:-6px;padding:2px 10px;border:0;border-radius:4px;background:none;color:inherit;font:inherit;font-weight:600;text-align:start;cursor:pointer;`
    if (!button.isConnected) element.prepend(button)
    isOpen = chosen ?? false
    show()
  }
  button.addEventListener('click', () => {
    isOpen = chosen = !isOpen
    show()
  })
  const stop = engine.onAnyLifecycle(({ type }) => {
    if (type !== 'render:after') return
    const next = engine.getViewport().width
    if (next === width) return
    width = next
    measure()
  })
  return {
    body,
    update(name) {
      caption.textContent = name
      ownWidth = element.style.width
      measure()
    },
    dispose() {
      stop()
      button.remove()
      body.remove()
    }
  }
}
