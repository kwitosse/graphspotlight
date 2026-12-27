import type { GraphEngine } from './graph-engine.js'
import type { GraphMenuItem, GraphMenuTarget } from './graph-context-menu.js'
import {
  create,
  graphSurface,
  keepAttributes,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight
} from './graph-items.js'
import type { GraphHiddenItems } from './hidden-items.js'

export interface GraphHideMenuTexts {
  /** Defaults to `Hide`. */
  readonly hide?: string
  /** Defaults to `Hide 3 selected`. */
  readonly hideSelected?: (count: number) => string
  /** Defaults to `Show only this`. */
  readonly showOnly?: string
  /** Defaults to `Show only 3 selected`. */
  readonly showOnlySelected?: (count: number) => string
  /** Defaults to `Undo hiding`. */
  readonly undo?: string
  /** Defaults to `Show all`. */
  readonly showAll?: string
}

/**
 * Entries for a context menu that hide the item or show only this item. On one
 * of several selected items, they apply to the whole selection. On the
 * background, they undo the last step and show everything again.
 */
export function getHideMenuItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  target: GraphMenuTarget<NodeData, EdgeData>,
  texts: GraphHideMenuTexts = {}
): readonly GraphMenuItem[] {
  if (target.type === 'canvas') {
    const { nodeIds, edgeIds } = engine.getHiddenItems()
    const items: GraphMenuItem[] = []
    if (engine.canUndoHide())
      items.push({
        label: texts.undo ?? 'Undo hiding',
        onSelect: () => void engine.undoHide()
      })
    if (nodeIds.length + edgeIds.length > 0)
      items.push({
        label: texts.showAll ?? 'Show all',
        onSelect: () => void engine.showAllItems()
      })
    return items
  }
  const { nodes, edges } = engine.viewSnapshot()
  const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
  // A filter can hide selected items. Nobody expects a change to them.
  const visible = <Item extends { readonly key: string }>(
    items: readonly Item[],
    ids: readonly unknown[]
  ) => {
    const keys = new Set(ids.map(String))
    return items.filter(({ key }) => keys.has(key))
  }
  const selected = {
    nodeIds: visible(nodes, selectedNodeIds).map(({ id }) => id),
    edgeIds: visible(edges, selectedEdgeIds).map(({ id }) => id)
  }
  const count = selected.nodeIds.length + selected.edgeIds.length
  const id = target.type === 'node' ? target.node.id : target.edge.id
  const isSelected = (
    target.type === 'node' ? selected.nodeIds : selected.edgeIds
  ).includes(id)
  const all = isSelected && count > 1
  const items = all
    ? selected
    : target.type === 'node'
      ? { nodeIds: [id] }
      : { edgeIds: [id] }
  return [
    {
      label: all
        ? (texts.hideSelected?.(count) ?? `Hide ${count} selected`)
        : (texts.hide ?? 'Hide'),
      onSelect: () => void engine.hideItems(items)
    },
    {
      label: all
        ? (texts.showOnlySelected?.(count) ?? `Show only ${count} selected`)
        : (texts.showOnly ?? 'Show only this'),
      onSelect: () => void engine.showOnlyItems(items)
    }
  ]
}

export interface GraphHiddenNoteTexts {
  /** Defaults to `3 hidden`. */
  readonly hidden?: (count: number) => string
  /** Defaults to `40 of 900 nodes filtered out`. */
  readonly filtered?: (count: number, total: number) => string
  /** Defaults to `Undo`. */
  readonly undo?: string
  /** Defaults to `Show all`. */
  readonly showAll?: string
}

export interface GraphHiddenNoteOptions {
  /**
   * Also tells how many nodes are missing because of filters, legends, the
   * timeline, a neighborhood or closed branches. Nodes inside a closed group are
   * not missing. Off by default.
   */
  readonly filtered?: boolean
  /** Translate the texts. */
  readonly labels?: GraphHiddenNoteTexts
  /** Reports what is hidden after each change, for example to store it. */
  readonly onHiddenItemsChange?: (items: GraphHiddenItems) => void
}

export interface GraphHiddenNoteHandle {
  /** Removes the note. What is hidden stays hidden. */
  (): void
  update(options: GraphHiddenNoteOptions): void
}

/**
 * Turns an element into a note that tells how many items `hideItems` and
 * `showOnlyItems` have hidden, with buttons to undo and to show all. With
 * `filtered`, it also counts what filters take away. Without hidden items, it
 * is not visible. Works with every renderer.
 */
export function attachGraphHiddenNote<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphHiddenNoteOptions = {}
): GraphHiddenNoteHandle {
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style'])
  let options = initialOptions
  let active = true
  const text = create(document, 'span', 'padding:0 4px 0 10px;')
  // Tells people who cannot see it that something was hidden.
  text.setAttribute('role', 'status')
  const createButton = (action: () => void) => {
    const button = create(document, 'button')
    button.type = 'button'
    button.addEventListener('click', () => {
      action()
      const root = element.getRootNode() as Document | ShadowRoot
      if (element.style.display !== 'none' && !button.hidden) return
      if (root.activeElement !== button && root.activeElement !== document.body)
        return
      // The button is gone, and the keyboard goes on in the graph.
      const surface = graphSurface(engine)
      const list = surface?.querySelector<HTMLElement>(
        '[data-graphspotlight-item-list]'
      )
      ;(list ?? surface)?.focus({ preventScroll: true })
    })
    return button
  }
  const undo = createButton(() => engine.undoHide())
  const showAll = createButton(() => engine.showAllItems())
  element.append(text, undo, showAll)

  let styled: unknown
  let counted: unknown
  /** Null while the view waits for a repair. */
  const readView = () => {
    const view = engine.getViewState()
    return view.status === 'current' ? view.snapshot : null
  }
  /** The nodes that are missing although nobody hid them one by one. */
  function countFiltered(hidden: number): [count: number, total: number] {
    const view = readView()
    counted = view
    const total = engine.snapshot().nodes.length
    if (!options.filtered || !view) return [0, total]
    let shown = 0
    for (const { sourceNodeKeys } of view.provenance.nodes)
      shown += sourceNodeKeys.length
    return [total - shown - hidden, total]
  }
  function draw(): void {
    const { nodeIds, edgeIds } = engine.getHiddenItems()
    // IDs without an item can wait for data that comes back.
    const { store } = engine
    const hiddenNodes = nodeIds.filter((id) => store.getNode(id)).length
    const count = hiddenNodes + edgeIds.filter((id) => store.getEdge(id)).length
    const [filtered, total] = countFiltered(hiddenNodes)
    const { labels = {} } = options
    styled = engine.getTheme()
    element.style.cssText = `${PANEL_STYLE}display:${count + filtered > 0 ? 'flex' : 'none'};align-items:center;width:max-content;max-width:100%;`
    paintPanel(element, engine.getTheme())
    const next = [
      filtered > 0 &&
        (labels.filtered?.(filtered, total) ??
          `${filtered} of ${total} nodes filtered out`),
      count > 0 && (labels.hidden?.(count) ?? `${count} hidden`)
    ]
      .filter(Boolean)
      .join(' · ')
    if (text.textContent !== next) text.textContent = next
    undo.textContent = labels.undo ?? 'Undo'
    showAll.textContent = labels.showAll ?? 'Show all'
    text.style.paddingRight = count > 0 ? '4px' : '10px'
    undo.hidden = count === 0 || !engine.canUndoHide()
    showAll.hidden = count === 0
    for (const button of [undo, showAll])
      button.style.cssText = `${ROW_STYLE}width:auto;min-height:${rowHeight()}px;text-decoration:underline;${button.hidden ? 'display:none;' : ''}`
  }

  const stopEvents = engine.onAnyLifecycle((event) => {
    if (event.type === 'engine:destroyed') active = false
    else if (event.type === 'hidden:changed') {
      draw()
      options.onHiddenItemsChange?.(event.hiddenItems)
    } else if (
      event.type === 'render:after' &&
      (engine.getTheme() !== styled ||
        (options.filtered && readView() !== counted))
    )
      draw()
  })
  const stopGraph = engine.on('graph:changed', (event) => {
    if (event.reason !== 'position:update') draw()
  })
  draw()

  return Object.assign(
    () => {
      stopEvents()
      stopGraph()
      for (const part of [text, undo, showAll]) part.remove()
      restore()
    },
    {
      update(next: GraphHiddenNoteOptions) {
        const previous = options
        options = next
        if (
          active &&
          (previous.labels !== next.labels ||
            previous.filtered !== next.filtered)
        )
          draw()
      }
    }
  )
}
