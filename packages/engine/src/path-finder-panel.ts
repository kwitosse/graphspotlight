import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'

import type { GraphEngine } from './graph-engine.js'
import type { GraphItem } from './graph-items.js'
import type {
  GraphConnection,
  GraphNoPathReason,
  GraphPath,
  GraphPathFinderTexts,
  PathFinderHost
} from './graph-path-finder.js'
import { searchPaths, type FoundPath } from './path-search.js'

/** Moving a node changes the view with every frame. */
const REFRESH_MS = 120
/** Below this width, a path and its list go below each other. */
const NARROW = 480
/** Work for the best connection of several nodes, about 0.1 seconds. */
const MAX_WORK = 10_000_000

/** What the search has found. */
type Outcome =
  | { readonly type: 'choose' | 'same' }
  | {
      readonly type: 'none'
      readonly reason: GraphNoPathReason
      readonly fewest: number
    }
  | { readonly type: 'paths'; readonly paths: readonly FoundPath[] }
  | { readonly type: 'connection'; readonly connection: GraphConnection }

/** The part of the path finder that loads when it first opens. */
export function createPathPanel<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  host: PathFinderHost<EdgeData>
) {
  const {
    attachSearch,
    awaitsHostSize,
    create,
    createClearItems,
    graphSurface,
    groupMembers,
    moveCamera,
    nameCloseButton,
    nodeName,
    openItem,
    paintPanel,
    PANEL_STYLE,
    placeList,
    ROW_STYLE,
    rowHeight,
    selectItem,
    setClearItems,
    showItem,
    sizeCloseButton,
    visibleSource
  } = host.tools
  const state = engine['state']
  const document = element.ownerDocument
  const panel = create(document, 'div')
  panel.setAttribute('role', 'group')
  const header = create(document, 'div', 'display:flex;align-items:center;')
  const heading = create(document, 'div', 'flex:1;font-weight:600;')
  const closeButton = create(document, 'button')
  closeButton.type = 'button'
  header.append(heading, closeButton)

  let options = host.options
  let part = host.part
  /** The end that the next click in the graph sets. */
  let picking: number | null = null
  let outcome: Outcome = { type: 'choose' }
  let path: FoundPath | null = null
  let connection: GraphConnection | null = null
  let reported = ''
  let framed = ''
  let drawn = ''
  let drawnFor: readonly unknown[] = []
  let searchedView: unknown
  let searchedWith: readonly unknown[] = []
  let selected = engine.getInteractionState().selectedNodeIds
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopOpening: (() => void) | undefined

  const form = create(document, 'div', 'display:flex;gap:4px;')
  const fieldList = create(document, 'div', 'flex:1;min-width:0;')
  const swap = create(document, 'button', '', '⇅')
  swap.type = 'button'
  swap.addEventListener('click', () => {
    picking = null
    host.change({ ends: [...part.ends].reverse(), index: 0 })
  })
  form.append(fieldList, swap)
  const addButton = create(document, 'button')
  addButton.type = 'button'
  addButton.addEventListener('click', () => {
    picking = part.ends.length
    host.change({ ends: [...part.ends, null], index: 0 })
    fields.at(-1)!.input.focus()
  })
  const status = create(document, 'div', 'padding:4px 0;')
  status.setAttribute('role', 'status')
  const steps = create(document, 'div', 'display:flex;align-items:center;')
  const place = create(document, 'span', 'flex:1;text-align:center;')
  place.setAttribute('role', 'status')
  const turn = (by: number, sign: string) => {
    const button = create(document, 'button', '', sign)
    button.type = 'button'
    button.addEventListener('click', () => {
      if (outcome.type !== 'paths') return
      const { length } = outcome.paths
      host.change({ index: (part.index + by + length) % length })
    })
    return button
  }
  const previous = turn(-1, '‹')
  const next = turn(1, '›')
  steps.append(previous, place, next)
  const list = create(document, 'ol')

  function addField(end: number) {
    const row = create(document, 'div', 'display:flex;align-items:end;')
    const label = create(document, 'label', 'flex:1;min-width:0;')
    label.style.marginTop = '4px'
    const caption = create(document, 'span', 'display:block;opacity:0.75;')
    const box = create(document, 'div')
    const handle = attachSearch<NodeData, EdgeData>(
      box,
      engine,
      {},
      {
        choose: (item) => {
          if (item.type === 'node') take(end, item.node.id)
        },
        leave(input) {
          // A field also loses the focus when an app removes the closed graph.
          if (state.destroyed) return
          if (input.value === '' && part.ends[end] != null) take(end, null)
          else input.value = nameOf(part.ends[end])
          paintFields()
        }
      }
    )
    handle.input.addEventListener('focus', () => {
      picking = end
      paintFields()
    })
    label.append(caption, box)
    row.append(label)
    let removeButton: HTMLButtonElement | undefined
    if (end > 1) {
      removeButton = create(document, 'button', '', '×')
      removeButton.type = 'button'
      removeButton.addEventListener('click', () => {
        picking = null
        host.change({ ends: part.ends.filter((_, at) => at !== end), index: 0 })
        addButton.focus()
      })
      row.append(removeButton)
    }
    fieldList.append(row)
    return { ...handle, row, caption, handle, removeButton }
  }
  const fields = [addField(0), addField(1)]
  panel.append(header, form, addButton, status, steps, list)
  element.append(panel)

  const texts = (): GraphPathFinderTexts => options.labels ?? {}

  /** A node of the data, or the closed group with this ID. */
  function findNode(id: GraphId): GraphNode<NodeData> | undefined {
    const key = String(id)
    return (
      engine.store.getNode(id) ??
      engine.viewSnapshot().nodes.find((node) => node.key === key)
    )
  }
  const nameOf = (id: GraphId | null | undefined) => {
    if (id == null) return ''
    const node = findNode(id)
    return node ? nodeName(node) : String(id)
  }

  /** Sets one end, and asks for the next one that is missing. */
  function take(end: number, id: GraphId | null): void {
    const ends = [...part.ends]
    ends[end] = id
    picking = findMissing(ends)
    host.change({ ends, index: 0 })
  }

  const findMissing = (ends: readonly (GraphId | null)[]) => {
    const missing = ends.indexOf(null)
    return missing < 0 ? null : missing
  }

  function search(): Outcome {
    const [source = null, target = null, ...others] = part.ends
    if (source === null || target === null) return { type: 'choose' }
    const more = others.filter((id) => id !== null)
    const { grouping } = state.viewRuntime.getConfiguration()
    const keysOf = (id: GraphId) =>
      engine.store.getNode(id)
        ? [String(id)]
        : (groupMembers(grouping, String(id)) ?? [])
    if (more.length > 0 && options.connect)
      return connect([source, target, ...more], keysOf)
    const starts = keysOf(source)
    const ends = keysOf(target)
    if (
      String(source) === String(target) ||
      starts.some((key) => ends.includes(key))
    )
      return { type: 'same' }
    const {
      direction = 'both',
      weight,
      maxSteps = Infinity,
      maxPaths = 10
    } = options
    const visible = visibleSource(engine, engine.viewSnapshot())
    const query = {
      ...visible,
      starts,
      ends,
      direction,
      weight,
      maxSteps,
      maxPaths
    }
    const { paths, fewestSteps } = searchPaths(query)
    if (paths.length > 0) return { type: 'paths', paths }
    const none = (reason: GraphNoPathReason): Outcome => ({
      type: 'none',
      reason,
      fewest: fewestSteps ?? 0
    })
    if (fewestSteps !== null) return none('too-long')
    const isPossible = (other: Partial<typeof query>) =>
      searchPaths({ ...query, ...other, maxPaths: 0 }).fewestSteps !== null
    if (isPossible(engine.snapshot())) return none('hidden')
    if (direction !== 'both' && isPossible({ direction: 'both' }))
      return none('direction')
    return none('none')
  }

  /** A small part of the visible graph that connects all chosen nodes. */
  function connect(
    chosen: readonly GraphId[],
    keysOf: (id: GraphId) => readonly string[]
  ): Outcome {
    const { direction = 'both', weight } = options
    const visible = visibleSource(engine, engine.viewSnapshot())
    const nodes: GraphNode<NodeData>[] = [...visible.nodes]
    const edges: GraphEdge<EdgeData>[] = [...visible.edges]
    const known = new Set(nodes.map(({ key }) => key))
    const own = new Set<GraphEdge<EdgeData>>()
    // A closed group stands for its members, and a hidden node is alone.
    for (const id of chosen) {
      const key = String(id)
      if (known.has(key)) continue
      known.add(key)
      nodes.push({ ...findNode(id), id, key } as GraphNode<NodeData>)
      if (engine.store.getNode(id)) continue
      for (const member of keysOf(id)) {
        const edge = {
          id: `${key}\0${member}`,
          key: `${key}\0${member}`,
          source: id,
          target: member,
          sourceKey: key,
          targetKey: member,
          directed: false
        } as GraphEdge<EdgeData>
        own.add(edge)
        edges.push(edge)
      }
    }
    const result = options.connect!(
      { ...engine.snapshot(), nodes, edges },
      chosen,
      {
        direction,
        weight: (edge) => (own.has(edge) ? 0 : weight ? weight(edge) : 1),
        maxSteps: MAX_WORK
      }
    )
    if (!result) return { type: 'none', reason: 'none', fewest: 0 }
    const { store } = engine
    return {
      type: 'connection',
      connection: {
        nodeIds: result.nodeIds.filter((id) => store.getNode(id)),
        edgeIds: result.edgeIds.filter((id) => store.getEdge(id)),
        weight: result.totalWeight,
        parts: result.parts
      }
    }
  }

  const toPath = ({ nodeKeys, steps, weight }: FoundPath): GraphPath => {
    const { store } = engine
    return {
      nodeIds: nodeKeys.flatMap((key) => store.getNode(key)?.id ?? []),
      edgeIds: steps.flat().flatMap((key) => store.getEdge(key)?.id ?? []),
      weight
    }
  }

  /** Runs after every change. Only what is different costs something. */
  function refresh(): void {
    options = host.options
    part = host.part
    clearTimeout(timer)
    timer = undefined
    const wasOpen = panel.style.display === 'block'
    if (!part.isOpen) {
      if (wasOpen) hide()
      report(null)
      return
    }
    if (!wasOpen) show()
    const view = engine.getViewState()
    // While a filter has an error, the last answer stays.
    if (view.status === 'current') {
      const now = [
        view.snapshot,
        options.connect,
        options.direction,
        options.weight,
        options.maxSteps,
        options.maxPaths,
        ...part.ends
      ]
      if (
        now.length !== searchedWith.length ||
        now.some((value, index) => value !== searchedWith[index])
      ) {
        searchedWith = now
        searchedView = view.snapshot
        try {
          outcome = search()
        } catch (error) {
          outcome = { type: 'choose' }
          host.report(error)
        }
      }
    }
    // Fewer paths can be left after a change of the data.
    if (outcome.type === 'paths' && part.index >= outcome.paths.length)
      host.part = part = { ...part, index: 0 }
    path = outcome.type === 'paths' ? outcome.paths[part.index]! : null
    connection = outcome.type === 'connection' ? outcome.connection : null
    draw()
    markPath()
    report(path)
    showPath()
  }

  function show(): void {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    selected = selectedNodeIds
    const [source = null, target = null] = part.ends
    // Most people have already clicked the node that they ask about.
    if (
      source === null &&
      target === null &&
      selectedNodeIds.length === 1 &&
      selectedEdgeIds.length === 0
    )
      host.part = part = { ...part, ends: [selectedNodeIds[0]!, null] }
    picking = findMissing(part.ends)
    drawn = ''
    panel.style.display = 'block'
    // Fits leave room for the panel.
    state.covers.add(getPanel)
  }
  const getPanel = () => panel

  function hide(): void {
    const { activeElement } = panel.getRootNode() as Document | ShadowRoot
    if (panel.contains(activeElement)) host.button.focus()
    panel.style.display = 'none'
    state.covers.delete(getPanel)
    stopOpening?.()
    path = connection = null
    framed = ''
    searchedWith = []
    outcome = { type: 'choose' }
    markPath()
  }

  function markPath(): void {
    if (!path && !connection) {
      // React removes the engine of a graph before the controls inside it.
      if (!state.destroyed) setClearItems(state, 'path', null)
      return
    }
    const nodes = new Set(path?.nodeKeys ?? connection!.nodeIds.map(String))
    const edges = new Set(path?.steps.flat() ?? connection!.edgeIds.map(String))
    setClearItems(
      state,
      'path',
      createClearItems(engine, () => ({ nodes, edges }))
    )
  }

  function report(found: FoundPath | null): void {
    const [sourceId = null, targetId = null, ...others] = part.isOpen
      ? part.ends
      : []
    const moreIds = others.filter((id) => id !== null)
    const now = JSON.stringify([sourceId, targetId, found, moreIds, connection])
    if (now === reported) return
    const isFirst = reported === '' && sourceId === null && targetId === null
    reported = now
    if (isFirst) return
    options.onPathChange?.({
      sourceId,
      targetId,
      path: found && toPath(found),
      ...(moreIds.length > 0 && { moreIds, connection })
    })
  }

  function showPath(): void {
    const now = JSON.stringify(path?.nodeKeys ?? connection?.nodeIds ?? '')
    if (now === framed) return
    framed = now
    const nodeIds = path ? toPath(path).nodeIds : connection?.nodeIds
    if (!nodeIds || options.fitToView === false || awaitsHostSize(state)) return
    void moveCamera(
      engine,
      engine.getFitViewport({ nodeIds, padding: 32 }),
      options
    )
  }

  function noPathText(reason: GraphNoPathReason, fewest: number): string {
    const [from, to] = part.ends.map(nameOf) as [string, string]
    const own = texts().noPath?.(reason, from, to)
    if (own !== undefined) return own
    const between = `between ${from} and ${to}`
    if (reason === 'too-long')
      return `No path ${between} with at most ${stepsText(options.maxSteps!)}. The shortest has ${fewest}.`
    if (reason === 'hidden')
      return `No path ${between} in view. One leads through hidden items.`
    if (reason === 'direction')
      return options.direction === 'in'
        ? `Nothing leads from ${to} to ${from}, but they are connected.`
        : `Nothing leads from ${from} to ${to}, but they are connected.`
    return `No path ${between}.`
  }
  const stepsText = (count: number) =>
    texts().steps?.(count) ?? `${count} ${count === 1 ? 'step' : 'steps'}`

  function statusText(): string {
    if (outcome.type === 'choose')
      return texts().choose ?? 'Click a node or type its name.'
    if (outcome.type === 'same')
      return texts().same ?? 'Choose two different nodes.'
    if (outcome.type === 'none')
      return noPathText(outcome.reason, outcome.fewest)
    const weight = (path ?? connection)!.weight
    const count = path?.steps.length ?? connection!.edgeIds.length
    const amount =
      options.weight &&
      (options.formatWeight?.(weight) ??
        weight.toLocaleString(undefined, { maximumFractionDigits: 2 }))
    const text = [stepsText(count), amount].filter(Boolean).join(' · ')
    const [first, ...apart] = connection?.parts ?? []
    if (apart.length === 0) return text
    const names = apart.flat().map(nameOf)
    const start = nameOf(first![0])
    return (
      texts().apart?.(start, names) ??
      `Nothing in view connects ${start} with ${names.join(', ')}.`
    )
  }

  function paintFields(): void {
    fields.forEach(({ input }, end) => {
      input.style.boxShadow =
        picking === end ? `0 0 0 1px ${engine.getTheme().node.fill}` : 'none'
    })
  }

  /** The closed group that shows instead of a node. */
  function readGroups(): ReadonlyMap<string, string> {
    const groups = new Map<string, string>()
    for (const group of engine.viewSnapshot().groups ?? [])
      if (group.collapsed)
        for (const key of group.sourceNodeKeys) groups.set(key, group.label)
    return groups
  }

  /** What changes the panel without a change of the graph. */
  const looks = () => {
    const { width, height } = engine.getViewport()
    return [engine.getTheme(), width, height]
  }

  function draw(): void {
    drawnFor = looks()
    const theme = engine.getTheme()
    const { width, height } = engine.getViewport()
    const { title = 'Find path', from = 'From', to = 'To' } = texts()
    while (fields.length < part.ends.length)
      fields.push(addField(fields.length))
    while (fields.length > part.ends.length) {
      const { handle, row } = fields.pop()!
      handle()
      row.remove()
    }
    const canAdd = options.connect !== undefined && !part.ends.includes(null)
    const groups = readGroups()
    const names = part.ends.map(nameOf)
    const text = statusText()
    const rows = path
      ? path.nodeKeys.map((key, index) => ({
          key,
          name: nameOf(key),
          group: groups.get(key),
          above: index === 0 ? '' : `↓ ${edgeText(path!.steps[index - 1]!)}`
        }))
      : connectionRows(groups)
    const count = outcome.type === 'paths' ? outcome.paths.length : 0
    const signature = JSON.stringify([
      theme,
      width,
      height,
      names,
      text,
      rows,
      part.index,
      count,
      canAdd,
      Object.entries(texts()).map(String)
    ])
    paintFields()
    if (signature === drawn) return
    drawn = signature

    const inner = Math.min(280, width - 24)
    panel.style.cssText = `${PANEL_STYLE}display:block;position:absolute;z-index:1;width:${inner > 0 ? inner : 280}px;padding:2px 12px 8px;overflow:auto;`
    paintPanel(panel, theme)
    panel.setAttribute('aria-label', title)
    heading.textContent = title
    nameCloseButton(closeButton, texts().close)
    sizeCloseButton(closeButton)
    const { noResults, hidden, results } = texts()
    fields.forEach(({ handle, input, caption }, end) => {
      const label = end === 0 ? from : end === 1 ? to : `${to} ${end}`
      caption.textContent = label
      handle.update({ labels: { search: label, noResults, hidden, results } })
      input.placeholder = ''
      const { activeElement } = panel.getRootNode() as Document | ShadowRoot
      if (activeElement !== input || names[end]) input.value = names[end]!
    })
    paintFields()
    const size = rowHeight()
    addButton.textContent = `+ ${texts().add ?? 'Add a node'}`
    addButton.style.cssText = `${ROW_STYLE}display:${canAdd ? 'flex' : 'none'};width:auto;min-height:${size}px;margin:4px -8px 0;padding:0 8px;`
    for (const [button, name] of [
      ...fields.flatMap(({ removeButton, caption }) =>
        removeButton
          ? [
              [
                removeButton,
                `${texts().remove ?? 'Remove'}: ${caption.textContent}`
              ] as const
            ]
          : []
      ),
      [swap, texts().swap ?? 'Swap'],
      [previous, texts().previous ?? 'Previous path'],
      [next, texts().next ?? 'Next path']
    ] as const) {
      button.style.cssText = `${ROW_STYLE}flex:none;justify-content:center;width:${size}px;height:${size}px;padding:0;font-size:16px;`
      nameCloseButton(button, name)
    }
    if (fields.length > 2) swap.style.display = 'none'
    swap.style.alignSelf = 'center'
    swap.style.marginRight = '-8px'
    if (status.textContent !== text) status.textContent = text
    steps.style.display = count > 1 ? 'flex' : 'none'
    place.textContent =
      count > 1
        ? (texts().position?.(part.index + 1, count) ??
          `Path ${part.index + 1} of ${count}`)
        : ''
    drawRows(rows)
    const surface = graphSurface(engine)
    if (rows.length > 0 && width < NARROW && surface?.contains(element))
      placeAtBottom(surface)
    else placeList(panel, element, surface)
  }

  /** On a phone, a path and its list both need room. */
  function placeAtBottom(surface: HTMLElement): void {
    const at = element.getBoundingClientRect()
    const area = surface.getBoundingClientRect()
    const { style } = panel
    style.top = 'auto'
    style.right = 'auto'
    style.left = `${area.left + 8 - at.left}px`
    style.bottom = `${at.bottom - area.bottom + 8}px`
    style.width = `${area.width - 16}px`
    style.maxHeight = `${area.height * 0.4}px`
  }

  /** The chosen nodes first, then those between them. */
  function connectionRows(groups: ReadonlyMap<string, string>) {
    const chosen = part.ends.flatMap((id) =>
      id !== null && engine.store.getNode(id) ? [String(id)] : []
    )
    const between = (connection?.nodeIds ?? [])
      .map(String)
      .filter((key) => !chosen.includes(key))
    return (connection ? [...chosen, ...between] : []).map((key) => ({
      key,
      name: nameOf(key),
      group: groups.get(key),
      above: key === between[0] ? (texts().between ?? 'In between') : ''
    }))
  }

  /** The names of the edges in one step. */
  function edgeText(keys: readonly string[]): string {
    const labels = new Set(
      keys.flatMap((key) => engine.store.getEdge(key)?.label || [])
    )
    if (labels.size > 0) return [...labels].join(', ')
    return keys.length > 1 ? `× ${keys.length}` : ''
  }

  function drawRows(
    rows: readonly {
      readonly key: string
      readonly name: string
      readonly group: string | undefined
      readonly above: string
    }[]
  ): void {
    const { activeElement } = panel.getRootNode() as Document | ShadowRoot
    const hadFocus = list.contains(activeElement)
    list.style.cssText = `display:${rows.length > 0 ? 'block' : 'none'};list-style:none;margin:0 -8px;padding:0;`
    list.replaceChildren(
      ...rows.map(({ key, name, group, above }) => {
        const entry = create(document, 'li')
        if (above)
          entry.append(
            create(
              document,
              'div',
              'padding:0 8px 0 14px;opacity:0.75;font-size:12px;',
              above
            )
          )
        const row = create(document, 'button', ROW_STYLE)
        row.type = 'button'
        row.style.minHeight = `${rowHeight()}px`
        row.style.padding = '4px 8px'
        row.append(create(document, 'span', 'flex:1;', name))
        if (group) row.append(create(document, 'span', 'opacity:0.75;', group))
        row.addEventListener('click', () => goTo(key))
        entry.append(row)
        return entry
      })
    )
    if (hadFocus) closeButton.focus({ preventScroll: true })
  }

  /** Selects a node of the path, or the closed group around it. */
  function goTo(key: string): void {
    picking = null
    stopOpening?.()
    const { nodes, provenance } = engine.viewSnapshot()
    const visibleKey = provenance.nodes.find(({ sourceNodeKeys }) =>
      sourceNodeKeys.includes(key)
    )?.visibleKey
    const node = nodes.find((node) => node.key === visibleKey)
    if (!node) return
    stopOpening =
      options.openGroups && visibleKey !== key
        ? openItem(engine, key, options)
        : undefined
    if (stopOpening) return
    const item: GraphItem<NodeData, EdgeData> = { type: 'node', node }
    selectItem(engine, item, options)
    showItem(engine, item, options)
  }

  function onRender(): void {
    if (!part.isOpen) return
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    if (selectedNodeIds !== selected) {
      selected = selectedNodeIds
      const [id] = selectedNodeIds
      if (
        picking !== null &&
        id !== undefined &&
        selectedNodeIds.length === 1 &&
        selectedEdgeIds.length === 0 &&
        !part.ends.some((end) => String(end) === String(id))
      )
        return take(picking, id)
    }
    const view = engine.getViewState()
    if (view.status === 'current' && view.snapshot !== searchedView)
      timer ??= setTimeout(refresh, REFRESH_MS)
    else if (looks().some((value, index) => value !== drawnFor[index])) draw()
  }

  closeButton.addEventListener('click', () => host.change({ isOpen: false }))
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    // Escape must not also close a dialog around the graph.
    event.preventDefault()
    event.stopPropagation()
    host.change({ isOpen: false })
  })
  const stopRender = engine.onLifecycle('render:after', onRender)

  return {
    refresh,
    remove() {
      stopRender()
      clearTimeout(timer)
      if (part.isOpen) hide()
      for (const { handle } of fields) handle()
      panel.remove()
    }
  }
}
