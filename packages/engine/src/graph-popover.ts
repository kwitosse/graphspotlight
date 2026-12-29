import type { GraphId } from '@graphspotlight/core'

import type { GraphEngine } from './graph-engine.js'
import {
  create,
  createItemHeader,
  dataFields,
  drawFields,
  findItem,
  graphSurface,
  itemName,
  keepAttributes,
  nameCloseButton,
  paintPanel,
  PANEL_STYLE,
  recordOf,
  selectItem,
  showsSameItem,
  sizeCloseButton,
  type GraphItem,
  type GraphItemControlOptions
} from './graph-items.js'
import {
  MARGIN,
  moveInGraph,
  placeBeside,
  type GraphSide
} from './place-beside.js'

/** Where a popover sits next to its item. */
export type GraphPopoverSide = GraphSide

export interface GraphPopoverTexts {
  /** Name of the button that closes the popover. Defaults to `Close`. */
  readonly close?: string
}

export interface GraphPopoverOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends Pick<GraphItemControlOptions, 'onSelectionChange'> {
  /**
   * The node that the popover belongs to. `null` closes it. Without `nodeId` and
   * `edgeId`, it belongs to the node or edge that is selected on its own.
   */
  readonly nodeId?: GraphId | null
  /** The edge that the popover belongs to. `null` closes it. */
  readonly edgeId?: GraphId | null
  /**
   * The preferred side. Without enough room there, the popover takes another
   * one. Defaults to `top`.
   */
  readonly side?: GraphPopoverSide
  /**
   * Shows the name of the item and a button that closes the popover. Turn it off
   * when your own content has both. On by default.
   */
  readonly header?: boolean
  /**
   * Lists the texts and numbers in `data`. Turn it off when the element has its
   * own content. On by default.
   */
  readonly fields?: boolean
  /** Translate the texts. */
  readonly labels?: GraphPopoverTexts
  /**
   * Called when a person closes the popover with its button or Escape. With
   * `nodeId` or `edgeId`, set it to `null` here. Otherwise the selection ends.
   */
  readonly onClose?: () => void
  /**
   * Called with the item that the popover shows, again when its data changes,
   * and with null when it closes.
   */
  readonly onItemChange?: (item: GraphItem<NodeData, EdgeData> | null) => void
}

export interface GraphPopoverHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the popover and gives the element back as it was. */
  (): void
  update(options: GraphPopoverOptions<NodeData, EdgeData>): void
}

/**
 * Turns an element into a popover at a node or an edge. It follows the item when
 * the camera or the node moves, and stays inside the graph. The element's own
 * children sit below the name. Put the element inside the element of the graph.
 * Works with every renderer.
 */
export function attachGraphPopover<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphPopoverOptions<NodeData, EdgeData> = {}
): GraphPopoverHandle<NodeData, EdgeData> {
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
  let seen: readonly unknown[] = []
  /** The item that a person closed while the options still name it. */
  let closed: string | null = null
  const { header, heading, closeButton } = createItemHeader(document)
  const fields = create(document, 'dl')

  const followsSelection = () =>
    options.nodeId === undefined && options.edgeId === undefined

  /** The item that the options or the selection name. */
  function wanted(): { type: 'node' | 'edge'; id: GraphId } | null {
    const { nodeId, edgeId } = options
    if (!followsSelection()) {
      if (nodeId !== undefined && nodeId !== null)
        return { type: 'node', id: nodeId }
      return edgeId === undefined || edgeId === null
        ? null
        : { type: 'edge', id: edgeId }
    }
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    if (selectedNodeIds.length + selectedEdgeIds.length !== 1) return null
    return selectedNodeIds.length === 1
      ? { type: 'node', id: selectedNodeIds[0]! }
      : { type: 'edge', id: selectedEdgeIds[0]! }
  }

  function readItem(): Item | null {
    const target = wanted()
    const key = target && `${target.type}:${target.id}`
    if (key !== closed) closed = null
    const view = engine.getViewState()
    if (target === null || closed !== null || view.status !== 'current')
      return null
    return findItem(view.snapshot, target.type, target.id) ?? null
  }

  const hasFocus = () =>
    element.contains(
      (element.getRootNode() as Document | ShadowRoot).activeElement
    )

  function draw(next: Item): void {
    const name = itemName(next)
    element.setAttribute('aria-label', name)
    heading.textContent = name
    header.style.display = options.header === false ? 'none' : 'flex'
    nameCloseButton(closeButton, options.labels?.close)
    sizeCloseButton(closeButton)
    drawFields(
      fields,
      options.fields === false ? [] : dataFields(recordOf(next).data)
    )
    const { width, height } = engine.getViewport()
    // A new popover is hidden until `place` has found its position.
    const { style } = element
    const visibility =
      style.display !== 'none' && style.visibility === 'visible'
        ? 'visible'
        : 'hidden'
    element.style.cssText = `${PANEL_STYLE}position:absolute;left:0;top:0;z-index:100;visibility:${visibility};width:max-content;max-width:${Math.max(0, Math.min(320, width - 2 * MARGIN))}px;max-height:${Math.max(0, height - 2 * MARGIN)}px;padding:${options.header === false ? '12px' : '6px 12px 12px'};overflow:auto;outline-offset:-2px;pointer-events:auto;box-shadow:0 4px 16px #0000004d;transform:${element.style.transform};`
    paintPanel(element, engine.getTheme())
  }

  function place(): void {
    const surface = graphSurface(engine)
    if (item === null || surface === null) return
    const target = engine.getItemPlace({
      type: item.type,
      id: recordOf(item).id
    })
    if (target === null) {
      // It comes back with its item. What a person is typing stays in view.
      if (!hasFocus()) element.style.visibility = 'hidden'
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
      const restyles = now
        .slice(3)
        .some((value, index) => value !== seen[index + 3])
      seen = now
      const previous = item
      const next = readItem()
      const isSame = showsSameItem(previous, next)
      item = next
      if (next === null) {
        if (hasFocus()) graphSurface(engine)?.focus({ preventScroll: true })
        element.style.display = 'none'
      } else if (!isSame || restyles) {
        const top = element.scrollTop
        draw(next)
        const stays = previous && recordOf(previous).key === recordOf(next).key
        element.scrollTop = stays ? top : 0
      }
      if (!isSame) options.onItemChange?.(next)
    }
    place()
  }

  function close(): void {
    if (!active || item === null) return
    const { onClose } = options
    if (followsSelection()) selectItem(engine, null, options)
    else {
      closed = `${item.type}:${recordOf(item).id}`
      seen = []
      refresh()
    }
    onClose?.()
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
  // Own content can load later or grow.
  const Observer = document.defaultView?.ResizeObserver
  const observer = Observer && new Observer(() => active && place())
  observer?.observe(element)
  refresh()
  const stopRender = engine.onLifecycle('render:after', refresh)
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    active = false
    element.style.display = 'none'
  })

  return Object.assign(
    () => {
      active = false
      observer?.disconnect()
      stopRender()
      stopDestroy()
      element.removeEventListener('keydown', onKeyDown)
      header.remove()
      fields.remove()
      restore()
    },
    {
      update(next: GraphPopoverOptions<NodeData, EdgeData>) {
        options = next
        refresh()
      }
    }
  )
}
