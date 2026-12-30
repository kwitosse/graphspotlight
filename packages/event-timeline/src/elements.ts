import { create } from '@graphspotlight/engine/internal'

import type { GraphEventTimelineTexts } from './options.js'
import type { GraphEventTimelineSort } from './rows.js'

export const AXIS_HEIGHT = 26
export const OVERVIEW_HEIGHT = 22

export const HIDDEN =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;'
const ICONS = {
  zoomIn: 'M8 3v10M3 8h10',
  zoomOut: 'M3 8h10',
  showAll: 'M2.5 4v8M13.5 4v8M4.5 8h7M6.5 6l-2 2 2 2M9.5 6l2 2-2 2'
}
/** A pin, drawn for a box of 16 units. */
export const PIN_ICON = 'M5.5 2.5h5M6.5 2.5v4l-2 3h7l-2-3v-4M8 9.5v4.5'
const SVG = 'http://www.w3.org/2000/svg'

export function createIcon(document: Document, path: string): SVGSVGElement {
  const icon = document.createElementNS(SVG, 'svg')
  icon.setAttribute('viewBox', '0 0 16 16')
  icon.setAttribute('width', '16')
  icon.setAttribute('height', '16')
  icon.setAttribute('aria-hidden', 'true')
  icon.style.cssText =
    'display:block;margin:auto;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;'
  const shape = document.createElementNS(SVG, 'path')
  shape.setAttribute('d', path)
  icon.append(shape)
  return icon
}

export const SORTS: readonly (readonly [
  GraphEventTimelineSort,
  'sortFirst' | 'sortLast' | 'sortName' | 'sortEvents',
  string
])[] = [
  ['first', 'sortFirst', 'First event'],
  ['last', 'sortLast', 'Latest event'],
  ['events', 'sortEvents', 'Most events'],
  ['name', 'sortName', 'Name']
]

/** Everything in the timeline except its rows and the slider. */
export function createElements(document: Document) {
  const add = <Name extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    name: Name,
    style = ''
  ): HTMLElementTagNameMap[Name] => {
    const element = create(document, name, style)
    parent.append(element)
    return element
  }
  const root = document.createDocumentFragment()
  const bar = create(
    document,
    'div',
    'flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:4px 4px 4px 10px;'
  )
  const range = add(bar, 'span', 'flex:1 1 150px;min-width:0;')
  const sort = add(bar, 'select')
  for (const [value] of SORTS) add(sort, 'option').value = value
  const createButton = (name: keyof typeof ICONS) => {
    const button = add(bar, 'button')
    button.type = 'button'
    button.append(createIcon(document, ICONS[name]))
    return { name, button }
  }
  const buttons = (['zoomOut', 'zoomIn', 'showAll'] as const).map(createButton)

  const axis = create(
    document,
    'canvas',
    `flex:none;height:${AXIS_HEIGHT}px;touch-action:pan-y;cursor:grab;`
  )
  axis.setAttribute('aria-hidden', 'true')

  const scroller = create(
    document,
    'div',
    'position:relative;flex:1 1 320px;contain:inline-size;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;'
  )
  scroller.tabIndex = -1
  const spacer = add(scroller, 'div', 'position:relative;min-height:100%;')
  const stage = add(
    spacer,
    'div',
    'position:sticky;top:0;overflow:hidden;overflow:clip;'
  )
  const names = add(stage, 'div', 'position:absolute;inset:0 auto 0 0;')
  names.setAttribute('role', 'grid')
  // Its focus outline has to show above the canvas in it.
  const chart = add(
    stage,
    'div',
    'position:absolute;inset:0 0 0 auto;isolation:isolate;touch-action:pan-y;outline-offset:-2px;user-select:none;-webkit-user-select:none;'
  )
  chart.tabIndex = 0
  chart.setAttribute('role', 'listbox')
  chart.setAttribute('aria-multiselectable', 'true')
  const canvas = add(
    chart,
    'canvas',
    'position:absolute;z-index:-1;top:0;left:0;'
  )
  canvas.setAttribute('aria-hidden', 'true')
  // Screen readers say a new element, but not a new text in the same one.
  const options = [0, 1].map(() => {
    const option = add(chart, 'div', HIDDEN)
    option.setAttribute('role', 'option')
    option.hidden = true
    return option
  })
  const tip = add(
    stage,
    'div',
    'position:absolute;display:none;z-index:2;max-width:260px;padding:6px 8px;border:1px solid;border-radius:6px;pointer-events:none;overflow-wrap:anywhere;white-space:pre-line;'
  )
  tip.setAttribute('aria-hidden', 'true')
  const empty = create(document, 'div', 'padding:12px;')
  const bottom = create(
    document,
    'div',
    'position:relative;flex:none;padding:4px 4px 0;'
  )
  const overview = add(
    bottom,
    'canvas',
    `display:block;height:${OVERVIEW_HEIGHT}px;margin:0 8px;pointer-events:none;`
  )
  overview.setAttribute('aria-hidden', 'true')
  const status = create(document, 'div', HIDDEN)
  status.setAttribute('role', 'status')
  root.append(bar, axis, scroller, empty, bottom, status)
  const parts = [bar, axis, scroller, empty, bottom, status]
  return {
    root,
    bar,
    range,
    sort,
    buttons,
    axis,
    scroller,
    spacer,
    stage,
    names,
    chart,
    canvas,
    options,
    tip,
    empty,
    bottom,
    overview,
    status,
    remove() {
      for (const part of parts) part.remove()
    }
  }
}

export const BUTTON_TEXTS: Readonly<Record<keyof typeof ICONS, string>> = {
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  showAll: 'Show all'
}

export const countText = (
  count: number,
  labels: GraphEventTimelineTexts | undefined
): string =>
  labels?.count?.(count) ??
  `${count.toLocaleString()} ${count === 1 ? 'event' : 'events'}`

/** Sizes a canvas for sharp lines and returns its context in CSS pixels. */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number
): CanvasRenderingContext2D | null {
  const ratio = canvas.ownerDocument.defaultView?.devicePixelRatio || 1
  const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)]
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
    canvas.style.width = `${width}px`
    // With a percentage, it claims no width, so the timeline can also shrink.
    canvas.style.maxWidth = 'calc(100% + 1px)'
    canvas.style.height = `${height}px`
  }
  const context = canvas.getContext('2d')
  context?.setTransform(ratio, 0, 0, ratio, 0, 0)
  return context
}
