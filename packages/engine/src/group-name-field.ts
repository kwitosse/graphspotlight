import { worldToScreen } from '@graphspotlight/renderer/internal'

import type { GraphEngine } from './graph-engine.js'
import {
  create,
  graphSurface,
  paintPanel,
  PANEL_STYLE,
  rowHeight
} from './graph-items.js'
import { groupBoxOf } from './group-layer.js'
import { groupViewNodeId } from './grouped-view.js'

const WIDTH = 180

/**
 * Opens a field for the name of a group, right at the group. Enter or a click
 * elsewhere keeps the name, Escape does not.
 */
export function editGroupName<N, E>(
  engine: GraphEngine<N, E>,
  groupId: string,
  before: string,
  label: string,
  rename: (name: string) => void
): void {
  const surface = graphSurface(engine)
  if (!surface) return
  const field = create(surface.ownerDocument, 'input')
  field.value = before
  field.setAttribute('aria-label', label)
  field.style.cssText = `${PANEL_STYLE}position:absolute;z-index:103;width:${WIDTH}px;height:${rowHeight() + 2}px;margin:0;padding:0 8px;visibility:hidden;font-size:${rowHeight() > 40 ? 16 : 13}px;`
  paintPanel(field, engine.getTheme())

  /** A new group appears a moment later, and then moves to its place. */
  function place(): void {
    const box = groupBoxOf(engine, groupId)
    const closed = engine
      .viewSnapshot()
      .nodes.find(({ key }) => key === groupViewNodeId(groupId))?.position
    const at = box ? { x: box.x, y: box.y } : closed
    if (!at) return
    const viewport = engine.getViewport()
    const { x, y } = worldToScreen(viewport, at)
    const height = rowHeight() + 2
    const within = (value: number, room: number) =>
      Math.max(4, Math.min(value, room - 4))
    field.style.left = `${within(box ? x : x - WIDTH / 2, viewport.width - WIDTH)}px`
    field.style.top = `${within(box ? y - height / 2 : y + 8, viewport.height - height)}px`
    if (field.style.visibility !== 'hidden') return
    field.style.visibility = ''
    field.focus({ preventScroll: true })
    field.select()
  }

  let isDone = false
  function finish(keeps: boolean, returnsFocus: boolean): void {
    if (isDone) return
    isDone = true
    stop()
    const name = field.value.trim()
    field.remove()
    if (returnsFocus) {
      const list = surface!.querySelector<HTMLElement>(
        '[data-graphspotlight-item-list]'
      )
      ;(list ?? surface!).focus({ preventScroll: true })
    }
    if (keeps && name && name !== before) rename(name)
  }
  const stop = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') finish(false, false)
    else if (type === 'render:after') place()
  })
  field.addEventListener('keydown', (event) => {
    // The keys of the graph do something else.
    event.stopPropagation()
    if (event.isComposing) return
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault()
      finish(event.key === 'Enter', true)
    }
  })
  for (const type of [
    'pointerdown',
    'click',
    'dblclick',
    'contextmenu'
  ] as const)
    field.addEventListener(type, (event) => event.stopPropagation())
  field.addEventListener('blur', () => finish(true, false))
  surface.append(field)
  place()
}
