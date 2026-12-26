import type { GraphId } from '@graphspotlight/core'
import type { GraphEngine, GraphViewFilter } from '@graphspotlight/engine'
import {
  createGraphExploration,
  searchGraph,
  type ExplorationState,
  type ExplorationTarget,
  type GraphResultListRow
} from '@graphspotlight/interactions'

export const rowsPerPage = 25
const nodeFilter = 'investigation-table-nodes'
const edgeFilter = 'investigation-table-edges'
const columns = ['Type', 'Source ID', 'Label'] as const
let tableCount = 0
type Column = (typeof columns)[number]
type TableResult = GraphResultListRow & {
  readonly origin?: 'source' | 'visible'
}

export function sourceId(target: ExplorationTarget): GraphId {
  return target.type === 'node' ? target.nodeId : target.edgeId
}

interface TableRow {
  target: ExplorationTarget
  label: string
  reason: string | null
}

export function tableRows(
  state: ExplorationState,
  results: readonly TableResult[] | null,
  column: Column,
  descending: boolean
): TableRow[] {
  const items = results
    ? results
        .filter((row) => row.origin !== 'visible')
        .map((row) => ({
          target: row.target,
          label: row.label,
          reason:
            row.unavailableReason ??
            (row.available ? null : 'Result unavailable.')
        }))
    : state.items.map((item) => ({
        target: item.target,
        label: item.label,
        reason: item.hiddenReason
      }))
  const value = (row: TableRow) => {
    if (column === 'Type') return row.target.type
    if (column === 'Source ID') return String(sourceId(row.target))
    return row.label
  }
  return items.sort(
    (a, b) =>
      (descending ? -1 : 1) * value(a).localeCompare(value(b)) ||
      String(sourceId(a.target)).localeCompare(String(sourceId(b.target)))
  )
}

const sameTarget = (a: ExplorationTarget, b: ExplorationTarget | null) =>
  b !== null && a.type === b.type && sourceId(a) === sourceId(b)

export function createTableSearchFilters<N, E>(
  engine: GraphEngine<N, E>,
  appliedQuery: string
): GraphViewFilter<N, E>[] {
  let cachedVersion: number | undefined
  let nodes: Set<string>
  let edges: Set<string>
  let matchingNodes: Set<string>
  const refreshMatches = (version: number) => {
    if (cachedVersion === version) return
    const source = engine.snapshot()
    nodes = new Set()
    edges = new Set()
    // Public IDs retain their types; membership follows the core string keys.
    for (const { target } of searchGraph(source, appliedQuery))
      (target.type === 'node' ? nodes : edges).add(String(sourceId(target)))
    // Keep endpoint context for matching edges and edges between matching nodes.
    matchingNodes = new Set(nodes)
    for (const edge of source.edges) {
      if (!edges.has(edge.key)) continue
      nodes.add(edge.sourceKey)
      nodes.add(edge.targetKey)
    }
    cachedVersion = version
  }
  return [
    {
      id: nodeFilter,
      kind: 'node-filter',
      predicate: (node, context) => {
        refreshMatches(context.sourceVersion)
        return nodes.has(node.key)
      }
    },
    {
      id: edgeFilter,
      kind: 'edge-filter',
      predicate: (edge, context) => {
        refreshMatches(context.sourceVersion)
        return (
          edges.has(edge.key) ||
          (matchingNodes.has(edge.sourceKey) &&
            matchingNodes.has(edge.targetKey))
        )
      }
    }
  ]
}

/**
 * App-owned table shared by the existing Vanilla and React examples.
 * Source-only apps can omit analysis controls and expose connection endpoints.
 */
export function attachInvestigationTable<N, E>(
  container: HTMLElement,
  engine: GraphEngine<N, E>,
  {
    showAnalysisResults = true,
    showEndpoints = false
  }: { showAnalysisResults?: boolean; showEndpoints?: boolean } = {}
) {
  const document = container.ownerDocument
  const root = document.createElement('section')
  root.className = 'investigation-table'
  root.setAttribute('aria-label', 'Graph and table')
  root.innerHTML = `
    <h2>Graph and table</h2>
    <div class="table-controls">
      <label>Search nodes and edges <input type="search"></label>
      <label><input type="checkbox" data-results> Analysis results only</label>
      <button type="button" data-apply>Show search matches on graph</button>
      <button type="button" data-clear>Clear table filter</button>
      <button type="button" data-find>Find graph focus</button>
    </div>
    <p role="status" data-summary></p>
    <p role="alert" data-error hidden></p>
    <div class="table-scroll">
      <table aria-label="Source graph items">
        <thead><tr></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="table-controls">
      <button type="button" data-prev>Previous rows</button>
      <button type="button" data-next>Next rows</button>
    </div>`
  container.append(root)
  const search = root.querySelector<HTMLInputElement>('[type=search]')!
  const onlyResults = root.querySelector<HTMLInputElement>('[data-results]')!
  onlyResults.closest('label')!.hidden = !showAnalysisResults
  const summary = root.querySelector<HTMLElement>('[data-summary]')!
  const error = root.querySelector<HTMLElement>('[data-error]')!
  const header = root.querySelector('thead tr')!
  const body = root.querySelector('tbody')!
  const previous = root.querySelector<HTMLButtonElement>('[data-prev]')!
  const next = root.querySelector<HTMLButtonElement>('[data-next]')!
  const apply = root.querySelector<HTMLButtonElement>('[data-apply]')!
  const clear = root.querySelector<HTMLButtonElement>('[data-clear]')!
  const find = root.querySelector<HTMLButtonElement>('[data-find]')!
  const availability = document.createElement('ul')
  availability.setAttribute('aria-label', 'Unavailable table actions')
  const helpPrefix = `graphora-table-${++tableCount}`
  const help = new Map<HTMLElement, HTMLLIElement>()
  for (const [name, control] of [
    ['results', onlyResults],
    ['search', search],
    ['apply', apply],
    ['clear', clear],
    ['find', find]
  ] as const) {
    if (control === onlyResults && !showAnalysisResults) continue
    const item = document.createElement('li')
    item.id = `${helpPrefix}-${name}`
    control.setAttribute('aria-describedby', item.id)
    availability.append(item)
    help.set(control, item)
  }
  root.querySelector('.table-controls')!.after(availability)
  function explain(control: HTMLElement, reason: string | null) {
    const item = help.get(control)
    if (!item) return
    item.textContent = reason ?? ''
    item.hidden = reason === null
    availability.hidden = [...help.values()].every((entry) => entry.hidden)
  }
  const events = new AbortController()
  const options = { signal: events.signal }
  let results: readonly TableResult[] | null = null
  let column: Column = 'Label'
  let descending = false
  let page = 0
  let message = ''
  let renderedRows = ''
  let keepInViewUntil = 0
  let disposed = false
  const engineToken = () => {
    const view = engine.getViewState()
    const { selectedNodeIds, selectedEdgeIds, focusedNodeId, focusedEdgeId } =
      engine.getInteractionState()
    return JSON.stringify([
      engine.snapshot().version,
      view.status === 'current' ? view.snapshot.view : 'stale',
      selectedNodeIds,
      selectedEdgeIds,
      focusedNodeId,
      focusedEdgeId
    ])
  }
  let token = engineToken()
  const exploration = createGraphExploration(engine, {
    subscribe(refresh) {
      const update = () => {
        const nextToken = engineToken()
        if (nextToken === token) return
        token = nextToken
        refresh()
      }
      return engine.onAnyLifecycle((event) => {
        if (
          event.type === 'view:changed' ||
          event.type === 'view:error' ||
          event.type === 'render:after'
        )
          update()
      })
    }
  })
  const sortableHeaders = columns.map((name) => {
    const cell = document.createElement('th')
    cell.scope = 'col'
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = name
    button.addEventListener(
      'click',
      () => {
        descending = column === name && !descending
        column = name
        page = 0
        render()
      },
      options
    )
    cell.append(button)
    header.append(cell)
    return cell
  })
  for (const name of [
    ...(showEndpoints ? ['Source endpoint', 'Target endpoint'] : []),
    'Visibility',
    'Focus',
    'Select'
  ]) {
    const cell = document.createElement('th')
    cell.scope = 'col'
    cell.textContent = name
    header.append(cell)
  }

  function render() {
    if (disposed) return
    const state = exploration.getState()
    const rows = tableRows(
      state,
      onlyResults.checked ? results : null,
      column,
      descending
    )
    const interaction = engine.getInteractionState()
    const selectedNodes = new Set(interaction.selectedNodeIds.map(String))
    const selectedEdges = new Set(interaction.selectedEdgeIds.map(String))
    page = Math.min(page, Math.max(0, Math.ceil(rows.length / rowsPerPage) - 1))
    const from = page * rowsPerPage
    const to = Math.min(from + rowsPerPage, rows.length)
    previous.disabled = page === 0
    next.disabled = to >= rows.length
    onlyResults.disabled = results === null
    search.disabled = onlyResults.checked
    apply.disabled = onlyResults.checked || !search.value.trim()
    clear.disabled = !engine
      .getViewConfiguration()
      .filters.some((filter) => filter.id === nodeFilter)
    find.disabled = state.focus === null || state.stale
    explain(
      onlyResults,
      onlyResults.disabled
        ? 'Analysis results only is unavailable: run an analysis first.'
        : null
    )
    explain(
      search,
      search.disabled
        ? 'Source search is unavailable in analysis-results mode. Uncheck Analysis results only to search source items.'
        : null
    )
    explain(
      apply,
      onlyResults.checked
        ? 'Show search matches is unavailable in analysis-results mode. Uncheck Analysis results only to filter the source graph.'
        : apply.disabled
          ? 'Show search matches is unavailable: enter a source search first.'
          : null
    )
    explain(
      clear,
      clear.disabled
        ? 'Clear table filter is unavailable: no table search filter is applied.'
        : null
    )
    explain(
      find,
      state.stale
        ? 'Find graph focus is unavailable while the graph view is unavailable. Resolve the view error first.'
        : state.focus === null
          ? 'Find graph focus is unavailable: focus an item on the graph or in the table first.'
          : null
    )
    sortableHeaders.forEach((cell, index) => {
      if (columns[index] === column)
        cell.setAttribute('aria-sort', descending ? 'descending' : 'ascending')
      else cell.removeAttribute('aria-sort')
    })
    const counts = onlyResults.checked
      ? `${rows.filter((row) => state.stale || row.reason !== null).length} unavailable. ${state.selectedCount} selected on the graph.`
      : state.announcement
    const text =
      `${from === to ? 0 : from + 1}–${to} of ${rows.length} rows. ${counts} ${message}`.trim()
    if (summary.textContent !== text) summary.textContent = text

    const pageRows = rows.slice(from, to)
    const signature = JSON.stringify([
      state.stale,
      state.focus,
      showEndpoints ? engine.snapshot().version : null,
      pageRows.map((row) => [
        row.target,
        row.label,
        row.reason,
        (row.target.type === 'node' ? selectedNodes : selectedEdges).has(
          String(sourceId(row.target))
        )
      ])
    ])
    if (renderedRows === signature) {
      showActiveButton()
      return
    }
    renderedRows = signature
    const active = document.activeElement as HTMLElement | null
    const activeKey = body.contains(active) ? active?.dataset.action : undefined
    const fragment = document.createDocumentFragment()
    let restored: HTMLButtonElement | undefined
    for (const row of pageRows) {
      const tr = document.createElement('tr')
      const id = sourceId(row.target)
      const focused = sameTarget(row.target, state.focus)
      const selected = (
        row.target.type === 'node' ? selectedNodes : selectedEdges
      ).has(String(id))
      const reason =
        row.reason ?? (state.stale ? 'Graph view unavailable.' : null)
      const edge =
        showEndpoints && row.target.type === 'edge'
          ? engine.store.getEdge(id)
          : undefined
      const values = [
        row.target.type,
        String(id),
        row.label,
        ...(showEndpoints
          ? [edge ? String(edge.source) : '—', edge ? String(edge.target) : '—']
          : []),
        reason ?? 'Visible'
      ]
      for (const value of values) {
        const cell = document.createElement('td')
        cell.textContent = value
        tr.append(cell)
      }
      for (const action of ['Focus', 'Select'] as const) {
        const cell = document.createElement('td')
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = action
        button.setAttribute('aria-label', `${action} ${row.target.type} ${id}`)
        button.setAttribute(
          'aria-pressed',
          String(action === 'Focus' ? focused : selected)
        )
        button.disabled = reason !== null
        button.dataset.action = JSON.stringify([action, row.target.type, id])
        if (activeKey === button.dataset.action && !button.disabled)
          restored = button
        cell.append(button)
        tr.append(cell)
      }
      fragment.append(tr)
    }
    body.replaceChildren(fragment)
    if (activeKey !== undefined)
      (restored ?? (search.disabled ? onlyResults : search)).focus({
        preventScroll: true
      })
    showActiveButton()
  }

  function setTableFilter(enabled: boolean) {
    const filters = engine
      .getViewConfiguration()
      .filters.filter(
        (filter) => filter.id !== nodeFilter && filter.id !== edgeFilter
      )
    if (enabled) {
      filters.push(...createTableSearchFilters(engine, search.value))
    }
    const outcome = engine.setViewFilters(filters)
    error.hidden = outcome.ok
    error.textContent = outcome.ok
      ? ''
      : 'Could not apply the graph filter. Resolve the view error or clear the table filter.'
    render()
  }

  // Texts above the table change with a choice and can move its button away.
  function showActiveButton() {
    const active = document.activeElement
    if (performance.now() < keepInViewUntil && body.contains(active))
      active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  body.addEventListener(
    'click',
    (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        'button'
      )
      if (!button || button.disabled || !button.dataset.action) return
      const [action, type, id] = JSON.parse(button.dataset.action) as [
        'Focus' | 'Select',
        'node' | 'edge',
        GraphId
      ]
      const target: ExplorationTarget =
        type === 'node' ? { type, nodeId: id } : { type, edgeId: id }
      if (action === 'Focus') exploration.focus(target)
      else exploration.select(target)
      keepInViewUntil = performance.now() + 1000
      showActiveButton()
    },
    options
  )
  search.addEventListener(
    'input',
    () => {
      page = 0
      message = ''
      exploration.setQuery(search.value)
    },
    options
  )
  onlyResults.addEventListener(
    'change',
    () => {
      page = 0
      render()
    },
    options
  )
  previous.addEventListener(
    'click',
    () => {
      page--
      render()
      if (previous.disabled) next.focus()
    },
    options
  )
  next.addEventListener(
    'click',
    () => {
      page++
      render()
      if (next.disabled) previous.focus()
    },
    options
  )
  apply.addEventListener('click', () => setTableFilter(true), options)
  clear.addEventListener(
    'click',
    () => {
      setTableFilter(false)
      if (clear.disabled) (search.disabled ? onlyResults : search).focus()
    },
    options
  )
  find.addEventListener(
    'click',
    () => {
      const focus = exploration.getState().focus
      onlyResults.checked = false
      search.value = ''
      exploration.setQuery('')
      const rows = tableRows(exploration.getState(), null, column, descending)
      const index = rows.findIndex((row) => sameTarget(row.target, focus))
      message = index < 0 ? 'Graph focus has no source row.' : ''
      page = Math.max(0, Math.floor(index / rowsPerPage))
      render()
    },
    options
  )
  const unsubscribe = exploration.subscribe(render)
  const offDestroy = engine.onLifecycle('engine:destroyed', dispose)
  function dispose() {
    if (disposed) return
    disposed = true
    offDestroy()
    unsubscribe()
    exploration.destroy()
    events.abort()
    root.remove()
  }
  render()
  return {
    focus: exploration.focus,
    select: exploration.select,
    clearFilter: () => setTableFilter(false),
    setResults(rows: readonly TableResult[] | null) {
      if (disposed || results === rows) return
      results = rows
      const wasChecked = onlyResults.checked
      if (results === null) onlyResults.checked = false
      if (wasChecked) render()
      else {
        onlyResults.disabled = results === null
        explain(
          onlyResults,
          onlyResults.disabled
            ? 'Analysis results only is unavailable: run an analysis first.'
            : null
        )
      }
    },
    dispose
  }
}
