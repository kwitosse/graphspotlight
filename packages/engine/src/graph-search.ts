import type { GraphEngine } from './graph-engine.js'
import {
  create,
  dataFields,
  edgeItem,
  graphSurface,
  itemName,
  keepAttributes,
  markRow,
  openItem,
  paintPanel,
  PANEL_STYLE,
  placeList,
  ROW_STYLE,
  rowHeight,
  selectItem,
  showItem,
  type GraphItem,
  type GraphItemControlOptions,
  UNSEEN_STYLE
} from './graph-items.js'

export interface GraphSearchTexts {
  /** Name and placeholder of the field. Defaults to `Search`. */
  readonly search?: string
  readonly noResults?: string
  /** Marks a result that a filter hides. Defaults to `hidden`. */
  readonly hidden?: string
  /** Announces how many items match. Defaults to `3 results`. */
  readonly results?: (count: number) => string
}

export interface GraphSearchControlOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphItemControlOptions {
  /**
   * More text that finds an item, besides its label and ID. Defaults to the
   * texts and numbers in `data`.
   */
  readonly searchText?: (item: GraphItem<NodeData, EdgeData>) => string
  /** Also finds edges. Off by default. */
  readonly edges?: boolean
  /** Results in the list at once. Defaults to 8. */
  readonly maxResults?: number
  /**
   * Zooms in at least this far when it moves to a result. It never zooms out.
   * Defaults to 1.
   */
  readonly zoom?: number
  /**
   * Opens the closed groups around a result, so that it leads to the node
   * itself. Off by default: the result then leads to the closed group. Needs
   * groups that a `Graph` component or `createGraphStructure` keeps.
   */
  readonly openGroups?: boolean
  /** Translate the texts. */
  readonly labels?: GraphSearchTexts
  /** Called when a person chooses a result, after it is selected. */
  readonly onResult?: (item: GraphItem<NodeData, EdgeData>) => void
}

export interface GraphSearchHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the field and gives the element back as it was. */
  (): void
  update(options: GraphSearchControlOptions<NodeData, EdgeData>): void
  /** Moves the keyboard focus into the field, for example for a shortcut. */
  focus(): void
}

interface Entry<N, E> {
  readonly item: GraphItem<N, E>
  readonly name: string
  /** The ID and the other text, with a space before every word. */
  readonly text: string
}

let nextId = 0

/** Ignores case and accents, so that `muller` finds `Müller`. */
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Lower is better. The label counts more than the other text. */
function rank(name: string, query: string): number {
  const index = name.indexOf(query)
  if (index < 0) return 4
  if (name === query) return 0
  if (index === 0) return 1
  return name.includes(` ${query}`) ? 2 : 3
}

/**
 * Turns an element into a search field for the graph. Arrow keys and Enter, or
 * a click, choose a result. The graph then selects it and moves to it. A result
 * in a closed group leads to the group, or opens it with `openGroups`. Works
 * with every renderer.
 */
export function attachGraphSearch<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphSearchControlOptions<NodeData, EdgeData> = {}
): GraphSearchHandle<NodeData, EdgeData> {
  return attachSearch(element, engine, initialOptions)
}

/** A search field that fills in a form instead of moving through the graph. */
export interface SearchForm<NodeData, EdgeData> {
  choose(item: GraphItem<NodeData, EdgeData>): void
  /** The field was left. It can hold a text that is no choice. */
  leave(input: HTMLInputElement): void
}

/** With a `form`, the search is a part of another panel. */
export function attachSearch<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphSearchControlOptions<NodeData, EdgeData>,
  form?: SearchForm<NodeData, EdgeData>
): GraphSearchHandle<NodeData, EdgeData> & {
  readonly input: HTMLInputElement
} {
  type Item = GraphItem<NodeData, EdgeData>
  const document = element.ownerDocument
  const restore = keepAttributes(element, [
    'style',
    'role',
    'data-graphspotlight-bar'
  ])
  const id = `graphspotlight-search-${++nextId}`
  let options = initialOptions
  let active = true
  let entries: readonly Entry<NodeData, EdgeData>[] | null = null
  let entriesVersion = -1
  /** What a click on each row does. Null for a hidden item. */
  let rows: { row: HTMLElement; item: Item; shown: Item | null }[] = []
  let current = -1
  let stopOpening: (() => void) | undefined

  const input = create(document, 'input')
  input.type = 'search'
  input.autocomplete = 'off'
  input.spellcheck = false
  for (const [name, value] of Object.entries({
    role: 'combobox',
    'aria-autocomplete': 'list',
    'aria-expanded': 'false',
    'aria-controls': id
  }))
    input.setAttribute(name, value)
  const list = create(document, 'div')
  list.id = id
  list.setAttribute('role', 'listbox')
  const status = create(document, 'div', UNSEEN_STYLE)
  status.setAttribute('role', 'status')

  function readEntries(): readonly Entry<NodeData, EdgeData>[] {
    const snapshot = engine.snapshot()
    if (entries !== null && entriesVersion === snapshot.version) return entries
    const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
    const items: Item[] = snapshot.nodes.map((node) => ({ type: 'node', node }))
    if (options.edges)
      for (const edge of snapshot.edges)
        items.push({
          type: 'edge',
          edge,
          source: nodes.get(edge.sourceKey),
          target: nodes.get(edge.targetKey)
        })
    entriesVersion = snapshot.version
    entries = items.map((item) => {
      const name = itemName(item)
      const record = item.type === 'node' ? item.node : item.edge
      const more =
        options.searchText?.(item) ??
        dataFields(record.data)
          .map(([, text]) => text)
          .join(' ')
      return {
        item,
        name: plain(name),
        text: ` ${plain(`${record.id} ${more}`)}`
      }
    })
    return entries
  }

  function find(query: string): { count: number; items: Item[] } {
    const words = query.split(/\s+/)
    const ranked: Item[][] = [[], [], [], [], []]
    let count = 0
    for (const { item, name, text } of readEntries()) {
      // Other text matches from the start of a word. Anything else is noise.
      if (
        !words.every((word) => name.includes(word) || text.includes(` ${word}`))
      )
        continue
      count++
      ranked[rank(name, query)].push(item)
    }
    return { count, items: ranked.flat().slice(0, options.maxResults ?? 8) }
  }

  /**
   * What the graph shows for an item: itself, its closed group, the line that
   * stands for several edges, or nothing.
   */
  function shownFor(item: Item): Item | null {
    const view = engine.getViewState()
    if (view.status !== 'current') return null
    const { nodes, edges, provenance } = view.snapshot
    if (item.type === 'edge') {
      const { key } = item.edge
      const edge =
        edges.find((shown) => shown.key === key) ??
        edges[
          provenance.edges.findIndex(
            ({ kind, sourceEdgeKeys }) =>
              kind === 'aggregate' && sourceEdgeKeys.includes(key)
          )
        ]
      return edge ? edgeItem(edge, view.snapshot) : null
    }
    const key =
      provenance.nodes.find(
        (entry) =>
          entry.kind === 'group' && entry.sourceNodeKeys.includes(item.node.key)
      )?.visibleKey ?? item.node.key
    const node = nodes.find((candidate) => candidate.key === key)
    return node ? { type: 'node', node } : null
  }

  /** The field that matches, when the name does not show why. */
  function reasonFor(item: Item, query: string): string | undefined {
    if (options.searchText || plain(itemName(item)).includes(query)) return
    const { data } = item.type === 'node' ? item.node : item.edge
    return dataFields(data).find(([, text]) =>
      ` ${plain(text)}`.includes(` ${query}`)
    )?.[1]
  }

  function search(): void {
    const query = plain(input.value.trim())
    if (!query) return close()
    const { count, items } = find(query)
    const { labels } = options
    rows = items.map((item, index) => {
      const shown = shownFor(item)
      const row = create(document, 'div', ROW_STYLE)
      row.id = `${id}-${index}`
      row.style.minHeight = `${rowHeight()}px`
      row.setAttribute('role', 'option')
      row.append(create(document, 'span', 'flex:1;', itemName(item)))
      const reason = reasonFor(item, query)
      if (reason) row.append(create(document, 'span', 'opacity:0.75;', reason))
      if (!shown) {
        row.setAttribute('aria-disabled', 'true')
        row.style.cursor = 'default'
        row.style.opacity = '0.6'
        row.append(create(document, 'span', '', labels?.hidden ?? 'hidden'))
      }
      row.addEventListener('pointermove', () => activate(index))
      row.addEventListener('click', () => choose(index))
      return { row, item, shown }
    })
    const summary =
      count === 0
        ? (labels?.noResults ?? 'No results')
        : (labels?.results?.(count) ??
          `${count} ${count === 1 ? 'result' : 'results'}`)
    status.textContent = summary
    list.replaceChildren(...rows.map(({ row }) => row))
    if (count === 0 || count > rows.length) {
      const note = create(document, 'div', 'padding:6px 10px;', summary)
      note.setAttribute('aria-hidden', 'true')
      list.append(note)
    }
    list.style.display = 'block'
    placeList(list, element, graphSurface(engine))
    input.setAttribute('aria-expanded', String(rows.length > 0))
    current = -1
    activate(rows.findIndex(({ shown }) => shown !== null))
  }

  function activate(index: number): void {
    const previous = rows[current]
    if (previous) {
      markRow(previous.row, false)
      previous.row.setAttribute('aria-selected', 'false')
    }
    current = index
    const next = rows[index]
    if (!next) {
      input.removeAttribute('aria-activedescendant')
      return
    }
    markRow(next.row, true)
    next.row.setAttribute('aria-selected', 'true')
    next.row.scrollIntoView?.({ block: 'nearest' })
    input.setAttribute('aria-activedescendant', next.row.id)
  }

  function choose(index: number): void {
    const chosen = rows[index]
    if (!active || !chosen) return
    // A filter can change while the list is open.
    const shown = shownFor(chosen.item)
    if (!shown) return
    input.value = itemName(chosen.item)
    close()
    if (form) return form.choose(chosen.item)
    // The keyboard on the screen would cover the result.
    if (rowHeight() > 40) input.blur()
    const { zoom = 1 } = options
    stopOpening?.()
    stopOpening =
      options.openGroups &&
      chosen.item.type === 'node' &&
      shown.type === 'node' &&
      shown.node.key !== chosen.item.node.key
        ? openItem(engine, chosen.item.node.key, options, zoom)
        : undefined
    if (!stopOpening) {
      selectItem(engine, shown, options)
      showItem(engine, shown, options, zoom)
    }
    options.onResult?.(chosen.item)
  }

  function close(): void {
    rows = []
    current = -1
    list.style.display = 'none'
    list.replaceChildren()
    status.textContent = ''
    input.setAttribute('aria-expanded', 'false')
    input.removeAttribute('aria-activedescendant')
  }

  input.addEventListener('input', search)
  input.addEventListener('focus', () => {
    input.select()
  })
  input.addEventListener('blur', () => {
    close()
    form?.leave(input)
  })
  // Keeps the focus in the field, so that a press on a row does not close it.
  // Preventing pointerdown as well would cancel the tap in WebKit.
  list.addEventListener('mousedown', (event) => event.preventDefault())
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return
    const isOpen = list.style.display !== 'none'
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step !== undefined) {
      if (!isOpen) search()
      else if (rows.length > 0)
        activate((current + step + rows.length) % rows.length)
    } else if (event.key === 'Enter' && isOpen) choose(current)
    else if (event.key === 'Escape' && (isOpen || input.value)) {
      input.value = ''
      close()
    } else return
    // Escape must not also close a dialog around the graph.
    event.preventDefault()
    event.stopPropagation()
  })

  let shownWith: readonly unknown[] = []
  const refresh = () => {
    const theme = engine.getTheme()
    const width = Math.min(260, engine.getViewport().width - 24)
    if (
      shownWith[0] === theme &&
      shownWith[1] === width &&
      shownWith[2] === options
    )
      return
    shownWith = [theme, width, options]
    const inside = !form && graphSurface(engine)?.contains(element)
    element.style.cssText = `position:relative;width:${inside && width > 0 ? `${width}px` : '100%'};`
    const height = rowHeight()
    // Phones zoom the page when a field has smaller text than 16 pixels.
    input.style.cssText = `${PANEL_STYLE}display:block;width:100%;height:${height + 2}px;margin:0;padding:0 10px;font-size:${height > 40 ? 16 : 13}px;`
    paintPanel(input, theme)
    const isOpen = list.style.display === 'block'
    list.style.cssText = `${PANEL_STYLE}display:${isOpen ? 'block' : 'none'};position:absolute;z-index:1;width:100%;padding:4px;overflow:auto;`
    paintPanel(list, theme)
    if (isOpen) placeList(list, element, graphSurface(engine))
    const label = options.labels?.search ?? 'Search'
    input.placeholder = label
    input.setAttribute('aria-label', label)
    list.setAttribute('aria-label', label)
  }
  if (!form) {
    element.setAttribute('role', 'search')
    element.setAttribute('data-graphspotlight-bar', '')
  }
  element.append(input, list, status)
  refresh()
  close()
  const stopRender = engine.onLifecycle('render:after', refresh)
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    active = false
    close()
  })

  return Object.assign(
    () => {
      active = false
      stopOpening?.()
      stopRender()
      stopDestroy()
      for (const part of [input, list, status]) part.remove()
      restore()
    },
    {
      update(next: GraphSearchControlOptions<NodeData, EdgeData>) {
        if (
          next.searchText !== options.searchText ||
          next.edges !== options.edges
        )
          entries = null
        options = next
        if (active) refresh()
      },
      focus: () => input.focus(),
      input
    }
  )
}
