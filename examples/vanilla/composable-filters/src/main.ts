import {
  createGraphEngine,
  createGroupBackgroundLayer,
  createSavedViewHistory,
  createSemanticZoomController,
  installGraphExtension,
  type SemanticZoomController,
  type GraphViewGrouping,
  type GraphViewFilter
} from '@graphspotlight/engine'
import {
  createCircularLayout,
  createIncrementalLayout
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  worldToScreen
} from '@graphspotlight/renderer'

import { observeDemoFit } from '../../../shared/demo-fit'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

interface ServiceData {
  readonly active: boolean
  readonly area: 'frontend' | 'backend'
}

interface DependencyData {
  readonly production: boolean
}

function requiredElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element === null) throw new Error(`Missing example element: ${selector}`)
  return element
}
const container = requiredElement<HTMLDivElement>('#graph')
const status = requiredElement<HTMLOutputElement>('#status')
const activeButton = requiredElement<HTMLButtonElement>('#active')
const frontendButton = requiredElement<HTMLButtonElement>('#frontend')

const activeFilters: readonly GraphViewFilter<ServiceData, DependencyData>[] = [
  {
    id: 'active-services',
    kind: 'node-filter',
    predicate: (node) => node.data?.active === true
  },
  {
    id: 'production-dependencies',
    kind: 'edge-filter',
    predicate: (edge) => edge.data?.production === true
  }
]

const frontendFilters: readonly GraphViewFilter<ServiceData, DependencyData>[] =
  [
    ...activeFilters,
    {
      id: 'frontend-services',
      kind: 'node-filter',
      predicate: (node) => node.data?.area === 'frontend'
    }
  ]

void main()

async function main(): Promise<void> {
  const renderer = new DemoShellRenderer<ServiceData, DependencyData>()
  const workerLayout = createBrowserWorkerForceLayout<
    ServiceData,
    DependencyData
  >({
    iterations: 80,
    seed: 24,
    linkDistance: 110,
    chargeStrength: -180,
    timeoutMs: 30_000
  })
  const engine = createGraphEngine<ServiceData, DependencyData>({
    graph: {
      nodes: [
        {
          id: 'web',
          label: 'Web',
          data: { active: true, area: 'frontend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#0ea5e9' } }
        },
        {
          id: 'docs',
          label: 'Docs',
          data: { active: true, area: 'frontend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#8b5cf6' } }
        },
        {
          id: 'api',
          label: 'API',
          data: { active: true, area: 'backend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#22c55e' } }
        },
        {
          id: 'legacy',
          label: 'Legacy',
          data: { active: false, area: 'backend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#94a3b8' } }
        }
      ],
      edges: [
        {
          id: 'web-api',
          attributes: { relationship: 'call' },
          source: 'web',
          target: 'api',
          data: { production: true }
        },
        {
          id: 'docs-api-message',
          source: 'docs',
          target: 'api',
          attributes: { relationship: 'message' },
          data: { production: true }
        },
        {
          id: 'docs-web',
          source: 'docs',
          target: 'web',
          data: { production: true }
        },
        {
          id: 'docs-api-preview',
          source: 'docs',
          target: 'api',
          data: { production: false }
        },
        {
          id: 'api-legacy',
          source: 'api',
          target: 'legacy',
          data: { production: true }
        }
      ]
    },
    renderer,
    layout: {
      name: 'worker-or-incremental',
      capabilities: { nodeGeometry: 'optional' },
      run: (snapshot, context) =>
        useIncremental
          ? incrementalLayout.run(snapshot, context)
          : workerLayout.run(snapshot, context)
    },
    viewFilters: activeFilters,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 24 },
      edge: { stroke: '#64748b', strokeWidth: 2 },
      label: { fontSize: 13 }
    }
  })

  const incrementalLayout = createIncrementalLayout<
    ServiceData,
    DependencyData
  >()
  let useIncremental = false
  engine.mount(container)
  const groups = [
    { id: 'organization', label: 'Organization' },
    { id: 'platform', label: 'Platform', parentId: 'organization' },
    {
      id: 'frontend',
      label: 'Frontend',
      parentId: 'platform',
      nodeIds: ['web', 'docs']
    }
  ]
  engine.setViewGroups({ groups })
  let semantic: SemanticZoomController | undefined
  const semanticStatus = requiredElement<HTMLOutputElement>('#semantic-status')
  const semanticToggle = requiredElement<HTMLButtonElement>('#semantic-toggle')
  function refreshSemanticUI(): void {
    const state = semantic?.getState()
    container.dataset.semanticMode = state?.mode ?? 'off'
    container.dataset.semanticStatus = state?.status ?? 'off'
    const interaction = engine.getInteractionState()
    container.dataset.sourceSelection = interaction.selectedNodeIds.join(',')
    container.dataset.sourceFocus = String(interaction.focusedNodeId ?? '')
    container.dataset.sourceHighlights =
      interaction.highlightedNodeIds.join(',')
    semanticStatus.value = state
      ? `${state.status}: ${state.mode}; collapsed: ${state.collapsedGroupIds.join(', ') || 'none'}; ${state.manualOverrides.length} manual overrides. Source focus: ${interaction.focusedNodeId ?? 'none'}.`
      : 'Semantic zoom disabled.'
    semanticToggle.textContent = semantic
      ? 'Disable semantic zoom'
      : 'Enable semantic zoom'
  }
  const filterById = new Map(
    frontendFilters.map((filter) => [filter.id, filter])
  )
  const history = createSavedViewHistory(engine, {
    maxEntries: 12,
    maxBookmarks: 3,
    layoutIds: ['worker-force'],
    filterCodecIds: Object.fromEntries(
      frontendFilters.map((filter) => [filter.id, 'demo-filter'])
    ),
    codecs: [
      {
        id: 'demo-filter',
        encode: (filter) => ({ filterId: filter.id }),
        decode: (config, descriptor) => {
          if (
            !config ||
            typeof config !== 'object' ||
            Array.isArray(config) ||
            !('filterId' in config) ||
            config.filterId !== descriptor.id
          )
            throw new Error('Unknown demo filter configuration.')
          const filter = filterById.get(descriptor.id)
          if (!filter) throw new Error('Unknown demo filter ID.')
          return filter
        }
      }
    ]
  })
  const savedEditor =
    document.querySelector<HTMLTextAreaElement>('#saved-view-json')!
  const savedStatus =
    document.querySelector<HTMLOutputElement>('#saved-view-status')!
  const back = document.querySelector<HTMLButtonElement>('#history-back')!
  const forward = document.querySelector<HTMLButtonElement>('#history-forward')!
  const refreshHistory = () => {
    const state = history.getState()
    const focusedControl = document.activeElement
    back.disabled = !state.canBack
    forward.disabled = !state.canForward
    requiredElement('#history-back-help').textContent = state.canBack
      ? 'Back restores the earlier recorded view.'
      : 'Back is unavailable: there is no earlier recorded view.'
    requiredElement('#history-forward-help').textContent = state.canForward
      ? 'Forward restores the later recorded view.'
      : 'Forward is unavailable: there is no later recorded view.'
    if (focusedControl === back && back.disabled && !forward.disabled) {
      forward.focus()
    } else if (
      focusedControl === forward &&
      forward.disabled &&
      !back.disabled
    ) {
      back.focus()
    }
    const frontend = engine
      .getViewConfiguration()
      .filters.some((filter) => filter.id === 'frontend-services')
    activeButton.setAttribute('aria-pressed', String(!frontend))
    frontendButton.setAttribute('aria-pressed', String(frontend))
  }
  const savedAction = (action: () => void) => {
    try {
      action()
      engine.render()
      refreshHistory()
      refreshSemanticUI()
    } catch (error) {
      savedStatus.value = `Saved view rejected: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  renderer.addLayer(
    createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
  )
  const minimap = installGraphExtension(
    engine,
    createMinimapPlugin({
      renderer,
      label: 'Dependency overview',
      width: 142,
      height: 94,
      margin: 12
    }),
    { enabled: false }
  )
  const groupControls = document.createElement('div')
  for (const [title, collapsedGroupIds] of [
    ['Collapse frontend', ['frontend']],
    ['Collapse organization', ['organization']],
    ['Expand groups', []]
  ] as const) {
    const button = document.createElement('button')
    button.textContent = title
    button.addEventListener('click', () => {
      if (semantic) {
        const state = semantic.setManualStates(
          collapsedGroupIds.length
            ? collapsedGroupIds.map((groupId) => ({
                groupId,
                state: 'collapsed' as const
              }))
            : groups.map((group) => ({
                groupId: group.id,
                state: 'expanded' as const
              }))
        )
        if (state.status === 'error') {
          status.value = String(state.error)
          return
        }
      } else {
        const result = engine.setViewGroups({
          groups,
          collapsedGroupIds,
          edgeTypeAttribute: 'relationship'
        } satisfies GraphViewGrouping)
        if (!result.ok) {
          status.value = String(result.error)
          return
        }
      }
      engine.render()
      history.record()
      refreshHistory()
      updateEvidence(title)
    })
    groupControls.append(button)
  }
  container.after(groupControls)
  const arrange = document.createElement('button')
  arrange.textContent = 'Arrange frontend locally (pin Web)'
  arrange.addEventListener('click', () => {
    if (!engine.viewSnapshot().nodes.some((node) => node.key === 'docs')) {
      status.value = 'Expand groups before arranging frontend locally.'
      return
    }
    useIncremental = true
    incrementalLayout.setOptions({
      movableNodeKeys: ['web', 'docs'],
      controlledNodeKeys: ['web'],
      iterations: 48
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 4 }))
    void engine
      .runLayout()
      .then(() => {
        engine.render()
        container.dataset.localLayout = 'complete'
        updateEvidence(
          'Frontend locally arranged; Web and other services pinned'
        )
      })
      .catch((error) => {
        status.value = String(error)
      })
  })
  groupControls.append(arrange)
  const animate = document.createElement('button')
  animate.textContent = 'Animate visible layout'
  let pendingLayout:
    { view: ReturnType<typeof engine.viewSnapshot> } | undefined
  animate.addEventListener('click', () => {
    const view = engine.viewSnapshot()
    // The circular target is fixed for this snapshot.
    if (pendingLayout?.view === view) return
    const target = createCircularLayout({ radius: 160 }).run(view)
    const handle = engine.animateLayoutResult(target, {
      durationMs: 1000,
      fitToView: { padding: 72 }
    })
    const action = { view }
    pendingLayout = action
    void handle.finished
      .then((result) => {
        if (pendingLayout === action && result.status === 'completed') {
          container.dataset.layoutAnimation = 'complete'
          updateEvidence('Animated visible layout')
        }
      })
      .catch((error) => {
        if (pendingLayout === action) status.value = String(error)
      })
      .finally(() => {
        if (pendingLayout === action) pendingLayout = undefined
      })
  })
  groupControls.append(animate)
  const focus = document.createElement('button')
  focus.textContent = 'Animate camera focus'
  focus.addEventListener('click', () => {
    const nodes = engine.viewSnapshot().nodes
    const node = nodes.find((node) => node.key === 'web') ?? nodes[0]
    if (node?.position === null || node === undefined) return
    const handle = engine.animateViewport(
      { center: node.position, zoom: 1.8 },
      { durationMs: 300 }
    )
    void handle.finished
      .then((result) => {
        if (result.status === 'completed')
          container.dataset.cameraAnimation = 'complete'
      })
      .catch((error) => {
        status.value = String(error)
      })
  })
  groupControls.append(focus)
  const overview = document.createElement('button')
  overview.textContent = 'Show overview'
  overview.setAttribute('aria-pressed', 'false')
  overview.addEventListener('click', () => {
    if (minimap.enabled) minimap.disable()
    else minimap.enable()
    overview.setAttribute('aria-pressed', String(minimap.enabled))
    overview.textContent = minimap.enabled ? 'Hide overview' : 'Show overview'
    engine.render()
  })
  groupControls.append(overview)
  engine.onLifecycle('render:after', () => {
    const viewport = engine.getViewport()
    container.dataset.viewportX = String(viewport.center.x)
    container.dataset.viewportY = String(viewport.center.y)
    container.dataset.viewportZoom = String(viewport.zoom)
  })
  await engine.runLayout()
  const stopFit = observeDemoFit(container, engine, () => {
    const bounds = engine.store.getBounds()
    if (!bounds) return null
    return {
      minX: bounds.minX - 44,
      minY: bounds.minY - 44,
      maxX: bounds.maxX + 44,
      maxY: bounds.maxY + 52
    }
  })
  engine.render()
  updateEvidence('All active')
  history.record({ layoutId: 'worker-force' })
  refreshHistory()
  savedStatus.value = 'Initial view recorded. Save JSON or create a bookmark.'
  semanticToggle.addEventListener('click', () =>
    savedAction(() => {
      if (semantic) {
        semantic.dispose()
        semantic = undefined
      } else semantic = createSemanticZoomController(engine, { groups })
      history.record()
      updateEvidence('Semantic zoom policy')
    })
  )
  const zoomTo = (zoom: number) =>
    savedAction(() => {
      engine.setViewport({ zoom })
      if (semantic?.getState().status === 'active') semantic.refresh()
      history.record()
      updateEvidence('Zoom changed')
    })
  requiredElement<HTMLButtonElement>('#semantic-overview').addEventListener(
    'click',
    () => zoomTo(0.3)
  )
  requiredElement<HTMLButtonElement>('#semantic-detail').addEventListener(
    'click',
    () => zoomTo(1)
  )
  requiredElement<HTMLButtonElement>('#semantic-auto').addEventListener(
    'click',
    () =>
      savedAction(() => {
        semantic?.clearManualOverrides()
        history.record()
        updateEvidence('Automatic semantic zoom')
      })
  )
  requiredElement<HTMLButtonElement>('#semantic-resume').addEventListener(
    'click',
    () =>
      savedAction(() => {
        semantic?.resume()
        history.record()
        updateEvidence('Resumed semantic zoom')
      })
  )
  requiredElement<HTMLButtonElement>('#semantic-select').addEventListener(
    'click',
    () =>
      savedAction(() => {
        engine.setInteractionState({
          selectedNodeIds: ['web'],
          focusedNodeId: 'web',
          highlightedNodeIds: ['api']
        })
        history.record()
        updateEvidence('Selected original Web')
      })
  )
  engine.onLifecycle('render:after', () => {
    refreshSemanticUI()
    if (semantic?.getState().status === 'active')
      updateEvidence('Semantic zoom')
  })
  refreshSemanticUI()
  document
    .querySelector<HTMLButtonElement>('#save-view')!
    .addEventListener('click', () =>
      savedAction(() => {
        savedEditor.value = JSON.stringify(history.record(), null, 2)
        savedStatus.value =
          'Saved version 1 view JSON; source data was not included.'
      })
    )
  document
    .querySelector<HTMLButtonElement>('#restore-view')!
    .addEventListener('click', () =>
      savedAction(() => {
        const result = history.restore(savedEditor.value)
        updateEvidence('Restored saved view')
        savedStatus.value = `Restored view; ${result.missingNodeIds.length} missing nodes, ${result.missingEdgeIds.length} missing edges. Layout choice: ${result.layoutId}; no relayout requested.`
      })
    )
  back.addEventListener('click', () =>
    savedAction(() => {
      if (history.back()) {
        updateEvidence('Back')
        savedStatus.value = 'Restored previous exploration view.'
      }
    })
  )
  forward.addEventListener('click', () =>
    savedAction(() => {
      if (history.forward()) {
        updateEvidence('Forward')
        savedStatus.value = 'Restored next exploration view.'
      }
    })
  )
  document
    .querySelector<HTMLButtonElement>('#bookmark-view')!
    .addEventListener('click', () =>
      savedAction(() => {
        history.bookmark('investigation')
        savedStatus.value = 'Bookmarked investigation view.'
      })
    )
  document
    .querySelector<HTMLButtonElement>('#recall-view')!
    .addEventListener('click', () =>
      savedAction(() => {
        history.restoreBookmark('investigation')
        updateEvidence('Bookmark')
        savedStatus.value = 'Restored bookmarked investigation view.'
      })
    )
  document
    .querySelector<HTMLButtonElement>('#zoom-step')!
    .addEventListener('click', () =>
      savedAction(() => {
        engine.setViewport({ zoom: engine.getViewport().zoom * 1.15 })
        history.record({ gestureKey: 'zoom' })
        savedStatus.value = `Zoom gesture: ${history.getState().entries.length} history entries.`
      })
    )
  document
    .querySelector<HTMLButtonElement>('#zoom-end')!
    .addEventListener('click', () => {
      history.endGesture()
      savedStatus.value =
        'Zoom gesture ended; next step starts a new history entry.'
    })
  container.dataset.workerLayout = 'complete'

  activeButton.addEventListener('click', () => {
    applyFilters(activeFilters, 'All active')
  })
  frontendButton.addEventListener('click', () => {
    applyFilters(frontendFilters, 'Frontend only')
  })
  container.addEventListener('click', (event) => {
    const bounds = container.getBoundingClientRect()
    const picked = engine.pick({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top
    })
    if (
      picked?.type === 'edge' &&
      picked.provenance.kind === 'aggregate' &&
      picked.provenance.relationship
    ) {
      const { attribute, value, count, sourceEdgeIds } =
        picked.provenance.relationship
      engine.setInteractionState({ selectedEdgeIds: [picked.edgeId] })
      history.record()
      refreshHistory()
      engine.render()
      status.value = `Picked ${attribute} ${value ?? 'Unclassified'} (${count}): ${sourceEdgeIds.join(', ')}`
      return
    }
    if (picked?.type !== 'node') {
      return
    }
    const sourceIds = picked.provenance.sourceNodeKeys.join(', ')
    engine.setInteractionState({ selectedNodeIds: [picked.nodeId] })
    history.record()
    refreshHistory()
    engine.render()
    status.value = `Picked ${String(picked.nodeId)} from source ${sourceIds}`
    container.dataset.pickedNode = String(picked.nodeId)
    container.dataset.pickedSourceKeys = sourceIds
  })

  window.addEventListener(
    'pagehide',
    () => {
      stopFit()
      workerLayout.dispose()
      incrementalLayout.dispose()
      semantic?.dispose()
      engine.destroy()
    },
    { once: true }
  )

  function applyFilters(
    filters: readonly GraphViewFilter<ServiceData, DependencyData>[],
    label: string
  ): void {
    const result = engine.setViewFilters(filters)
    if (!result.ok) {
      status.value = `Filter failed: ${String(result.error)}`
      return
    }
    engine.render()
    activeButton.setAttribute('aria-pressed', String(filters === activeFilters))
    frontendButton.setAttribute(
      'aria-pressed',
      String(filters === frontendFilters)
    )
    updateEvidence(label)
    history.record()
    refreshHistory()
  }

  function updateEvidence(label: string): void {
    const source = engine.snapshot()
    const view = engine.viewSnapshot()
    container.dataset.sourceCount = String(source.nodes.length)
    container.dataset.visibleCount = String(view.nodes.length)
    container.dataset.visibleNodeIds = view.nodes
      .map((node) => String(node.id))
      .join(',')
    container.dataset.sourceVersion = String(source.version)
    container.dataset.viewVersion = String(view.view?.version ?? 0)
    container.dataset.nodePositions = JSON.stringify(
      view.nodes.map((node) => ({ id: node.id, position: node.position }))
    )
    const group = view.nodes.find((node) =>
      view.provenance.nodes.some(
        (p) => p.kind === 'group' && p.visibleKey === node.key
      )
    )
    if (group?.position) {
      const point = worldToScreen(engine.getViewport(), group.position)
      container.dataset.groupX = String(point.x)
      container.dataset.groupY = String(point.y)
    }
    const web = view.nodes.find((node) => node.id === 'web')
    if (web?.position !== null && web?.position !== undefined) {
      const point = worldToScreen(engine.getViewport(), web.position)
      container.dataset.webX = point.x.toFixed(2)
      container.dataset.webY = point.y.toFixed(2)
    }
    const relationships = view.provenance.edges.flatMap((edge) =>
      edge.kind === 'aggregate' && edge.relationship
        ? [
            `${edge.relationship.value ?? 'Unclassified'} (${edge.relationship.count}): ${edge.relationship.sourceEdgeIds.join(', ')}`
          ]
        : []
    )
    status.value = [
      `${label}: ${view.nodes.length} visible of ${source.nodes.length} source nodes`,
      ...relationships
    ].join(' · ')
  }
}
