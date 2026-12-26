import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import {
  create,
  dataFields,
  findItem,
  graphSurface,
  itemName,
  keepAttributes,
  nodeName,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight,
  selectItem,
  showItem,
  type GraphItem,
  type GraphItemControlOptions
} from './graph-items.js'

export type GraphDetailsPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface GraphDetailsTexts {
  /** Name of the button that closes the panel. Defaults to `Close`. */
  readonly close?: string
  /** Heading above the neighbors. Defaults to `Connected to`. */
  readonly connections?: string
}

export interface GraphDetailsOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphItemControlOptions {
  /** Corner of the graph. Defaults to `top-right`. */
  readonly position?: GraphDetailsPosition
  /**
   * Lists the texts and numbers in `data`. Turn it off when the element has its
   * own content. On by default.
   */
  readonly fields?: boolean
  /** Lists the neighbors as buttons that lead to them. On by default. */
  readonly connections?: boolean
  /** Translate the texts. */
  readonly labels?: GraphDetailsTexts
  /**
   * Called with the item that the panel shows, again when its data changes, and
   * with null when it closes.
   */
  readonly onItemChange?: (item: GraphItem<NodeData, EdgeData> | null) => void
}

export interface GraphDetailsHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the panel and gives the element back as it was. */
  (): void
  update(options: GraphDetailsOptions<NodeData, EdgeData>): void
}

const MAX_CONNECTIONS = 50
/** Below this width the panel sits along the bottom, for phones. */
const NARROW = 480

/** `createdAt` and `created_at` become `Created at`. */
function fieldName(name: string): string {
  const words = name
    .replace(/([a-z\d])([A-Z][a-z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
  const text = words.replace(/ [A-Z][a-z]/g, (part) => part.toLowerCase())
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * Turns an element into a panel for the selected node or edge. It opens when
 * one item is selected and closes with the selection. The element's own
 * children sit between the heading and the neighbors. Works with every renderer.
 */
export function attachGraphDetails<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphDetailsOptions<NodeData, EdgeData> = {}
): GraphDetailsHandle<NodeData, EdgeData> {
  type Item = GraphItem<NodeData, EdgeData>
  const document = element.ownerDocument
  const restore = keepAttributes(element, [
    'style',
    'role',
    'aria-label',
    'tabindex'
  ])
  let options = initialOptions
  let active = true
  let item: Item | null = null
  let drawn = ''
  let seen: readonly unknown[] = []

  const header = create(
    document,
    'div',
    'display:flex;align-items:flex-start;gap:8px;'
  )
  const heading = create(
    document,
    'div',
    'flex:1;padding:6px 0;font-size:15px;font-weight:600;overflow-wrap:anywhere;'
  )
  heading.setAttribute('role', 'heading')
  heading.setAttribute('aria-level', '2')
  const closeButton = create(document, 'button')
  closeButton.type = 'button'
  closeButton.textContent = '×'
  header.append(heading, closeButton)
  const fields = create(document, 'dl')
  const connections = create(document, 'div')

  function readItem(): Item | null {
    const view = engine.getViewState()
    if (view.status !== 'current') return null
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    if (selectedNodeIds.length + selectedEdgeIds.length !== 1) return null
    return (
      (selectedNodeIds.length === 1
        ? findItem(view.snapshot, 'node', selectedNodeIds[0])
        : findItem(view.snapshot, 'edge', selectedEdgeIds[0])) ?? null
    )
  }

  /** The nodes next to an item, each once per edge. */
  function readConnections(from: Item) {
    if (options.connections === false) return []
    if (from.type === 'edge')
      return [from.source, from.target].flatMap((node, index) =>
        node
          ? [
              {
                node,
                arrow: from.edge.directed && index === 1 ? '→' : '',
                label: ''
              }
            ]
          : []
      )
    const { nodes, edges } = engine.viewSnapshot()
    const { key } = from.node
    const byKey = new Map(nodes.map((node) => [node.key, node]))
    return edges.flatMap((edge) => {
      if (edge.sourceKey !== key && edge.targetKey !== key) return []
      const isOut = edge.sourceKey === key
      const node = byKey.get(isOut ? edge.targetKey : edge.sourceKey)
      const arrow = edge.directed ? (isOut ? '→' : '←') : ''
      return node ? [{ node, arrow, label: edge.label ?? '' }] : []
    })
  }

  const recordOf = (value: Item) =>
    value.type === 'node' ? value.node : value.edge
  /** Moving a node makes a new record, but shows nothing new. */
  const showsSame = (a: Item | null, b: Item | null) =>
    a === b ||
    (a !== null &&
      b !== null &&
      a.type === b.type &&
      recordOf(a).key === recordOf(b).key &&
      recordOf(a).data === recordOf(b).data &&
      itemName(a) === itemName(b))

  function draw(next: Item): void {
    const own = options.fields === false ? [] : dataFields(recordOf(next).data)
    const near = readConnections(next)
    const { labels } = options
    const signature = JSON.stringify([
      next.type,
      recordOf(next).key,
      itemName(next),
      own,
      near.map(({ node, arrow, label }) => [
        node.key,
        nodeName(node),
        arrow,
        label
      ]),
      labels
    ])
    if (signature === drawn) return
    drawn = signature
    const name = itemName(next)
    element.setAttribute('aria-label', name)
    heading.textContent = name
    const closeText = labels?.close ?? 'Close'
    closeButton.title = closeText
    closeButton.setAttribute('aria-label', closeText)

    fields.style.cssText =
      own.length > 0
        ? 'display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:4px 0;'
        : 'display:none'
    fields.replaceChildren(
      ...own.flatMap(([field, value]) => [
        create(document, 'dt', 'opacity:0.75;', fieldName(field)),
        create(document, 'dd', 'margin:0;overflow-wrap:anywhere;', value)
      ])
    )

    const hadFocus = element.contains(
      (element.getRootNode() as Document | ShadowRoot).activeElement
    )
    connections.replaceChildren()
    connections.style.display = near.length > 0 ? 'block' : 'none'
    const title = create(
      document,
      'div',
      'margin-top:8px;opacity:0.75;',
      `${labels?.connections ?? 'Connected to'} (${near.length})`
    )
    const list = create(
      document,
      'ul',
      'list-style:none;margin:4px -8px 0;padding:0;'
    )
    list.append(
      ...near.slice(0, MAX_CONNECTIONS).map(({ node, arrow, label }) => {
        const row = create(document, 'button', ROW_STYLE)
        row.type = 'button'
        row.style.minHeight = `${rowHeight()}px`
        row.style.padding = '4px 8px'
        if (arrow) row.append(create(document, 'span', 'opacity:0.75;', arrow))
        row.append(create(document, 'span', 'flex:1;', nodeName(node)))
        if (label) row.append(create(document, 'span', 'opacity:0.75;', label))
        row.addEventListener('click', () => {
          if (!active) return
          const target: Item = { type: 'node', node }
          selectItem(engine, target, options)
          showItem(engine, target, options)
        })
        const entry = create(document, 'li')
        entry.append(row)
        return entry
      })
    )
    if (near.length > MAX_CONNECTIONS)
      list.append(
        create(
          document,
          'li',
          'padding:4px 8px;',
          `+ ${near.length - MAX_CONNECTIONS}`
        )
      )
    connections.append(title, list)
    // The pressed button is gone. The panel itself announces the new name.
    if (
      hadFocus &&
      !element.contains(
        (element.getRootNode() as Document | ShadowRoot).activeElement
      )
    )
      element.focus({ preventScroll: true })
  }

  function arrange(viewport: ViewportState): void {
    const theme = engine.getTheme()
    const surface = graphSurface(engine)
    const frame = element.parentElement
    const base = `${PANEL_STYLE}flex:none;padding:6px 12px 12px;overflow:auto;outline-offset:-2px;pointer-events:auto;`
    if (!surface || !frame || !surface.contains(element))
      element.style.cssText = `${base}width:100%;`
    else if (viewport.width < NARROW)
      element.style.cssText = `${base}width:100%;max-height:40%;margin-top:auto;`
    else {
      const [vertical, horizontal] = (options.position ?? 'top-right').split(
        '-'
      )
      const atTop = vertical === 'top'
      element.style.cssText = `${base}width:280px;max-height:100%;margin-${atTop ? 'bottom' : 'top'}:auto;margin-${horizontal === 'left' ? 'right' : 'left'}:auto;`
      const gap = coveredHeight(surface, frame, atTop, horizontal === 'left')
      if (gap > 0) {
        element.style[atTop ? 'marginTop' : 'marginBottom'] = `${gap}px`
        element.style.maxHeight = `calc(100% - ${gap}px)`
      }
    }
    paintPanel(element, theme)
    const size = rowHeight()
    closeButton.style.cssText = `${ROW_STYLE}flex:none;justify-content:center;width:${size}px;height:${size}px;margin-right:-6px;padding:0;font-size:20px;`
  }

  function refresh(): void {
    const view = engine.getViewState()
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    const viewport = engine.getViewport()
    // This runs after every frame, so an unchanged state must cost nothing.
    const now = [
      view.status === 'current' && view.snapshot,
      selectedNodeIds,
      selectedEdgeIds,
      engine.getTheme(),
      viewport.width,
      viewport.height,
      options
    ]
    if (now.every((value, index) => value === seen[index])) return
    const opens = item === null
    const rearranges = now
      .slice(3)
      .some((value, index) => value !== seen[index + 3])
    seen = now
    const previous = item
    const next = readItem()
    item = next
    if (next === null) {
      const surface = graphSurface(engine)
      if (
        element.contains(
          (element.getRootNode() as Document | ShadowRoot).activeElement
        )
      )
        surface?.focus({ preventScroll: true })
      element.style.display = 'none'
      drawn = ''
    } else {
      if (opens || rearranges) arrange(viewport)
      draw(next)
      if (!previous || recordOf(previous).key !== recordOf(next).key)
        element.scrollTop = 0
    }
    if (!showsSame(previous, next)) options.onItemChange?.(next)
  }

  const close = () => {
    if (active) selectItem(engine, null, options)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    // Escape must not also close a dialog around the graph.
    event.preventDefault()
    event.stopPropagation()
    close()
  }
  closeButton.addEventListener('click', close)
  element.addEventListener('keydown', onKeyDown)
  element.setAttribute('role', 'region')
  element.tabIndex = -1
  element.style.display = 'none'
  element.prepend(header, fields)
  element.append(connections)
  refresh()
  const stopRender = engine.onLifecycle('render:after', refresh)
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    active = false
  })

  return Object.assign(
    () => {
      active = false
      stopRender()
      stopDestroy()
      element.removeEventListener('keydown', onKeyDown)
      for (const part of [header, fields, connections]) part.remove()
      restore()
    },
    {
      update(next: GraphDetailsOptions<NodeData, EdgeData>) {
        options = next
        if (active) refresh()
      }
    }
  )
}

/** Height that the search and filter controls cover in the same corner. */
function coveredHeight(
  surface: HTMLElement,
  frame: HTMLElement,
  atTop: boolean,
  atLeft: boolean
): number {
  const area = frame.getBoundingClientRect()
  let covered = 0
  for (const control of Array.from(
    surface.querySelectorAll('[data-graphspotlight-bar]')
  )) {
    const box = control.getBoundingClientRect()
    if (box.width === 0) continue
    const isLeft = box.left - area.left < area.right - box.right
    const isTop = box.top - area.top < area.bottom - box.bottom
    if (isLeft !== atLeft || isTop !== atTop) continue
    covered = Math.max(
      covered,
      atTop ? box.bottom - area.top : area.bottom - box.top
    )
  }
  return covered > 0 ? covered + 8 : 0
}
