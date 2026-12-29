import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import { worldToScreen } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import type { GraphItem } from './graph-items.js'
import type {
  GraphFoundPattern,
  GraphPatternMatch,
  PatternFinderHost,
  PatternQuery
} from './graph-pattern-finder.js'
import {
  createPattern,
  findKinds,
  MOST_NODES,
  putFirst,
  readFields,
  readSample,
  type Sample,
  type SampleField
} from './pattern-sample.js'

/** The graph has come to rest after a filter or new data. */
const SETTLE_MS = 200
/** A shorter search needs no sign that it is working. */
const PATIENCE_MS = 200
const MOST_ROWS = 20
const WIDTH = 280
/** Below this width, the graph and the panel go below each other. */
const NARROW = 480
/** A node closer to the edge of the picture than this is hard to see. */
const MARGIN = 24

/** The part of the pattern finder that loads when it first opens. */
export function createPatternPanel<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  host: PatternFinderHost<NodeData, EdgeData>
) {
  type Snapshot = GraphSnapshot<NodeData, EdgeData>
  interface Scope {
    readonly graph: Snapshot
    readonly nodes: ReadonlySet<string>
    readonly edges: ReadonlySet<string>
    readonly revision: number
  }
  interface Result {
    readonly query: PatternQuery
    readonly matches: readonly GraphPatternMatch[]
    readonly status: GraphFoundPattern['status']
    /** Null for a shape. */
    readonly sample: Sample<NodeData, EdgeData> | null
    readonly fields: readonly SampleField<NodeData, EdgeData>[]
    /** IDs of the fields that are equal. */
    readonly equal: readonly string[]
  }

  const {
    awaitsHostSize,
    create,
    createClearItems,
    cutGraph,
    graphSurface,
    moveCamera,
    nameCloseButton,
    nodeName,
    openItem,
    paintPanel,
    PANEL_STYLE,
    placeList,
    readClearKeys,
    ROW_STYLE,
    rowHeight,
    selectItem,
    setClearItems,
    showItem,
    sizeCloseButton
  } = host.tools
  const state = engine['state']
  const document = element.ownerDocument

  let options = host.options
  let result: Result | null = null
  /** What the last search looked at, also while it still runs. */
  let searched: { readonly key: string; readonly scope: Scope } | null = null
  let run: AbortController | null = null
  let isSlow = false
  let hasFailed = false
  let asked = 0
  let revision = 0
  let reported = 'null'
  let isShowing = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let patience: ReturnType<typeof setTimeout> | undefined
  let stopOpening: (() => void) | undefined

  const makeButton = (action: () => void, text = '') => {
    const button = create(document, 'button', '', text)
    button.type = 'button'
    button.addEventListener('click', action)
    return button
  }
  const panel = create(document, 'div', 'display:none;')
  panel.setAttribute('role', 'group')
  const header = create(document, 'div', 'display:flex;align-items:center;')
  const heading = create(document, 'div', 'flex:1;font-weight:600;')
  const closeButton = makeButton(() => host.setOpen(false), '×')
  header.append(heading, closeButton)
  const moreButton = makeButton(() => {
    const { nodes, edges, problem } = selection()
    if (problem) return
    const { selectedEdgeIds } = engine.getInteractionState()
    host.ask({
      nodeIds: nodes.map(({ id }) => id),
      // Without chosen edges, those of later data count as well.
      edgeIds: edges.every(({ id }) => selectedEdgeIds.includes(id))
        ? edges.map(({ id }) => id)
        : null,
      fields: null,
      directed: true
    })
  })
  const hint = create(document, 'div', 'padding:4px 0;opacity:0.75;')
  const shapesTitle = create(document, 'div', 'padding:6px 0 4px;')
  const shapeList = create(
    document,
    'div',
    'display:flex;flex-wrap:wrap;gap:4px;'
  )
  shapeList.setAttribute('role', 'group')
  const meaning = create(document, 'div', 'padding:6px 0 0;opacity:0.75;')
  const fieldSet = create(document, 'fieldset')
  const steps = create(
    document,
    'div',
    'display:flex;align-items:center;margin:4px -8px 0;'
  )
  const status = create(document, 'div', 'flex:1;')
  status.setAttribute('role', 'status')
  const previous = makeButton(() => turn(-1), '‹')
  const next = makeButton(() => turn(1), '›')
  steps.append(previous, status, next)
  const allButton = makeButton(() => {
    host.go(null)
    status.focus({ preventScroll: true })
  })
  status.tabIndex = -1
  const list = create(document, 'ul')
  panel.append(
    header,
    moreButton,
    hint,
    shapesTitle,
    shapeList,
    meaning,
    fieldSet,
    steps,
    allButton,
    list
  )
  element.append(panel)

  const texts = () => options.labels ?? {}
  const countText = (count: number) => count.toLocaleString()
  const nameOf = (id: GraphId) => {
    const node = engine.store.getNode(id)
    return node ? nodeName(node) : String(id)
  }

  // ---- What is selected ----

  let selectedFor: readonly unknown[] = []
  let selectedSample: Sample<NodeData, EdgeData>
  function selection(): Sample<NodeData, EdgeData> {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    const now = [selectedNodeIds, selectedEdgeIds, revision]
    if (now.some((value, index) => value !== selectedFor[index])) {
      selectedFor = now
      selectedSample = readSample(
        engine.store,
        selectedNodeIds,
        selectedEdgeIds
      )
    }
    return selectedSample
  }
  /** The search already began with these nodes. */
  function isSearched({ nodes }: Sample<NodeData, EdgeData>): boolean {
    const query = host.part?.query
    if (!query || 'shape' in query) return false
    const ids = new Set(query.nodeIds.map(String))
    return nodes.length === ids.size && nodes.every(({ key }) => ids.has(key))
  }

  // ---- The search ----

  const isReady = () =>
    engine.getViewState().status === 'current' &&
    // Filters step aside for a layout.
    engine.getDiagnostics().runtime.activeLayouts === 0

  function readScope(): Scope {
    const { nodes, edges } = readClearKeys(engine, 'pattern')
    const graph = cutGraph(engine.snapshot(), { nodes, edges })
    return { graph, nodes, edges, revision }
  }
  const haveSame = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
    if (a.size !== b.size) return false
    for (const key of a) if (!b.has(key)) return false
    return true
  }
  /** Functions can be new in every render of an app, and mean the same. */
  const keyOf = (query: PatternQuery) =>
    JSON.stringify([
      query,
      options.maxMatches,
      options.fields?.map(({ id, label }) => id ?? label),
      options.defaultFields
    ])

  function endRun(): void {
    run?.abort()
    run = null
    isSlow = false
    clearTimeout(patience)
  }
  function forget(): void {
    endRun()
    clearTimeout(timer)
    timer = undefined
    result = searched = null
    hasFailed = false
  }

  /** Searches again when something is different. */
  function search(): void {
    const query = host.part?.query
    if (!query) return forget()
    const key = keyOf(query)
    if (!isReady()) return schedule()
    let scope: Scope
    try {
      scope = readScope()
    } catch (error) {
      return fail(error)
    }
    if (
      searched?.key === key &&
      searched.scope.revision === scope.revision &&
      haveSame(searched.scope.nodes, scope.nodes) &&
      haveSame(searched.scope.edges, scope.edges)
    )
      return
    endRun()
    searched = { key, scope }
    hasFailed = false
    const current = (run = new AbortController())
    patience = setTimeout(() => {
      isSlow = true
      draw()
    }, PATIENCE_MS)
    void answer(query, scope.graph, current)
  }

  async function answer(
    query: PatternQuery,
    graph: Snapshot,
    current: AbortController
  ): Promise<void> {
    const { signal } = current
    const { maxMatches = 1_000 } = options
    let next: Result | null
    try {
      if ('shape' in query) {
        const shape = options.shapes?.find(({ id }) => id === query.shape)
        const found = await shape?.run(graph, { maxMatches, signal })
        next = found
          ? { query, sample: null, fields: [], equal: [], ...found }
          : null
      } else next = await searchLike(query, graph, { maxMatches, signal })
    } catch (error) {
      if (run === current) fail(error)
      return
    }
    if (run !== current) return
    endRun()
    result = next
    // Fewer places can be left after a change of the data.
    if (
      (host.part?.index ?? 0) >= (next?.matches.length ?? 0) &&
      host.part?.index
    )
      return host.go(null)
    show()
  }

  async function searchLike(
    query: Exclude<PatternQuery, { readonly shape: string }>,
    graph: Snapshot,
    { maxMatches, signal }: { maxMatches: number; signal: AbortSignal }
  ): Promise<Result | null> {
    const sample = readSample(engine.store, query.nodeIds, query.edgeIds ?? [])
    if (sample.problem) return { ...emptyResult(query), sample }
    const { edgeField = (field: string) => `Edge ${field}` } = texts()
    const fields = readFields(
      sample,
      graph,
      options.fields,
      edgeField,
      host.tools
    )
    const equal =
      query.fields ?? options.defaultFields ?? findKinds(fields, sample, graph)
    const pattern = createPattern(
      sample,
      fields.filter(({ id }) => equal.includes(id)).map(({ field }) => field),
      query.directed
    )
    const { find } = options
    const found = await find(graph, pattern, {
      // The place that a person started from is one of them.
      maxMatches: maxMatches + 1,
      signal
    })
    const matches = putFirst(found.matches, sample)
    return { query, sample, fields, equal, ...found, matches }
  }
  const emptyResult = (query: PatternQuery): Result => ({
    query,
    matches: [],
    status: 'complete',
    sample: null,
    fields: [],
    equal: []
  })

  function fail(error: unknown): void {
    endRun()
    result = null
    hasFailed = true
    show()
    host.report(error)
  }

  /** Waits until the graph rests, because a move changes it with every frame. */
  function schedule(): void {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      if (!state.destroyed && host.isOpen) search()
    }, SETTLE_MS)
  }

  // ---- The graph ----

  const place = () => {
    const index = host.part?.index ?? null
    return index === null ? undefined : result?.matches[index]
  }

  /** Brings the graph and the panel in line with the answer. */
  function show(): void {
    markPlaces()
    draw()
    if (result && host.part && !run) {
      // Going back in the history brings its own camera.
      if (host.asked !== asked || moved) bringIntoView()
      asked = host.asked
      moved = false
    }
    report()
  }
  /** A person went to another place. */
  let moved = false

  function markPlaces(): void {
    if (state.destroyed) return
    const matches = place() ? [place()!] : (result?.matches ?? [])
    if (matches.length === 0) return setClearItems(state, 'pattern', null)
    const nodes = new Set(matches.flatMap(({ nodeIds }) => nodeIds.map(String)))
    const edges = new Set(matches.flatMap(({ edgeIds }) => edgeIds.map(String)))
    setClearItems(
      state,
      'pattern',
      createClearItems(engine, () => ({ nodes, edges }))
    )
  }

  /** Moves the camera only when a part of the places is out of sight. */
  function bringIntoView(): void {
    if (options.fitToView === false || awaitsHostSize(state)) return
    const matches = place() ? [place()!] : result!.matches
    const nodeIds = [...new Set(matches.flatMap(({ nodeIds }) => nodeIds))]
    if (nodeIds.length === 0) return
    const viewport = engine.getViewport()
    const frame = graphSurface(engine)?.getBoundingClientRect()
    const cover = panel.getBoundingClientRect()
    const isVisible = nodeIds.every((id) => {
      const position = engine.store.getNode(id)?.position
      if (!position) return true
      const { x, y } = worldToScreen(viewport, position)
      const [left, top] = frame
        ? [cover.left - frame.left, cover.top - frame.top]
        : [0, 0]
      const isCovered =
        x > left - MARGIN &&
        x < left + cover.width + MARGIN &&
        y > top - MARGIN &&
        y < top + cover.height + MARGIN
      return (
        !isCovered &&
        x >= MARGIN &&
        y >= MARGIN &&
        x <= viewport.width - MARGIN &&
        y <= viewport.height - MARGIN
      )
    })
    // A single place should also be large enough to read.
    if (isVisible && !place()) return
    void moveCamera(
      engine,
      engine.getFitViewport({ nodeIds, padding: 32 }),
      options
    )
  }

  function report(): void {
    const part = host.part
    if (run || (part && !result)) return
    const change = part &&
      result && {
        nodeIds: 'shape' in part.query ? null : part.query.nodeIds,
        shapeId: 'shape' in part.query ? part.query.shape : null,
        matches: result.matches,
        status: result.status,
        index: part.index
      }
    const now = JSON.stringify(change)
    if (now === reported) return
    reported = now
    options.onMatchChange?.(change)
  }

  function turn(by: number): void {
    const count = result?.matches.length ?? 0
    if (count === 0) return
    const { index } = host.part!
    // A person knows the place that they started from.
    const first = result!.sample && count > 1 ? 1 : 0
    goToPlace(
      index === null
        ? by > 0
          ? first
          : count - 1
        : (index + by + count) % count
    )
  }
  function goToPlace(index: number): void {
    moved = true
    host.go(index)
  }

  /** Selects a node of the place, or the closed group around it. */
  function goTo(id: GraphId): void {
    stopOpening?.()
    stopOpening = undefined
    if (engine.getViewState().status !== 'current') return
    const key = String(id)
    const { nodes, provenance } = engine.viewSnapshot()
    const at = provenance.nodes.findIndex(({ sourceNodeKeys }) =>
      sourceNodeKeys.includes(key)
    )
    const node = nodes[at]
    if (!node) return
    if (options.openGroups && node.key !== key)
      stopOpening = openItem(engine, key, options)
    if (stopOpening) return
    const item: GraphItem<NodeData, EdgeData> = { type: 'node', node }
    selectItem(engine, item, options)
    showItem(engine, item, options)
  }

  // ---- Drawing ----

  function statusText(): string {
    const { searching, failed, found, position } = texts()
    if (hasFailed) return failed ?? 'The search failed.'
    if (isSlow) return searching ?? 'Searching …'
    const part = host.part
    if (!result || !part) return ''
    if (result.sample?.problem) return problemText(result.sample.problem)
    const all = result.matches.length
    if (part.index !== null)
      return (
        position?.(part.index + 1, all) ??
        `Place ${countText(part.index + 1)} of ${countText(all)}`
      )
    const isMore = result.sample !== null
    const count = isMore ? all - 1 : all
    const isAll = result.status === 'complete'
    const own = found?.(count, isMore, isAll)
    if (own !== undefined) return own
    const places = `${isMore ? 'more ' : ''}${count === 1 ? 'place' : 'places'}${isMore ? ' like this' : ''}`
    if (isAll && count > 0) return `${countText(count)} ${places}`
    if (isAll) {
      const isCut = searched!.scope.nodes.size < engine.snapshot().nodes.length
      return `${isMore ? 'No other place like this.' : 'No such place.'}${isCut ? ' Hidden nodes do not count.' : ''}`
    }
    if (result.status === 'matches')
      return `The first ${countText(count)} ${places}. There are more.`
    return `${count === 0 ? 'Nothing found yet' : `At least ${countText(count)} ${places}`}. The graph is too large to look everywhere.`
  }
  function problemText(
    problem: NonNullable<Sample<NodeData, EdgeData>['problem']>
  ): string {
    const { choose, apart, tooMany } = texts()
    if (problem === 'many')
      return tooMany?.(MOST_NODES) ?? `Select at most ${MOST_NODES} nodes.`
    if (problem === 'apart')
      return apart ?? 'Nothing connects the selected nodes with each other.'
    return choose ?? 'Select two or more connected nodes first.'
  }

  const buttonStyle = (height: number, stroke: string) =>
    `${PANEL_STYLE}min-height:${height}px;margin:0;padding:0 10px;background:none;color:inherit;border-color:${stroke};cursor:pointer;`
  const write = (target: HTMLElement, text: string) => {
    // Screen readers read a new text out.
    if (target.textContent !== text) target.textContent = text
    target.style.display = text ? 'block' : 'none'
  }

  const boxes = () => Array.from(fieldSet.querySelectorAll('input'))
  let drawnFields = ''
  function drawFields(size: number): void {
    const { sample = null, fields = [], equal = [] } = result ?? {}
    const query = host.part?.query
    const hasDirection = sample?.edges.some(({ directed }) => directed) === true
    const isShown =
      sample !== null &&
      sample.problem === null &&
      (fields.length > 0 || hasDirection)
    fieldSet.style.cssText = `display:${isShown ? 'block' : 'none'};min-width:0;margin:6px 0 0;padding:0;border:0;`
    if (!isShown || !query || 'shape' in query) return
    const { same = 'Same in every place', direction = 'Edge direction' } =
      texts()
    const entries = [
      ...fields.map(({ id, label, values }) => ({
        id,
        label,
        values,
        checked: equal.includes(id)
      })),
      ...(hasDirection
        ? [{ id: null, label: direction, values: '', checked: query.directed }]
        : [])
    ]
    const now = JSON.stringify([same, size, entries])
    if (now === drawnFields) return
    drawnFields = now
    const { activeElement } = panel.getRootNode() as Document | ShadowRoot
    const focused = boxes().findIndex((input) => input === activeElement)
    fieldSet.replaceChildren(
      create(document, 'legend', 'padding:0;font-weight:600;', same),
      ...entries.map(({ id, label, values, checked }) => {
        const row = create(document, 'label', ROW_STYLE)
        row.style.minHeight = `${size}px`
        row.style.padding = '2px 0'
        const box = create(document, 'input', 'flex:none;margin:0;')
        box.type = 'checkbox'
        box.checked = checked
        box.addEventListener('change', () =>
          host.ask(
            id === null
              ? { ...query, fields: equal, directed: box.checked }
              : {
                  ...query,
                  fields: box.checked
                    ? [...equal, id]
                    : equal.filter((other) => other !== id)
                }
          )
        )
        row.append(box, create(document, 'span', 'flex:none;', label))
        if (values)
          row.append(
            create(
              document,
              'span',
              'flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;opacity:0.75;',
              values
            )
          )
        return row
      })
    )
    boxes()[focused]?.focus({ preventScroll: true })
  }

  let drawnRows = ''
  function drawRows(size: number): void {
    const single = place()
    const rows = single
      ? single.nodeIds.map((id) => ({
          ids: [id],
          name: nameOf(id),
          go: () => goTo(id)
        }))
      : (result?.matches ?? [])
          .map(({ nodeIds }, index) => ({
            ids: nodeIds,
            name: nodeIds.map(nameOf).join(', '),
            go: () => goToPlace(index)
          }))
          // The person knows where the search began.
          .slice(result?.sample ? 1 : 0)
          .slice(0, MOST_ROWS)
    const now = JSON.stringify([size, single, rows, host.part?.query])
    if (now === drawnRows) return
    drawnRows = now
    const { activeElement } = panel.getRootNode() as Document | ShadowRoot
    const hadFocus = list.contains(activeElement)
    list.style.cssText = `display:${rows.length > 0 ? 'block' : 'none'};list-style:none;margin:0 -8px;padding:0;`
    list.replaceChildren(
      ...rows.map(({ name, go }) => {
        const entry = create(document, 'li')
        const row = makeButton(go)
        row.style.cssText = `${ROW_STYLE}min-height:${size}px;padding:4px 8px;`
        row.title = name
        row.append(
          create(
            document,
            'span',
            'flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;',
            name
          )
        )
        entry.append(row)
        return entry
      })
    )
    if (hadFocus) status.focus({ preventScroll: true })
  }

  function draw(): void {
    if (!host.isOpen || state.destroyed) return
    drawnFor = looks()
    const theme = engine.getTheme()
    const { width } = engine.getViewport()
    const size = rowHeight()
    const {
      title = 'Find pattern',
      more = 'Find more like this',
      shapes = 'Or find a shape',
      all,
      close
    } = texts()
    const inner = Math.min(WIDTH, width - 24)
    panel.style.cssText = `${PANEL_STYLE}display:block;position:absolute;z-index:1;width:${inner > 0 ? inner : WIDTH}px;padding:2px 12px 8px;overflow:auto;`
    paintPanel(panel, theme)
    panel.setAttribute('aria-label', title)
    heading.textContent = title
    nameCloseButton(closeButton, close)
    sizeCloseButton(closeButton)

    const { stroke } = theme.edge
    const sample = selection()
    const isDone = isSearched(sample)
    const { activeElement } = panel.getRootNode() as Document | ShadowRoot
    const isUsable = !sample.problem && !isDone
    moreButton.textContent = more
    moreButton.style.cssText = `${buttonStyle(size, stroke)}width:100%;text-align:center;font-weight:600;`
    // A disabled button would lose the focus.
    moreButton.setAttribute('aria-disabled', String(!isUsable))
    moreButton.style.opacity = isUsable ? '1' : '0.5'
    if (activeElement === moreButton && !isUsable && host.part)
      status.focus({ preventScroll: true })
    write(hint, host.part || !sample.problem ? '' : problemText(sample.problem))

    const choices = options.shapes ?? []
    write(shapesTitle, choices.length > 0 ? shapes : '')
    shapeList.setAttribute('aria-label', shapes)
    shapeList.style.display = choices.length > 0 ? 'flex' : 'none'
    const query = host.part?.query
    const chosen = query && 'shape' in query ? query.shape : null
    while (shapeList.children.length > choices.length)
      shapeList.lastElementChild!.remove()
    choices.forEach(({ id, label }, index) => {
      const button = (shapeList.children[index] ??
        shapeList.appendChild(
          makeButton(() => {
            const shape = options.shapes?.[index]
            if (shape) host.ask({ shape: shape.id, label: shape.label })
          })
        )) as HTMLButtonElement
      if (button.textContent !== label) button.textContent = label
      button.setAttribute('aria-pressed', String(id === chosen))
      button.style.cssText = buttonStyle(size, stroke)
      if (id === chosen)
        button.style.background =
          'color-mix(in srgb, currentColor 12%, transparent)'
    })
    write(meaning, choices.find(({ id }) => id === chosen)?.meaning ?? '')
    drawFields(size)

    const text = statusText()
    if (status.textContent !== text) status.textContent = text
    const count = result?.matches.length ?? 0
    steps.style.display = text ? 'flex' : 'none'
    status.style.textAlign = count > 1 ? 'center' : 'left'
    status.style.padding = count > 1 ? '0' : '4px 8px'
    status.style.outline = 'none'
    for (const [button, name] of [
      [previous, texts().previous ?? 'Previous place'],
      [next, texts().next ?? 'Next place']
    ] as const) {
      button.style.cssText = `${ROW_STYLE}flex:none;justify-content:center;width:${size}px;height:${size}px;padding:0;font-size:16px;`
      if (count < 2) button.style.display = 'none'
      nameCloseButton(button, name)
    }
    allButton.textContent = `← ${all?.(count) ?? `Show all ${countText(count)} places`}`
    allButton.style.cssText = `${ROW_STYLE}min-height:${size}px;margin:0 -8px;padding:4px 8px;width:calc(100% + 16px);`
    if (!place() || count < 2) allButton.style.display = 'none'
    drawRows(size)
    const surface = graphSurface(engine)
    if (host.part && width < NARROW && surface?.contains(element))
      placeAtBottom(surface)
    else placeList(panel, element, surface)
  }

  /** On a phone, the places and the panel both need room. */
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

  // ---- Changes ----

  /** What changes the panel without a change of the graph. */
  const looks = () => {
    const { width, height } = engine.getViewport()
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    return [engine.getTheme(), width, height, selectedNodeIds, selectedEdgeIds]
  }
  let drawnFor: readonly unknown[] = []
  const sources = () =>
    engine.getViewState().status === 'current'
      ? [
          engine.viewSnapshot(),
          ...[...state.clearItems]
            .filter(([control]) => control !== 'pattern')
            .map(([, items]) => items)
        ]
      : seen
  let seen: readonly unknown[] = []

  const getPanel = () => panel
  function hide(): void {
    const { activeElement } = panel.getRootNode() as Document | ShadowRoot
    if (panel.contains(activeElement)) host.button.focus()
    isShowing = false
    panel.style.display = 'none'
    state.covers.delete(getPanel)
    stopOpening?.()
    forget()
    drawnFields = drawnRows = ''
  }

  /** Runs after every change of the options, the query or the place. */
  function refresh(): void {
    options = host.options
    if (!host.isOpen) {
      if (isShowing) hide()
      markPlaces()
      report()
      return
    }
    if (!isShowing) {
      isShowing = true
      // Fits leave room for the panel.
      state.covers.add(getPanel)
    }
    search()
    show()
  }

  function onRender(): void {
    if (!host.isOpen) return
    const now = sources()
    if (
      now.length !== seen.length ||
      now.some((value, index) => value !== seen[index])
    ) {
      seen = now
      if (host.part) schedule()
    }
    if (looks().some((value, index) => value !== drawnFor[index])) draw()
  }

  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    // Escape must not also close a dialog around the graph.
    event.preventDefault()
    event.stopPropagation()
    host.setOpen(false)
  })
  const stopRender = engine.onLifecycle('render:after', onRender)
  const stopGraph = engine.on('graph:changed', (event) => {
    if (event.reason === 'position:update') return
    revision++
    if (!host.isOpen) return
    if (host.part) schedule()
    else draw()
  })

  return {
    refresh,
    remove() {
      stopRender()
      stopGraph()
      if (isShowing) hide()
      if (!state.destroyed) setClearItems(state, 'pattern', null)
      panel.remove()
    }
  }
}
