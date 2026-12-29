import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'

import { findClearItems, visibleSource } from './clear-items.js'
import { keepFitsClearOf } from './covered-areas.js'
import { foundAnswer, tellListeners } from './found-answer.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  edgeItem,
  graphSurface,
  itemName,
  keepAttributes,
  moveCamera,
  nodeName,
  openItem,
  paintPanel,
  PANEL_STYLE,
  ROW_STYLE,
  rowHeight,
  selectItem,
  showItem,
  type GraphItem,
  type GraphItemControlOptions
} from './graph-items.js'
import {
  attachPicker,
  hasStylePicker,
  type GraphStyleField,
  type GraphStylePickerHandle
} from './graph-style-picker.js'
import { setViewPart } from './view-parts.js'

/**
 * What an analysis found. Give one of `nodeValues`, `edgeValues` and
 * `nodeGroups`. Items without a value or group stay gray.
 */
export interface GraphAnalysisAnswer {
  /** A number for each node. Colors and sizes show it. */
  readonly nodeValues?: Iterable<readonly [GraphId, number]>
  /** A number for each edge. Colors and widths show it. */
  readonly edgeValues?: Iterable<readonly [GraphId, number]>
  /** Nodes that belong together. Colors show the largest groups. */
  readonly nodeGroups?: readonly {
    readonly name: string
    readonly nodeIds: readonly GraphId[]
  }[]
  /** One sentence that says what the numbers or groups mean. */
  readonly meaning: string
  /** `partial` means that the analysis gave up before it was done. */
  readonly certainty: 'exact' | 'estimated' | 'partial'
  /** How many nodes an estimate looked at, when these were not all. */
  readonly sampled?: number
  /** Text for a number, such as `12 %`. */
  readonly formatValue?: (value: number) => string
}

/** A question that people can ask about the graph. */
export interface GraphAnalysisQuestion<NodeData = unknown, EdgeData = unknown> {
  readonly id: string
  /** A short name for the numbers or groups, such as `Connectors`. */
  readonly label: string
  /** The question in plain words, such as `Which nodes connect the others?` */
  readonly question: string
  /**
   * Finds the answer. The graph has only what filters leave visible. Work in
   * slices or in a worker, and end when `signal` aborts.
   */
  readonly run: (
    graph: GraphSnapshot<NodeData, EdgeData>,
    options: { readonly signal: AbortSignal }
  ) => GraphAnalysisAnswer | Promise<GraphAnalysisAnswer>
}

/** Both are null when there is no answer any more. */
export interface GraphAnalysisChange {
  readonly questionId: string | null
  readonly answer: GraphAnalysisAnswer | null
}

export interface GraphAnalysisTexts {
  /** Name that screen readers announce. Defaults to `Analysis`. */
  readonly group?: string
  /** First entry of the menu. Defaults to `Ask about the graph …`. */
  readonly choose?: string
  /** Defaults to `Working …`. */
  readonly working?: string
  readonly stop?: string
  /** Defaults to `Stopped.` */
  readonly stopped?: string
  /** Defaults to `The analysis failed.` */
  readonly failed?: string
  /** Says which nodes count. Defaults to `All 120 nodes` or `40 visible of 120 nodes`. */
  readonly scope?: (counted: number, total: number) => string
  /** Defaults to `Exact`. */
  readonly exact?: string
  /** Defaults to `Estimate` or `Estimate from 256 nodes`. */
  readonly estimated?: (sampled?: number) => string
  /** Defaults to `Incomplete` or `Incomplete, from 100 nodes`. */
  readonly partial?: (sampled?: number) => string
  /** Tells that the graph is no longer the one of the answer. */
  readonly outdated?: string
  /** Defaults to `Ask again`. */
  readonly again?: string
  /** All items have the same number. */
  readonly equal?: string
  /** Heading of the list of nodes or edges. Defaults to `Top 10`. */
  readonly top?: (count: number) => string
  /** Heading of the list of groups. Defaults to `Largest groups`. */
  readonly groups?: string
  /** In the legend, all groups without an own color. Defaults to `Others`. */
  readonly others?: string
  /** In the legend, items without a number. Defaults to `No value`. */
  readonly noValue?: string
  /** Names in the legend. Default to `Color`, `From` and `To`. */
  readonly color?: string
  readonly from?: string
  readonly to?: string
}

export interface GraphAnalysisOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphItemControlOptions {
  /**
   * What people can ask, for example `createConnectorsQuestion()` of
   * `@graphspotlight/analytics`. A new list with the same IDs keeps the answer.
   */
  readonly questions: readonly GraphAnalysisQuestion<NodeData, EdgeData>[]
  /** ID of the question that is answered at first. */
  readonly defaultQuestion?: string | null
  /** Zooms in to at least this value on the way to a single item. Defaults to 1. */
  readonly zoom?: number
  /**
   * A press on a node in a closed group opens the group. Off by default: it then
   * leads to the closed group. Needs groups that a `Graph` component or
   * `createGraphStructure` keeps.
   */
  readonly openGroups?: boolean
  /** Translate the texts. The questions have their own. */
  readonly labels?: GraphAnalysisTexts
  /** Reports each new answer, also when the graph has changed. */
  readonly onAnswerChange?: (change: GraphAnalysisChange) => void
  /** Receives an error of a question. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphAnalysisHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the control and gives the graph its own look back. */
  (): void
  update(options: GraphAnalysisOptions<NodeData, EdgeData>): void
  /** Asks the question with this ID. Null takes the answer away. */
  ask(questionId: string | null): void
  /** The question that has an answer or is being answered. */
  getQuestion(): string | null
}

/** What the history of the graph keeps of an analysis. */
export type AnalysisPart = {
  readonly id: string
  readonly question: string
} | null

/** The items that an analysis looks at. */
interface Scope<NodeData, EdgeData> {
  readonly graph: GraphSnapshot<NodeData, EdgeData>
  readonly nodeKeys: ReadonlySet<string>
  readonly edgeKeys: ReadonlySet<string>
  /** All nodes in the data, also those that do not show. */
  readonly total: number
  /** Counts the changes of the data, without moves. */
  readonly revision: number
}
interface Result<NodeData, EdgeData> {
  readonly id: string
  readonly answer: GraphAnalysisAnswer
  readonly scope: Scope<NodeData, EdgeData>
  /** Null when there is nothing to tell apart. */
  readonly field: GraphStyleField<NodeData, EdgeData> | null
  readonly rows: readonly Row[]
  readonly milliseconds: number
}
/** An entry of the list, which leads to a node, an edge or a group. */
interface Row {
  readonly name: string
  readonly value: string
  readonly type: 'node' | 'edge' | 'group'
  readonly ids: readonly GraphId[]
}

/** The graph has come to rest after a filter or new data. */
const SETTLE_MS = 200
/** A shorter run needs no sign that it is working. */
const PATIENCE_MS = 200
/** Up to here, a new answer comes by itself when the graph changes. */
const QUICK_MS = 1_000
const MOST_ROWS = 10
/** On a narrower graph, the list would cover too much. */
const WIDE = 480
const NO_ROWS: readonly Row[] = []

const sameKeys = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
  if (a.size !== b.size) return false
  for (const key of a) if (!b.has(key)) return false
  return true
}

/**
 * Turns an element into a menu of questions about the graph, such as which nodes
 * connect the others. The answer colors or sizes the graph, with a legend, one
 * sentence that explains it, and a list that leads to the first ten. It counts
 * only what filters leave visible, and people can stop a long run. With a style
 * picker, the answer is one of its fields, and a table gets it as a column.
 * Works with every renderer.
 */
export function attachGraphAnalysis<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphAnalysisOptions<NodeData, EdgeData>
): GraphAnalysisHandle<NodeData, EdgeData> {
  type Question = GraphAnalysisQuestion<NodeData, EdgeData>
  type Item = GraphItem<NodeData, EdgeData>
  const state = engine['state']
  if (panels.has(state))
    throw new Error('This graph already has an analysis panel.')
  validate(initialOptions)
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style', 'role', 'aria-label'])
  const found = foundAnswer<NodeData, EdgeData>(state)
  let options = initialOptions
  let active = true
  let part: AnalysisPart = null
  let result: Result<NodeData, EdgeData> | null = null
  let run: {
    readonly abort: AbortController
    readonly scope: Scope<NodeData, EdgeData>
  } | null = null
  /** A question that waits until the graph is ready for it. */
  let isWaiting = false
  let isOutdated = false
  let isSlow = false
  let failure: 'stopped' | 'failed' | null = null
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let patience: ReturnType<typeof setTimeout> | undefined
  let stopOpening: (() => void) | undefined
  let picker: GraphStylePickerHandle<NodeData, EdgeData> | null = null
  let stopCovering: (() => void) | undefined

  const menu = create(document, 'select')
  const busy = create(document, 'div')
  const busyText = create(document, 'span', 'flex:1;')
  const stopButton = createButton(() => stop())
  busy.append(busyText, stopButton)
  const status = create(document, 'div')
  status.setAttribute('role', 'status')
  const meaning = create(document, 'div')
  const note = create(document, 'div', 'opacity:0.75;')
  status.append(meaning, note)
  const againButton = createButton(() => start())
  const legend = create(document, 'div', 'margin:4px -4px 0;')
  const details = create(document, 'details')
  const summary = create(
    document,
    'summary',
    'padding:4px 0;font-weight:600;cursor:pointer;'
  )
  const list = create(document, 'ol')
  details.append(summary, list)
  element.append(menu, busy, status, againButton, legend, details)

  function createButton(onPress: () => void): HTMLButtonElement {
    const button = create(document, 'button')
    button.type = 'button'
    button.addEventListener('click', onPress)
    return button
  }
  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }
  const questionOf = (id: string | null): Question | undefined =>
    options.questions.find((question) => question.id === id)

  // ---- What counts ----

  const isReady = () =>
    engine.getViewState().status === 'current' &&
    // Filters step aside for a layout.
    !(
      state.suspendFilters.size > 0 &&
      engine.getDiagnostics().runtime.activeLayouts > 0
    )

  /** What the graph shows clearly. The legend of an answer is no filter. */
  function readScope(): Scope<NodeData, EdgeData> {
    const view = engine.viewSnapshot()
    const snapshot = engine.snapshot()
    const clear = findClearItems(state, view)
    let { provenance } = view
    if (clear) {
      const clearNodes = new Set(clear.highlightedNodeIds.map(String))
      const clearEdges = new Set(clear.highlightedEdgeIds.map(String))
      provenance = {
        nodes: provenance.nodes.filter((item) =>
          clearNodes.has(item.visibleKey)
        ),
        edges: provenance.edges.filter((item) =>
          clearEdges.has(item.visibleKey)
        )
      }
    }
    const { nodes, edges } = visibleSource(engine, { provenance })
    const nodeKeys = new Set(nodes.map(({ key }) => key))
    const edgeKeys = new Set(edges.map(({ key }) => key))
    const { hides } = found
    if (result && hides) {
      const byKey = new Map<string, GraphNode<NodeData>>()
      for (const node of snapshot.nodes) {
        byKey.set(node.key, node)
        if (result.scope.nodeKeys.has(node.key) && !nodeKeys.has(node.key))
          if (hides(node, null)) nodeKeys.add(node.key)
      }
      for (const edge of snapshot.edges) {
        const { key, sourceKey, targetKey } = edge
        if (edgeKeys.has(key) || !result.scope.edgeKeys.has(key)) continue
        if (!nodeKeys.has(sourceKey) || !nodeKeys.has(targetKey)) continue
        const ends = [byKey.get(sourceKey), byKey.get(targetKey)]
        if (hides(null, edge) || ends.some((end) => end && hides(end, null)))
          edgeKeys.add(key)
      }
    }
    const isAll =
      nodeKeys.size === snapshot.nodes.length &&
      edgeKeys.size === snapshot.edges.length
    // The analyses keep what they read about frozen lists.
    const graph = isAll
      ? snapshot
      : Object.freeze({
          version: snapshot.version,
          bounds: snapshot.bounds,
          nodes: Object.freeze(
            snapshot.nodes.filter(({ key }) => nodeKeys.has(key))
          ),
          edges: Object.freeze(
            snapshot.edges.filter(
              ({ key, sourceKey, targetKey }) =>
                edgeKeys.has(key) &&
                nodeKeys.has(sourceKey) &&
                nodeKeys.has(targetKey)
            )
          )
        })
    return {
      graph,
      nodeKeys,
      edgeKeys: new Set(graph.edges.map(({ key }) => key)),
      total: snapshot.nodes.length,
      revision
    }
  }
  const isSame = (a: Scope<NodeData, EdgeData>, b: Scope<NodeData, EdgeData>) =>
    a.revision === b.revision &&
    sameKeys(a.nodeKeys, b.nodeKeys) &&
    sameKeys(a.edgeKeys, b.edgeKeys)

  // ---- Runs ----

  function ask(id: string | null): void {
    if (!active) return
    const question = questionOf(id)
    if (!question) return clear()
    if (part?.id === id && !failure) return
    part = { id: question.id, question: question.question }
    start()
  }

  function clear(): void {
    const hadAnswer = result !== null
    endRun()
    part = result = failure = null
    isOutdated = false
    publish()
    draw()
    if (hadAnswer) options.onAnswerChange?.({ questionId: null, answer: null })
  }

  function endRun(): void {
    run?.abort.abort()
    run = null
    isWaiting = isSlow = false
    clearTimeout(patience)
  }

  function stop(): void {
    endRun()
    failure = 'stopped'
    // The last answer still shows.
    const question = questionOf(result?.id ?? null)
    part = question ? { id: question.id, question: question.question } : null
    draw()
    menu.focus({ preventScroll: true })
  }

  function start(): void {
    const question = questionOf(part?.id ?? null)
    if (!active || !question) return
    endRun()
    failure = null
    isOutdated = false
    isWaiting = !isReady()
    if (isWaiting) {
      showPatience()
      draw()
      return schedule()
    }
    let scope: Scope<NodeData, EdgeData>
    try {
      scope = readScope()
    } catch (error) {
      return fail(error)
    }
    const current = { abort: new AbortController(), scope }
    run = current
    showPatience()
    draw()
    void answer(question, current)
  }

  function showPatience(): void {
    clearTimeout(patience)
    patience = setTimeout(() => {
      isSlow = true
      draw()
    }, PATIENCE_MS)
  }

  async function answer(
    { id, label, run: find }: Question,
    current: NonNullable<typeof run>
  ): Promise<void> {
    const started = performance.now()
    const { scope, abort } = current
    try {
      const answer = await find(scope.graph, { signal: abort.signal })
      if (run !== current) return
      result = {
        ...readAnswer(id, label, answer, scope),
        milliseconds: performance.now() - started
      }
    } catch (error) {
      if (run !== current) return
      return fail(error)
    }
    endRun()
    publish()
    draw()
    // With its first answer, the panel can cover a part of the graph. Later ones
    // leave the picture where it is.
    if (!stopCovering && graphSurface(engine)?.contains(element))
      stopCovering = keepFitsClearOf(engine, () => element)
    options.onAnswerChange?.({ questionId: id, answer: result.answer })
    // The graph can have changed in the meantime.
    schedule()
  }

  function fail(error: unknown): void {
    endRun()
    failure = 'failed'
    part = result = null
    publish()
    draw()
    report(error)
  }

  function readAnswer(
    id: string,
    label: string,
    answer: GraphAnalysisAnswer,
    scope: Scope<NodeData, EdgeData>
  ): Omit<Result<NodeData, EdgeData>, 'milliseconds'> {
    const { graph } = scope
    const format = answer.formatValue ?? ((value) => value.toLocaleString())
    const { nodeGroups } = answer
    const values = new Map<string, string | number>()
    let rows: readonly Row[]
    if (nodeGroups) {
      // A node on its own is no group.
      const groups = nodeGroups
        .filter(({ nodeIds }) => nodeIds.length > 1)
        .sort((a, b) => b.nodeIds.length - a.nodeIds.length)
      for (const { name, nodeIds } of groups)
        for (const nodeId of nodeIds) values.set(String(nodeId), name)
      rows = groups.slice(0, MOST_ROWS).map(({ name, nodeIds }) => ({
        name,
        value: nodeIds.length.toLocaleString(),
        type: 'group',
        ids: nodeIds
      }))
    } else {
      for (const [itemId, value] of answer.nodeValues ??
        answer.edgeValues ??
        [])
        if (Number.isFinite(value)) values.set(String(itemId), value)
      const type = answer.nodeValues ? 'node' : 'edge'
      const items: readonly (GraphNode<NodeData> | GraphEdge<EdgeData>)[] =
        type === 'node' ? graph.nodes : graph.edges
      const valueOf = (key: string) => values.get(key) as number
      const lowest = items.reduce(
        (least, { key }) => Math.min(least, valueOf(key) ?? least),
        Infinity
      )
      rows = items
        .filter(({ key }) => valueOf(key) > lowest)
        // Equal numbers keep the order of the data.
        .sort((a, b) => valueOf(b.key) - valueOf(a.key))
        .slice(0, MOST_ROWS)
        .map((item) => ({
          name:
            type === 'node'
              ? nodeName(item as GraphNode)
              : itemName(edgeItem(item as GraphEdge<EdgeData>, graph)),
          value: format(valueOf(item.key)),
          type,
          ids: [item.id]
        }))
    }
    const valueOf = ({ key }: { readonly key: string }) => values.get(key)
    return {
      id,
      answer,
      scope,
      rows,
      field:
        rows.length === 0
          ? null
          : {
              // An ID that no field of the app has.
              id: `analysis:${id}`,
              label,
              ...(answer.edgeValues && !answer.nodeValues && !nodeGroups
                ? { edgeValue: valueOf }
                : { nodeValue: valueOf }),
              formatValue: (value) =>
                value === null
                  ? nodeGroups
                    ? (options.labels?.others ?? 'Others')
                    : (options.labels?.noValue ?? 'No value')
                  : typeof value === 'number'
                    ? format(value)
                    : value
            }
    }
  }

  // ---- Colors and sizes ----

  /** Gives the answer to the style picker of the app, or to an own one. */
  function publish(): void {
    found.field = result?.field ?? null
    tellListeners(found)
  }
  function placeLegend(): void {
    const isNeeded = active && found.field !== null && !hasStylePicker(state)
    if (!isNeeded) {
      // A picker of the app has already taken its place.
      picker?.()
      picker = null
      legend.style.display = 'none'
      return
    }
    legend.style.display = 'block'
    const { labels: { color, from, to } = {} } = options
    const next = {
      fields: [],
      labels: { color, from, to },
      onError: report
    }
    if (picker) return picker.update(next)
    picker = attachPicker(legend, engine, next, true)
  }
  found.listeners.add(placeLegend)

  // ---- Changes of the graph ----

  function check(): void {
    timer = undefined
    if (!active || !part) return
    if (!isReady()) return schedule()
    if (isWaiting) return start()
    const before = run?.scope ?? result?.scope
    if (!before) return
    let isNew: boolean
    try {
      isNew = !isSame(before, readScope())
    } catch (error) {
      return report(error)
    }
    if (run) {
      if (isNew) start()
    } else if (isNew && result!.milliseconds <= QUICK_MS) start()
    else if (isNew !== isOutdated) {
      isOutdated = isNew
      draw()
    }
  }
  /** Waits until the graph rests, because a move changes it with every frame. */
  function schedule(): void {
    clearTimeout(timer)
    timer = setTimeout(check, SETTLE_MS)
  }

  // ---- The way to an item ----

  function isNarrow(): boolean {
    const surface = graphSurface(engine)
    const width = surface?.contains(element) ? surface.clientWidth : 0
    return width > 0 && width < WIDE
  }
  function goTo({ type, ids }: Row): void {
    stopOpening?.()
    stopOpening = undefined
    if (engine.getViewState().status !== 'current') return
    if (isNarrow() && details.open) {
      // The list would hide the item.
      const root = element.getRootNode() as Document | ShadowRoot
      if (details.contains(root.activeElement))
        summary.focus({ preventScroll: true })
      details.open = false
    }
    const { nodes, edges, provenance } = engine.viewSnapshot()
    const keys = new Set(ids.map(String))
    if (type === 'edge') {
      const place = provenance.edges.findIndex(({ sourceEdgeKeys }) =>
        sourceEdgeKeys.some((key) => keys.has(key))
      )
      const inside = provenance.nodes.findIndex(({ sourceEdgeKeys }) =>
        sourceEdgeKeys.some((key) => keys.has(key))
      )
      if (edges[place]) show(edgeItem(edges[place], { nodes }))
      // The edge is inside a closed group.
      else if (nodes[inside]) show({ type: 'node', node: nodes[inside] })
      return
    }
    const shown = nodes.filter((_, index) =>
      provenance.nodes[index]!.sourceNodeKeys.some((key) => keys.has(key))
    )
    const [first] = shown
    if (!first) return
    if (type === 'group') {
      const nodeIds = shown.map(({ id }) => id)
      const selection = { selectedNodeIds: nodeIds, selectedEdgeIds: [] }
      if (options.onSelectionChange) options.onSelectionChange(selection)
      else
        engine.setInteractionState({
          ...engine.getInteractionState(),
          ...selection
        })
      void moveCamera(
        engine,
        engine.getFitViewport({ nodeIds, padding: 32 }),
        options
      )
      return
    }
    const [key] = keys
    if (options.openGroups && first.key !== key)
      stopOpening = openItem(engine, key!, options, options.zoom ?? 1)
    if (!stopOpening) show({ type: 'node', node: first })
  }
  function show(item: Item): void {
    selectItem(engine, item, options)
    showItem(engine, item, options, options.zoom ?? 1)
  }

  // ---- Drawing ----

  function drawMenu(): void {
    const { labels, questions } = options
    const entries = [
      ['', labels?.choose ?? 'Ask about the graph …'] as const,
      ...questions.map(({ id, question }) => [id, question] as const)
    ]
    const offered = JSON.stringify(entries)
    // New entries would close a menu that is open.
    if (menu.dataset.offered !== offered) {
      menu.dataset.offered = offered
      menu.replaceChildren(
        ...entries.map(([id, text]) => {
          const entry = create(document, 'option', '', text)
          entry.value = id
          return entry
        })
      )
    }
    menu.value = part?.id ?? ''
  }

  function noteText({ answer, scope }: Result<NodeData, EdgeData>): string {
    const { labels } = options
    const { certainty, sampled } = answer
    const counted = scope.graph.nodes.length
    const { total } = scope
    const [shown, all] = [counted, total].map((count) => count.toLocaleString())
    const from =
      sampled === undefined ? '' : `from ${sampled.toLocaleString()} nodes`
    return [
      certainty === 'exact'
        ? (labels?.exact ?? 'Exact')
        : certainty === 'estimated'
          ? (labels?.estimated?.(sampled) ?? `Estimate ${from}`.trim())
          : (labels?.partial?.(sampled) ?? `Incomplete${from && `, ${from}`}`),
      labels?.scope?.(counted, total) ??
        (counted === total
          ? `All ${all} nodes`
          : `${shown} visible of ${all} nodes`)
    ].join(' · ')
  }

  /** Nobody should read the last answer below the next question. */
  const shownResult = () => (isSlow && result?.id !== part?.id ? null : result)
  let drawnRows: readonly Row[] | null = null
  function drawRows(): void {
    const rows = shownResult()?.rows ?? NO_ROWS
    details.style.display = rows.length > 0 ? 'block' : 'none'
    if (rows === drawnRows) return
    drawnRows = rows
    const { labels } = options
    summary.textContent =
      rows[0]?.type === 'group'
        ? (labels?.groups ?? 'Largest groups')
        : (labels?.top?.(rows.length) ?? `Top ${rows.length}`)
    const { activeElement } = element.getRootNode() as Document | ShadowRoot
    const focused = Array.from(list.children).findIndex((entry) =>
      entry.contains(activeElement)
    )
    list.replaceChildren(
      ...rows.map((row) => {
        const button = createButton(() => goTo(row))
        button.style.cssText = `${ROW_STYLE}min-height:${rowHeight()}px;padding:2px 6px;`
        button.append(
          create(document, 'span', 'flex:1;min-width:0;', row.name),
          create(
            document,
            'span',
            'flex:none;opacity:0.75;font-variant-numeric:tabular-nums;',
            row.value
          )
        )
        const entry = create(document, 'li')
        entry.append(button)
        return entry
      })
    )
    if (focused >= 0)
      (
        list.children[Math.min(focused, rows.length - 1)]?.firstElementChild as
          HTMLElement | null | undefined
      )?.focus({ preventScroll: true })
  }

  /** Changes a text only when it is new, because screen readers read it out. */
  const write = (target: HTMLElement, text: string) => {
    if (target.textContent !== text) target.textContent = text
    target.style.display = text ? 'block' : 'none'
  }

  function draw(): void {
    if (!active) return
    const { labels } = options
    const shown = shownResult()
    drawMenu()
    busy.style.display = isSlow ? 'flex' : 'none'
    busyText.textContent = labels?.working ?? 'Working …'
    write(
      meaning,
      failure === 'failed'
        ? (labels?.failed ?? 'The analysis failed.')
        : failure === 'stopped'
          ? (labels?.stopped ?? 'Stopped.')
          : shown
            ? shown.field
              ? shown.answer.meaning
              : `${shown.answer.meaning} ${labels?.equal ?? 'All have the same number, so nothing stands out.'}`
            : ''
    )
    write(
      note,
      !shown || failure
        ? ''
        : isOutdated
          ? (labels?.outdated ?? 'The graph has changed since then.')
          : noteText(shown)
    )
    status.style.display =
      meaning.textContent || note.textContent ? 'block' : 'none'
    againButton.style.display = isOutdated && !run ? 'block' : 'none'
    drawRows()
  }

  let styled: unknown
  function style(): void {
    const theme = engine.getTheme()
    const { labels } = options
    styled = theme
    const height = rowHeight()
    element.style.cssText = `${PANEL_STYLE}width:288px;max-width:100%;min-height:0;padding:6px 10px;overflow:auto;`
    paintPanel(element, theme)
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', labels?.group ?? 'Analysis')
    menu.setAttribute('aria-label', labels?.group ?? 'Analysis')
    menu.style.cssText = `display:block;width:calc(100% + 8px);max-width:none;height:${height}px;box-sizing:border-box;margin:0 -4px;padding:0 4px;border:1px solid ${theme.edge.stroke};border-radius:4px;background:${theme.backgroundColor};color:inherit;font:inherit;font-weight:600;font-size:${height > 40 ? 16 : 13}px;text-overflow:ellipsis;cursor:pointer;`
    busy.style.cssText = 'align-items:center;gap:8px;padding-top:6px;'
    status.style.cssText = 'padding-top:6px;overflow-wrap:anywhere;'
    list.style.cssText = 'margin:0 -6px;padding:0;list-style:none;'
    details.style.margin = '4px 0 0'
    for (const button of [stopButton, againButton])
      button.style.cssText = `${PANEL_STYLE}min-height:${height}px;margin:4px 0 0;padding:0 10px;background:none;color:inherit;cursor:pointer;border-color:${theme.edge.stroke};`
    stopButton.style.marginTop = '0'
    stopButton.textContent = labels?.stop ?? 'Stop'
    againButton.textContent = labels?.again ?? 'Ask again'
    draw()
  }

  menu.addEventListener('change', () => ask(menu.value || null))
  details.open = !isNarrow()

  let seen: readonly unknown[] = []
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') {
      endRun()
      active = false
      clearTimeout(timer)
      element.inert = true
    } else if (type === 'render:after') {
      if (engine.getTheme() !== styled) style()
      if (!part || engine.getViewState().status !== 'current') return
      const now = [engine.viewSnapshot(), ...state.clearItems.values()]
      if (
        now.length === seen.length &&
        now.every((value, index) => value === seen[index])
      )
        return
      seen = now
      schedule()
    }
  })
  const stopGraph = engine.on('graph:changed', (event) => {
    if (event.reason === 'position:update') return
    revision++
    if (part) schedule()
  })
  const removePart = setViewPart<NodeData, EdgeData, AnalysisPart>(
    engine,
    'analysis',
    { read: () => part, write: (next) => ask(next?.id ?? null) }
  )
  panels.add(state)

  const dispose = () => {
    endRun()
    clearTimeout(timer)
    stopOpening?.()
    stopCovering?.()
    panels.delete(state)
    removePart()
    stopEvents()
    stopGraph()
    const wasActive = active
    active = false
    found.listeners.delete(placeLegend)
    picker?.()
    picker = null
    found.field = null
    if (wasActive) tellListeners(found)
    for (const child of [menu, busy, status, againButton, legend, details])
      child.remove()
    restore()
  }
  try {
    style()
    if (options.defaultQuestion) ask(options.defaultQuestion)
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphAnalysisOptions<NodeData, EdgeData>) {
      try {
        validate(next)
      } catch (error) {
        if (!next.onError) throw error
        next.onError(error)
        return
      }
      const before = options
      options = next
      if (!active) return
      if (part && !questionOf(part.id)) return clear()
      if (before.labels !== next.labels) {
        drawnRows = null
        placeLegend()
        style()
      } else if (before.questions !== next.questions) drawMenu()
    },
    ask,
    getQuestion: () => part?.id ?? null
  })
}

/** Two of them would color the same graph. */
const panels = new WeakSet<object>()

function validate({
  questions
}: Pick<GraphAnalysisOptions<never, never>, 'questions'>): void {
  const ids = new Set<string>()
  for (const { id } of questions) {
    if (!id || ids.has(id))
      throw new TypeError(
        `Each question of an analysis panel needs an own ID. "${id}" ${id ? 'occurs twice' : 'is empty'}.`
      )
    ids.add(id)
  }
}
