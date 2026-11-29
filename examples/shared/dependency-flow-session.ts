import {
  createNeighborLoader,
  type GraphId,
  type RawGraph,
  type NeighborLoadState
} from '@graphspotlight/core'
import {
  createGroupBackgroundLayer,
  createSemanticZoomController,
  createSavedViewHistory,
  installGraphExtension,
  type GraphEngine,
  type GraphAnimationHandle,
  type SavedView,
  type GraphViewGroup
} from '@graphspotlight/engine'
import { createIncrementalLayout } from '@graphspotlight/layouts'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import {
  createGraphExploration,
  attachGraphCompanion,
  attachGraphResultList
} from '@graphspotlight/interactions'
import {
  createHtmlNodeLayer,
  fitBounds,
  type CanvasGraphRenderer
} from '@graphspotlight/renderer'
import {
  investigateGraph,
  projectGraphInvestigation,
  type GraphInvestigationResult
} from '@graphspotlight/analytics'
import type { FlowNode, FlowEdge } from './dependency-flow-data.js'
import { waitForAnimationFrame } from './abortable-frame.js'

export interface DependencyFlowSlots {
  readonly guidance: HTMLElement
  readonly controls: HTMLElement
  readonly source: HTMLElement
  readonly results: HTMLElement
  readonly minimap: HTMLElement
  readonly evidence: HTMLElement
}
export interface DependencyFlowSession {
  dispose(): void
}
interface ApiCatalog {
  readonly pages: Readonly<
    Record<
      string,
      readonly {
        readonly graph: RawGraph<FlowNode, FlowEdge>
        readonly nextCursor: number | null
      }[]
    >
  >
}
const fixtureApi = new URL('./dependency-api.json', import.meta.url).href
const body = Object.freeze({ width: 184, height: 112 })
const cardMinZoom = 0.5
/** Team tone for the card accent bar and the Canvas fallback body. */
const teamPalette: Readonly<Record<string, string>> = {
  Experience: '#2563eb',
  Platform: '#7c3aed',
  Commerce: '#0f766e',
  Data: '#b45309'
}
const abortError = () =>
  new DOMException('Dependency operation aborted.', 'AbortError')

/** Example application orchestration only: every graph operation uses a public library API. */
export function createDependencyFlowSession(
  engine: GraphEngine<FlowNode, FlowEdge>,
  renderer: CanvasGraphRenderer<FlowNode, FlowEdge>,
  slots: DependencyFlowSlots,
  onDispose?: () => void
): DependencyFlowSession {
  let disposed = false,
    queued = false,
    grouped = false
  let message =
    'Search a loaded source service, select it and load a simulated API page.'
  let phase = 'idle'
  let animation: GraphAnimationHandle | null = null
  let pendingLoad: Promise<NeighborLoadState> | null = null
  let lastLoad: NeighborLoadState | null = null
  let analysis: GraphInvestigationResult | null = null
  let bookmark: SavedView | null = null
  const cleanups: Array<() => void> = []
  const guide = slots.guidance.ownerDocument.createElement('details')
  guide.className = 'dependency-guide'
  const summary = slots.guidance.ownerDocument.createElement('summary')
  summary.textContent = 'Journey guide'
  const nextAction = slots.guidance.ownerDocument.createElement('p')
  nextAction.className = 'dependency-next-action'
  const steps = slots.guidance.ownerDocument.createElement('ol')
  for (const text of [
    'Search API gateway in source exploration. Focus and select the result; its connections describe the loaded source graph.',
    'Load next neighbor page adds services from the simulated API. Choose each newly loaded service to explore further; Mark exact dependency cycles lists the original connections in a cycle.',
    'Group by teams, then Semantic overview to see team relationships. Hidden services remain searchable in the source list; Semantic detail makes their focus controls available again.',
    'Inspect a service card or focus a source result for details. Save investigation view, explore another detail, then Restore investigation view to return to the saved camera, groups and selection.'
  ]) {
    const item = slots.guidance.ownerDocument.createElement('li')
    item.textContent = text
    steps.append(item)
  }
  guide.append(summary, steps)
  slots.guidance.append(nextAction, guide)
  // The native disclosure owns its open state; graph refresh never resets it.
  cleanups.push(() => {
    guide.remove()
    nextAction.remove()
  })
  const measurementOwner = {}
  const notes = new Map<string, string>()
  const cursors = new Map<string, number | null>()
  const candidateCursors = new Map<number, number | null>()
  const incremental = createIncrementalLayout<FlowNode, FlowEdge>()
  const semantic = createSemanticZoomController(engine, {
    groups: [],
    overviewBelow: 0.5,
    detailAbove: 0.8
  })
  semantic.suspend()
  const history = createSavedViewHistory(engine, {
    maxEntries: 20,
    maxBookmarks: 3,
    layoutIds: ['incremental']
  })
  const schedule = () => {
    if (disposed || queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      if (!disposed) refresh()
    })
  }
  const exploration = createGraphExploration(engine, {
    nodeText: (node) => `${node.data?.team ?? ''} ${notes.get(node.key) ?? ''}`,
    subscribe(callback) {
      const source = engine.onAny(callback)
      const lifecycle = engine.onAnyLifecycle((event) => {
        if (event.type === 'render:after' || event.type === 'view:changed')
          callback()
      })
      return () => {
        lifecycle()
        source()
      }
    }
  })
  cleanups.push(
    attachGraphCompanion(slots.source, exploration, {
      label: 'All loaded source services and connections',
      searchLabel: 'Search source services and connections'
    })
  )
  const resultList = attachGraphResultList(slots.results, {
    label: 'Dependency cycle results',
    onActivate(target) {
      exploration.focus(target)
      exploration.select(target)
      schedule()
    }
  })
  cleanups.push(() => resultList.dispose())
  const reserveMeasurements = (ids: readonly GraphId[]) => {
    const known = new Set(
      engine.getNodeMeasurements().map((entry) => String(entry.id))
    )
    const missing = ids.filter((id) => !known.has(String(id)))
    if (missing.length)
      engine.updateNodeMeasurements(
        missing.map((id) => ({ id, ...body })),
        { owner: measurementOwner }
      )
  }
  reserveMeasurements(engine.snapshot().nodes.map((node) => node.id))
  const cardLayer = renderer.addLayer(
    createHtmlNodeLayer({
      id: 'dependency-rich-nodes',
      measurements: engine,
      minZoom: cardMinZoom,
      maxMounted: 12,
      maxCardSize: body,
      estimatedSize: body,
      shouldRender: (node) => engine.store.getNode(node.id) !== undefined,
      mountCard(content, context) {
        const doc = content.ownerDocument
        const card = doc.createElement('article')
        card.className = 'graphora-node-card dependency-card'
        const eyebrow = doc.createElement('small')
        eyebrow.className = 'graphora-node-card__eyebrow'
        const team = doc.createElement('span')
        eyebrow.append(team)
        const name = doc.createElement('strong')
        name.className = 'graphora-node-card__title'
        const meta = doc.createElement('span')
        meta.className = 'graphora-node-card__meta'
        const row = doc.createElement('div')
        row.className = 'graphora-node-card__row'
        const input = doc.createElement('input')
        input.type = 'text'
        input.className = 'graphora-node-card__note'
        input.placeholder = 'Add note…'
        input.setAttribute(
          'aria-label',
          `Private note for ${context.node.label ?? context.node.id}`
        )
        input.value = notes.get(context.node.key) ?? ''
        const button = doc.createElement('button')
        button.type = 'button'
        button.className = 'graphora-node-card__button'
        button.textContent = 'Inspect'
        let current = context
        const update = (next: typeof context) => {
          current = next
          const label = next.node.label ?? String(next.node.id)
          const teamName = next.node.data?.team ?? 'Service'
          name.textContent = label
          name.title = label
          team.textContent = teamName
          card.style.setProperty(
            '--card-tone',
            teamPalette[teamName] ?? '#475569'
          )
          const connections = next.snapshot.edges.filter(
            (edge) =>
              edge.sourceKey === next.node.key ||
              edge.targetKey === next.node.key
          ).length
          meta.textContent =
            connections === 1
              ? '1 loaded connection'
              : `${connections} loaded connections`
          button.setAttribute('aria-label', `Inspect ${label}`)
        }
        const inspect = () => {
          exploration.focus({ type: 'node', nodeId: current.node.id })
          exploration.select({ type: 'node', nodeId: current.node.id })
          schedule()
        }
        const note = () => {
          notes.set(current.node.key, input.value)
        }
        button.addEventListener('click', inspect)
        input.addEventListener('input', note)
        context.onCleanup(() => {
          button.removeEventListener('click', inspect)
          input.removeEventListener('input', note)
        })
        update(context)
        row.append(input, button)
        card.append(eyebrow, name, meta, row)
        content.append(card)
        return { update }
      }
    })
  )
  cleanups.push(() => cardLayer.dispose())
  const backgrounds = renderer.addLayer(
    createGroupBackgroundLayer({
      id: 'dependency-team-backgrounds',
      snapshot: () => engine.viewSnapshot(),
      padding: 20
    })
  )
  cleanups.push(() => backgrounds.dispose())
  const minimap = installGraphExtension(
    engine,
    createMinimapPlugin({
      renderer,
      container: slots.minimap,
      label: 'Dependency overview',
      width: 200,
      height: 130
    })
  )
  cleanups.push(() => minimap.dispose())

  const controls = slots.controls.ownerDocument.createElement('div')
  controls.className = 'dependency-controls'
  const label = slots.controls.ownerDocument.createElement('label')
  label.textContent = 'Load source service '
  const rootSelect = slots.controls.ownerDocument.createElement('select')
  rootSelect.setAttribute('aria-label', 'Load source service')
  label.append(rootSelect)
  controls.append(label)
  const buttons = new Map<string, HTMLButtonElement>()
  const command = (
    id: string,
    title: string,
    action: () => void | Promise<unknown>
  ) => {
    const button = slots.controls.ownerDocument.createElement('button')
    button.type = 'button'
    button.id = id
    button.textContent = title
    const listener = () => {
      try {
        if (disposed) return
        status.setAttribute('role', 'status')
        void Promise.resolve(action()).catch(report)
      } catch (error) {
        report(error)
      }
    }
    button.addEventListener('click', listener)
    cleanups.push(() => button.removeEventListener('click', listener))
    buttons.set(id, button)
    controls.append(button)
  }
  slots.controls.append(controls)
  cleanups.push(() => controls.remove())
  const status = slots.controls.ownerDocument.createElement('p')
  status.id = 'journey-status'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  slots.controls.append(status)
  cleanups.push(() => status.remove())
  const availability = slots.controls.ownerDocument.createElement('p')
  availability.className = 'dependency-availability'
  slots.controls.append(availability)
  cleanups.push(() => availability.remove())
  const disabledHints = new Map<string, HTMLElement>()
  for (const id of [
    'load-neighbors',
    'cancel-loading',
    'retry-loading',
    'restore-view',
    'history-back'
  ]) {
    const hint = slots.controls.ownerDocument.createElement('span')
    hint.id = `${id}-reason`
    availability.append(hint)
    disabledHints.set(id, hint)
  }
  const explainDisabled = (id: string, reason: string) => {
    const button = buttons.get(id)!
    const hint = disabledHints.get(id)!
    hint.hidden = !button.disabled
    hint.textContent = reason
    if (button.disabled) button.setAttribute('aria-describedby', hint.id)
    else button.removeAttribute('aria-describedby')
  }
  const report = (error: unknown) => {
    if (!disposed) {
      phase = 'error'
      message = error instanceof Error ? error.message : String(error)
      status.setAttribute('role', 'alert')
      schedule()
    }
  }
  const guard = () => {
    if (disposed) throw abortError()
  }
  async function settle() {
    if (pendingLoad) await pendingLoad
    if (animation) await animation.finished
    guard()
  }
  function groups(): readonly GraphViewGroup[] {
    const teams = new Map<string, GraphId[]>()
    for (const node of engine.snapshot().nodes) {
      const team = node.data?.team ?? 'Other'
      teams.set(team, [...(teams.get(team) ?? []), node.id])
    }
    return [
      { id: 'organization', label: 'Dependency organization' },
      ...[...teams].map(([team, nodeIds]) => ({
        id: `team:${team}`,
        label: team,
        parentId: 'organization',
        nodeIds
      }))
    ]
  }
  const updateGroups = () => {
    const next = groups()
    const state = semantic.setGroups(
      next,
      next
        .filter((group) => group.parentId !== undefined)
        .map((group) => group.id)
    )
    if (state.status === 'error') throw state.error
  }
  const loader = createNeighborLoader<FlowNode, FlowEdge>({
    store: engine.store,
    maxConcurrent: 1,
    maxStates: 20,
    maxResponseNodes: 8,
    maxResponseEdges: 12,
    async transport(context) {
      const cursor = cursors.get(String(context.nodeId)) ?? 0
      const url = new URL(fixtureApi, document.baseURI)
      url.searchParams.set('node', String(context.nodeId))
      url.searchParams.set('cursor', String(cursor))
      const response = await fetch(url, {
        signal: context.signal,
        cache: 'no-store'
      })
      if (!response.ok) throw new Error(`Simulated API HTTP ${response.status}`)
      const catalog = (await response.json()) as ApiCatalog
      if (context.signal.aborted || disposed) throw abortError()
      const page = catalog.pages[String(context.nodeId)]?.[cursor] ?? {
        graph: { nodes: [], edges: [] },
        nextCursor: null
      }
      candidateCursors.set(context.requestId, page.nextCursor)
      return page.graph
    },
    async place(context) {
      if (!context.isCurrent() || context.signal.aborted || disposed)
        throw abortError()
      reserveMeasurements(context.addedNodeIds)
      phase = 'arranging'
      message =
        'Arranging only the new services; previous coordinates remain fixed.'
      schedule()
      await waitForAnimationFrame(context.signal)
      if (!context.isCurrent() || context.signal.aborted || disposed)
        throw abortError()
      const snapshot = engine.viewSnapshot()
      const added = new Set(context.addedNodeIds.map(String))
      incremental.setOptions({
        movableNodeKeys: [...added],
        fixedNodeKeys: snapshot.nodes
          .filter((node) => !added.has(node.key))
          .map((node) => node.key),
        iterations: 48,
        linkDistance: 260,
        collisionRadius: 70,
        stabilityStrength: 0.3
      })
      const geometry = engine.createLayoutGeometry({ padding: 8 })
      engine.setLayoutGeometry(geometry)
      const result = await incremental.run(snapshot, { geometry })
      if (!context.isCurrent() || context.signal.aborted || disposed)
        throw abortError()
      phase = 'animating'
      message = 'Animating measured local placement.'
      const handle = engine.animateLayoutResult(result, {
        durationMs: 320,
        fitToView: { padding: 54 }
      })
      animation = handle
      const cancel = () => handle.cancel()
      context.signal.addEventListener('abort', cancel, { once: true })
      schedule()
      try {
        const terminal = await handle.finished
        if (terminal.status !== 'completed' && !context.signal.aborted)
          throw new Error(
            'Local placement was interrupted; committed data remains available.'
          )
      } finally {
        context.signal.removeEventListener('abort', cancel)
        if (animation === handle) animation = null
      }
    }
  })
  async function load(retry = false) {
    guard()
    if (pendingLoad) return pendingLoad
    if (
      engine
        .viewSnapshot()
        .provenance.nodes.some((node) => node.kind === 'group')
    )
      throw new Error(
        'Return to detail before loading and locally placing source services.'
      )
    const id = retry && lastLoad ? String(lastLoad.nodeId) : rootSelect.value
    if (cursors.get(id) === null) {
      message = 'No more simulated API pages for this service.'
      schedule()
      return
    }
    phase = 'loading'
    message = `Fetching simulated API page for ${id}.`
    status.setAttribute('role', 'status')
    schedule()
    const pending = (retry ? loader.retry(id) : loader.load(id))
      .then((state) => {
        if (disposed) return state
        lastLoad = state
        if (state.dataCommitted && candidateCursors.has(state.requestId))
          cursors.set(id, candidateCursors.get(state.requestId)!)
        candidateCursors.delete(state.requestId)
        phase = state.status
        message =
          state.status === 'success'
            ? `Loaded page for ${id}; ${state.result?.addedNodeIds.length ?? 0} services added, canonical positions committed.`
            : `${state.status}: ${state.reason ?? state.phase ?? ''}. Data committed: ${state.dataCommitted}.${state.error instanceof Error ? ` ${state.error.message}` : ''}`
        if (state.status === 'error') status.setAttribute('role', 'alert')
        if (state.status === 'success') {
          if (grouped) updateGroups()
          history.record({ layoutId: 'incremental' })
        }
        return state
      })
      .finally(() => {
        if (pendingLoad === pending) pendingLoad = null
        schedule()
      })
    pendingLoad = pending
    return pending
  }
  command('load-neighbors', 'Load next neighbor page', load)
  command('retry-loading', 'Retry uncommitted request', () => load(true))
  command('cancel-loading', 'Cancel current loading', () => {
    if (pendingLoad) {
      for (const node of engine.snapshot().nodes) loader.cancel(node.id)
    }
  })
  command('edit-source', 'Change selected source while loading', () => {
    const node = engine.store.getNode(rootSelect.value)
    if (node)
      engine.store.updateNodeData(node.id, {
        team: `${node.data?.team ?? 'Other'} updated`
      })
  })
  command('mark-cycles', 'Mark exact dependency cycles', async () => {
    await settle()
    analysis = investigateGraph(engine.snapshot(), engine.viewSnapshot(), {
      kind: 'cycles',
      scope: 'source'
    })
    message = analysis.message
    schedule()
  })
  command('group-teams', 'Group by teams', async () => {
    await settle()
    grouped = true
    updateGroups()
    history.record({ layoutId: 'incremental' })
    message = 'Team grouping active; source results remain available.'
    schedule()
  })
  command('zoom-overview', 'Semantic overview', async () => {
    await settle()
    engine.setViewport({ zoom: 0.35 })
    if (grouped) semantic.refresh()
    history.record({ layoutId: 'incremental' })
    message =
      'Overview hides detail, retaining all source text in the companion.'
    schedule()
  })
  command('zoom-detail', 'Semantic detail', async () => {
    await settle()
    engine.setViewport({ zoom: 1 })
    if (grouped) semantic.refresh()
    history.record({ layoutId: 'incremental' })
    schedule()
  })
  command('save-view', 'Save investigation view', async () => {
    await settle()
    bookmark = history.bookmark('investigation', { layoutId: 'incremental' })
    history.record({ layoutId: 'incremental' })
    message =
      'Saved canonical view; source data and DOM metrics are not serialized.'
    schedule()
  })
  command('history-back', 'Back in view history', async () => {
    await settle()
    semantic.suspend()
    history.back()
    message =
      'Previous canonical view restored. Automatic semantic updates are suspended.'
    schedule()
  })
  command('restore-view', 'Restore investigation view', async () => {
    await settle()
    semantic.suspend()
    history.restoreBookmark('investigation')
    message =
      'Saved camera, grouping and selection restored. Resume automatic semantics explicitly.'
    schedule()
  })
  command('resume-semantic', 'Resume automatic semantic zoom', () => {
    if (grouped) {
      updateGroups()
      semantic.resume()
      message = 'Automatic semantic zoom resumed.'
      schedule()
    }
  })
  command('dispose-session', 'Dispose journey session', () => {
    session.dispose()
    onDispose?.()
  })
  const choose = () => {
    exploration.focus({ type: 'node', nodeId: rootSelect.value })
    schedule()
  }
  rootSelect.addEventListener('change', choose)
  cleanups.push(() => rootSelect.removeEventListener('change', choose))
  function refresh() {
    if (disposed) return
    const source = engine.snapshot(),
      view = engine.viewSnapshot(),
      interaction = engine.getInteractionState()
    const projection = analysis
      ? projectGraphInvestigation(analysis, source, view)
      : null
    const nodes = projection?.highlightedNodeIds ?? [],
      edges = projection?.highlightedEdgeIds ?? []
    if (
      JSON.stringify([
        interaction.highlightedNodeIds,
        interaction.highlightedEdgeIds
      ]) !== JSON.stringify([nodes, edges])
    )
      engine.setInteractionState({
        ...interaction,
        highlightedNodeIds: nodes,
        highlightedEdgeIds: edges
      })
    resultList.update(
      projection ?? {
        status: 'idle',
        message:
          'Cycle results will appear here, independently from selection.',
        rows: []
      }
    )
    const wanted = source.nodes.map((node) => String(node.id)),
      previous = rootSelect.value
    if (
      JSON.stringify(
        Array.from(rootSelect.options).map((option) => option.value)
      ) !== JSON.stringify(wanted)
    ) {
      rootSelect.replaceChildren(
        ...source.nodes.map((node) => {
          const option = rootSelect.ownerDocument.createElement('option')
          option.value = String(node.id)
          option.textContent = node.label ?? String(node.id)
          return option
        })
      )
      rootSelect.value = wanted.includes(previous)
        ? previous
        : wanted.includes('gateway')
          ? 'gateway'
          : (wanted[0] ?? '')
    }
    if (
      interaction.focusedNodeId !== null &&
      engine.store.getNode(interaction.focusedNodeId)
    )
      rootSelect.value = String(interaction.focusedNodeId)
    const loadButton = buttons.get('load-neighbors')!
    const cancelButton = buttons.get('cancel-loading')!
    const retryButton = buttons.get('retry-loading')!
    const focusedControl = slots.controls.ownerDocument.activeElement
    const loading = pendingLoad !== null
    loadButton.disabled = loading
    cancelButton.disabled = !loading
    retryButton.disabled =
      loading ||
      lastLoad?.dataCommitted === true ||
      (lastLoad?.status !== 'error' && lastLoad?.status !== 'cancelled')
    buttons.get('restore-view')!.disabled = bookmark === null
    buttons.get('history-back')!.disabled = !history.getState().canBack
    explainDisabled(
      'load-neighbors',
      'Load: wait for the current neighbor request to finish or cancel it.'
    )
    explainDisabled('cancel-loading', 'Cancel: no neighbor request is running.')
    explainDisabled(
      'retry-loading',
      pendingLoad !== null
        ? 'Retry: wait for the current neighbor request to finish or cancel it.'
        : lastLoad?.dataCommitted === true
          ? 'Retry: this result already committed source data; use Load next neighbor page to continue.'
          : 'Retry: first a neighbor request must fail or be cancelled before committing source data.'
    )
    explainDisabled(
      'restore-view',
      'Restore: use Save investigation view first.'
    )
    explainDisabled(
      'history-back',
      'Back: no earlier view checkpoint is available.'
    )
    if (
      loading &&
      (focusedControl === loadButton || focusedControl === retryButton)
    ) {
      cancelButton.focus()
    } else if (!loading && focusedControl === cancelButton) {
      const nextControl = retryButton.disabled ? loadButton : retryButton
      nextControl.focus()
    }
    const suggestion = pendingLoad
      ? 'Wait for the neighbor page and local placement, or Cancel current loading.'
      : lastLoad?.status === 'error' && !lastLoad.dataCommitted
        ? 'Retry uncommitted request to fetch the same page; your existing graph and view are retained.'
        : bookmark
          ? 'Explore Semantic detail, then Restore investigation view to return to your saved camera, groups and selection.'
          : view.provenance.nodes.some((node) => node.kind === 'group')
            ? 'Search a hidden service in the source list, or use Semantic detail to inspect it. Save investigation view to keep this overview.'
            : grouped
              ? 'Use Semantic overview to see team relationships, then Semantic detail to inspect individual services.'
              : analysis
                ? 'Read the exact source connections in Dependency cycle results, then Group by teams to compare the overview.'
                : source.nodes.length > 2
                  ? 'Choose a loaded service and Load next neighbor page to follow its connections; Mark exact dependency cycles when ready.'
                  : 'Search API gateway in source exploration, focus and select it, then Load next neighbor page.'
    if (nextAction.textContent !== suggestion)
      nextAction.textContent = suggestion
    if (status.textContent !== message) status.textContent = message
    slots.evidence.dataset.state = JSON.stringify({
      phase,
      sourceVersion: source.version,
      sourceNodeIds: source.nodes.map((node) => node.id),
      sourcePositions: source.nodes.map((node) => ({
        id: node.id,
        position: node.position
      })),
      visibleNodeIds: view.nodes.map((node) => node.id),
      visibleEdgeIds: view.edges.map((edge) => edge.id),
      selectedNodeIds: interaction.selectedNodeIds,
      selectedEdgeIds: interaction.selectedEdgeIds,
      focusedNodeId: interaction.focusedNodeId,
      viewport: engine.getViewport(),
      groups: engine.getViewConfiguration().grouping ?? null,
      semantic: semantic.getState(),
      analysis: projection
        ? {
            status: projection.status,
            edgeIds: analysis!.edgeIds,
            highlightedEdgeIds: edges
          }
        : null,
      lastLoad: lastLoad
        ? {
            status: lastLoad.status,
            reason: lastLoad.reason,
            dataCommitted: lastLoad.dataCommitted,
            phase: lastLoad.phase
          }
        : null,
      cursors: [...cursors],
      history: history.getState(),
      bookmark,
      measurements: engine.getNodeMeasurements(),
      disposed: false
    })
    slots.evidence.textContent = `${source.nodes.length} loaded services · ${view.nodes.length} visible nodes · ${phase}`
  }
  const unsubscribe = engine.onAny(schedule),
    lifecycle = engine.onAnyLifecycle((event) => {
      if (event.type === 'render:after' || event.type === 'view:changed')
        schedule()
    })
  cleanups.push(unsubscribe, lifecycle)
  engine.setDisplayDetail({ mode: 'auto', nodeMinZoom: 0.3 })
  // A mounted card already shows the service name as its title. The Canvas
  // label stays only where the Canvas body is the visible fallback (below the
  // card zoom threshold), so names are never shown twice.
  let cardsShown = engine.getViewport().zoom >= cardMinZoom
  engine.setStyleRules({
    nodes: [
      {
        id: 'dependency-team-colors',
        appearance: (node) => ({
          node: { fill: teamPalette[node.data?.team ?? ''] ?? '#475569' }
        })
      },
      {
        id: 'dependency-card-titles',
        when: (node) =>
          cardsShown && engine.store.getNode(node.id) !== undefined,
        // Transparent instead of hidden: label visibility is layout geometry,
        // and toggling it would interrupt a running local placement.
        appearance: {
          label: {
            fill: 'rgba(0, 0, 0, 0)',
            backgroundFill: 'rgba(0, 0, 0, 0)'
          }
        }
      }
    ]
  })
  cleanups.push(
    engine.onLifecycle('render:after', () => {
      const shown = engine.getViewport().zoom >= cardMinZoom
      if (shown === cardsShown) return
      cardsShown = shown
      queueMicrotask(() => {
        if (!disposed) engine.refreshStyles()
      })
    })
  )
  const bounds = engine.snapshot().bounds
  if (bounds) {
    const frame = () =>
      engine.setViewport(
        fitBounds(
          engine.getViewport(),
          {
            minX: bounds.minX - body.width / 2,
            maxX: bounds.maxX + body.width / 2,
            minY: bounds.minY - body.height / 2,
            maxY: bounds.maxY + body.height / 2,
            width: bounds.width + body.width,
            height: bounds.height + body.height
          },
          { padding: 28 }
        )
      )
    const version = engine.store.getVersion()
    let startingView = frame()
    cleanups.push(
      engine.onLifecycle('render:after', () => {
        const view = engine.getViewport()
        if (
          (view.width === startingView.width &&
            view.height === startingView.height) ||
          view.width <= 56 ||
          view.height <= 56 ||
          view.zoom !== startingView.zoom ||
          view.center.x !== startingView.center.x ||
          view.center.y !== startingView.center.y ||
          engine.store.getVersion() !== version
        )
          return
        startingView = frame()
      })
    )
  }
  history.record({ layoutId: 'incremental' })
  const session: DependencyFlowSession = {
    dispose() {
      if (disposed) return
      disposed = true
      loader.dispose()
      animation?.cancel()
      animation = null
      incremental.dispose()
      semantic.dispose()
      for (const cleanup of cleanups.reverse()) cleanup()
      cleanups.length = 0
      exploration.destroy()
      engine.clearNodeMeasurements(undefined, { owner: measurementOwner })
      candidateCursors.clear()
      cursors.clear()
      notes.clear()
      analysis = null
      bookmark = null
      lastLoad = null
      slots.evidence.dataset.state = JSON.stringify({ disposed: true })
      slots.evidence.textContent = 'Journey session disposed.'
    }
  }
  const destroy = engine.onLifecycle('engine:destroyed', () =>
    session.dispose()
  )
  cleanups.push(destroy)
  refresh()
  return session
}
