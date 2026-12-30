import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import { getViewParts } from './view-parts.js'
import { isGroupViewNode } from './grouped-view.js'
import {
  create,
  createItemHeader,
  dataFields,
  drawFields,
  edgeItem,
  findItem,
  graphSurface,
  itemName,
  keepAttributes,
  nameCloseButton,
  nodeName,
  openItem,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight,
  recordOf,
  selectItem,
  showsSameItem,
  showItem,
  sizeCloseButton,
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
  /**
   * Heading above the edges of a line that `GraphMergedEdges` draws. Defaults to
   * `Edges`.
   */
  readonly edges?: string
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
  /**
   * Names the neighbors inside closed groups, each with its group, instead of
   * the group alone. Pressing one opens the groups around it. Off by default.
   * Needs groups that a `Graph` component or `createGraphStructure` keeps.
   */
  readonly openGroups?: boolean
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

interface Connection<NodeData> {
  readonly node: GraphNode<NodeData>
  readonly arrow: string
  readonly label: string
  /** Name of the closed group that hides the node. */
  readonly group?: string
}

const MAX_CONNECTIONS = 50
/** Below this width the panel sits along the bottom, for phones. */
const NARROW = 480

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
  let stopOpening: (() => void) | undefined

  const { header, heading, closeButton } = createItemHeader(document)
  const fields = create(document, 'dl')
  const connections = create(document, 'div')
  const merged = create(document, 'div')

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
  function readConnections(from: Item): Connection<NodeData>[] {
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
    const { nodes, edges, provenance } = engine.viewSnapshot()
    const { key } = from.node
    const byKey = new Map(nodes.map((node) => [node.key, node]))
    /** The node at the other end of an edge. */
    const across = (
      edge: GraphEdge<EdgeData>,
      find: (key: string) => GraphNode<NodeData> | undefined,
      group?: string
    ): Connection<NodeData>[] => {
      if (edge.sourceKey !== key && edge.targetKey !== key) return []
      const isOut = edge.sourceKey === key
      const node = find(isOut ? edge.targetKey : edge.sourceKey)
      const arrow = edge.directed ? (isOut ? '→' : '←') : ''
      return node ? [{ node, arrow, label: edge.label ?? '', group }] : []
    }
    const inView = (key: string) => byKey.get(key)
    if (!options.openGroups || isGroupViewNode(key))
      return edges.flatMap((edge) => across(edge, inView))
    /** The group in which each merged edge ends, by its original edges. */
    const groups = new Map<string, string>()
    provenance.edges.forEach(({ sourceEdgeKeys }, index) => {
      const { sourceKey, targetKey } = edges[index]
      if (sourceKey !== key && targetKey !== key) return
      const end = sourceKey === key ? targetKey : sourceKey
      if (!isGroupViewNode(end)) return
      const name = nodeName(byKey.get(end)!)
      for (const edgeKey of sourceEdgeKeys) groups.set(edgeKey, name)
    })
    const near = edges.flatMap((edge) =>
      isGroupViewNode(edge.sourceKey) || isGroupViewNode(edge.targetKey)
        ? []
        : across(edge, inView)
    )
    if (groups.size === 0) return near
    const { store } = engine
    for (const edge of store.snapshot().edges) {
      const group = groups.get(edge.key)
      if (group !== undefined)
        near.push(...across(edge, (key) => store.getNode(key), group))
    }
    return near
  }

  /** The edges behind a line that stands for several, each with a text. */
  function readMerged(
    of: Item
  ): readonly (readonly [edge: GraphEdge<EdgeData>, text: string])[] {
    if (of.type === 'node') return []
    const line = engine.viewSnapshot().mergedEdges?.get(of.edge.key)
    if (!line) return []
    const { label, directed, sourceKey } = line.edges[0]
    // Edges in both directions say where each of them leads.
    const isMixed = line.edges.some(
      (edge) => edge.directed !== directed || edge.sourceKey !== sourceKey
    )
    const endsOf = (edge: GraphEdge<EdgeData>) => {
      const nodes = [of.source, of.target]
      const [source, target] = [edge.sourceKey, edge.targetKey].map((key) =>
        nodes.find((node) => node?.key === key)
      )
      return itemName({
        type: 'edge',
        edge: { ...edge, label: undefined },
        source,
        target
      })
    }
    const isShared = line.edges.every((edge) => edge.label === label)
    return line.edges.map((edge) => {
      const own =
        options.fields === false
          ? []
          : dataFields(edge.data).map(([, value]) => value)
      const texts = [
        isMixed ? endsOf(edge) : '',
        ...(isShared && own.length > 0 ? own : [edge.label ?? '', ...own])
      ]
      return [edge, texts.filter(Boolean).join(' · ') || String(edge.id)]
    })
  }

  /** Draws one edge of the line on its own, together with the others in it. */
  function openMerged(line: string, edge: GraphEdge<EdgeData>): void {
    const part = getViewParts(engine).get('merged')
    part?.write([...(part.read() as readonly string[]), line])
    const { nodes } = engine.viewSnapshot()
    selectItem(engine, edgeItem(edge, { nodes }), options)
  }

  /** Buttons under a heading. The rest is only counted. */
  function fillList(
    section: HTMLElement,
    title: string,
    rows: readonly HTMLElement[],
    count: number
  ): void {
    section.replaceChildren()
    section.style.display = count > 0 ? 'block' : 'none'
    if (count === 0) return
    const list = create(
      document,
      'ul',
      'list-style:none;margin:4px -8px 0;padding:0;'
    )
    list.append(
      ...rows.map((row) => {
        const entry = create(document, 'li')
        entry.append(row)
        return entry
      })
    )
    if (count > rows.length)
      list.append(
        create(document, 'li', 'padding:4px 8px;', `+ ${count - rows.length}`)
      )
    section.append(
      create(
        document,
        'div',
        'margin-top:8px;opacity:0.75;',
        `${title} (${count})`
      ),
      list
    )
  }
  function createRow(...content: readonly HTMLElement[]): HTMLButtonElement {
    const row = create(document, 'button', ROW_STYLE)
    row.type = 'button'
    row.style.minHeight = `${rowHeight()}px`
    row.style.padding = '4px 8px'
    row.append(...content)
    return row
  }

  function draw(next: Item): void {
    const own = options.fields === false ? [] : dataFields(recordOf(next).data)
    const near = readConnections(next)
    const edges = readMerged(next)
    const { labels } = options
    const signature = JSON.stringify([
      next.type,
      recordOf(next).key,
      itemName(next),
      own,
      near.map(({ node, arrow, label, group }) => [
        node.key,
        nodeName(node),
        arrow,
        label,
        group
      ]),
      edges.map(([{ key }, text]) => [key, text]),
      labels
    ])
    if (signature === drawn) return
    drawn = signature
    const name = itemName(next)
    element.setAttribute('aria-label', name)
    heading.textContent = name
    nameCloseButton(closeButton, labels?.close)
    drawFields(fields, own)

    const hadFocus = element.contains(
      (element.getRootNode() as Document | ShadowRoot).activeElement
    )
    fillList(
      connections,
      labels?.connections ?? 'Connected to',
      near.slice(0, MAX_CONNECTIONS).map(({ node, arrow, label, group }) => {
        const row = createRow(
          ...(arrow ? [create(document, 'span', 'opacity:0.75;', arrow)] : []),
          create(document, 'span', 'flex:1;', nodeName(node)),
          ...[label, group].flatMap((more) =>
            more ? [create(document, 'span', 'opacity:0.75;', more)] : []
          )
        )
        row.addEventListener('click', () => {
          if (!active) return
          stopOpening?.()
          stopOpening =
            group === undefined
              ? undefined
              : openItem(engine, node.key, options)
          if (stopOpening) return
          const target: Item = { type: 'node', node }
          selectItem(engine, target, options)
          showItem(engine, target, options)
        })
        return row
      }),
      near.length
    )
    const line = recordOf(next).key
    fillList(
      merged,
      labels?.edges ?? 'Edges',
      edges.slice(0, MAX_CONNECTIONS).map(([edge, text]) => {
        const row = createRow(create(document, 'span', 'flex:1;', text))
        row.addEventListener('click', () => {
          if (active) openMerged(line, edge)
        })
        return row
      }),
      edges.length
    )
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
    sizeCloseButton(closeButton)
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
    if (!showsSameItem(previous, next)) options.onItemChange?.(next)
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
  element.append(connections, merged)
  refresh()
  const stopRender = engine.onLifecycle('render:after', refresh)
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    active = false
  })

  return Object.assign(
    () => {
      active = false
      stopOpening?.()
      stopRender()
      stopDestroy()
      element.removeEventListener('keydown', onKeyDown)
      for (const part of [header, fields, connections, merged]) part.remove()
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
