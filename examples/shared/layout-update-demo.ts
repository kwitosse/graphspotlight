import { attachLayoutPreviewDemo } from './layout-preview-demo.js'
import { createNeighborLoader, type RawGraph } from '@graphspotlight/core'
import {
  createLayoutUpdateController,
  type GraphEngine,
  type LayoutUpdateMode
} from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  attachGraphInput,
  createGraphExploration,
  type GraphInputHost
} from '@graphspotlight/interactions'
import { createIncrementalLayout } from '@graphspotlight/layouts'
import { fitBounds, type CanvasGraphRenderer } from '@graphspotlight/renderer'
import { attachLocalInsertionDemo } from './local-insertion-demo.js'

export interface LayoutDemoNode {
  readonly role: string
}
const heldNodeX = 180
export function initialLayoutDemoGraph(): RawGraph<LayoutDemoNode> {
  return {
    nodes: [
      {
        id: 'gateway',
        label: 'Gateway (layout pin; user may drag)',
        position: { x: -heldNodeX, y: -70 },
        attributes: { team: 'edge', tier: 1 },
        data: { role: 'gateway' }
      },
      {
        id: 'database',
        label: 'Database (application-controlled)',
        position: { x: heldNodeX, y: 70 },
        attributes: { team: 'storage', critical: true },
        data: { role: 'database' }
      }
    ],
    edges: [
      {
        id: 'gateway-database',
        source: 'gateway',
        target: 'database',
        directed: true
      }
    ]
  }
}
export const layoutDemoTheme = {
  node: { radius: 23, fill: '#0f766e', strokeWidth: 2 },
  label: { fontSize: 14, maxWidth: 130, maxLines: 2 },
  backgroundColor: '#f8fafc'
}
export const layoutDemoStartingZoom = 0.65
// HTML shell borders are part of their measured body. Keep their widths stable;
// interaction colors still distinguish hover/focus/selection without resizing.
export const layoutDemoInteractionStyles = {
  hover: { node: { strokeWidth: 2 } },
  focus: { node: { strokeWidth: 2 } },
  selection: { node: { strokeWidth: 2 } },
  highlight: { node: { strokeWidth: 2 } },
  drag: { node: { strokeWidth: 2 } }
}
const pages = [
  new URL('./layout-update-page-1.json', import.meta.url),
  new URL('./layout-update-page-2.json', import.meta.url)
]

/** One public-API session for Vanilla and thin React. Fixture fetch is a simulated API. */
export function createLayoutUpdateDemo(
  engine: GraphEngine<LayoutDemoNode>,
  renderer: CanvasGraphRenderer<LayoutDemoNode>,
  elements: {
    surface: HTMLElement
    controls: HTMLElement
    companion: HTMLElement
    status: HTMLElement
    evidence: HTMLElement
  },
  remove: () => void
) {
  const { surface, controls, companion, status, evidence } = elements
  let disposed = false,
    cursor = 0,
    busy = false,
    hidden = false,
    jobs = 0,
    positionCommits = 0
  let loadMessage = 'Choose Gateway, then load its simulated neighbor page.'
  let framedWidth = 0
  let framedZoom = layoutDemoStartingZoom
  function frameStartingScene() {
    const { width, zoom, center } = engine.getViewport()
    // Canvas labels are drawn in screen pixels. Reserve room around both
    // held nodes while the visitor is still using the starting camera.
    const room = width - layoutDemoTheme.label.maxWidth - 14
    if (room <= 0 || width === framedWidth) return
    framedWidth = width
    if (center.x !== 0 || center.y !== 0 || zoom !== framedZoom) return
    framedZoom = Math.min(layoutDemoStartingZoom, room / (2 * heldNodeX))
    if (framedZoom !== zoom) engine.setViewport({ zoom: framedZoom })
  }
  const cleanups: Array<() => void> = []
  const updates = createLayoutUpdateController(engine, {
    fixedNodeIds: ['gateway'],
    controlledNodeIds: ['database', 'monitor'],
    releaseNodeIds: ['cache']
  })
  const exploration = createGraphExploration(engine, {
    nodeText: (node) => node.data?.role ?? '',
    subscribe(refresh) {
      const source = engine.onAny(refresh)
      const view = engine.onAnyLifecycle((event) => {
        if (event.type === 'view:changed' || event.type === 'render:after')
          refresh()
      })
      return () => {
        source()
        view()
      }
    }
  })
  const detachCompanion = attachGraphCompanion(companion, exploration, {
    label: 'Services and connections',
    searchLabel: 'Search service layout'
  })
  // Application ownership is an input policy, not an implicit Engine pin registry.
  const inputHost: GraphInputHost<LayoutDemoNode> = {
    getViewport: () => engine.getViewport(),
    setViewport: (value) => engine.setViewport(value),
    getInteractionState: () => engine.getInteractionState(),
    setInteractionState: (value) => engine.setInteractionState(value),
    canDragNode: (id) =>
      !['database', 'monitor'].includes(String(id)) && engine.canDragNode(id),
    startNodeDragGroup: (options) =>
      engine.startNodeDragGroup({
        ...options,
        selectedNodeIds: options.selectedNodeIds.filter(
          (id) => !['database', 'monitor'].includes(String(id))
        )
      }),
    updateNodePosition: (id, point) => engine.updateNodePosition(id, point),
    store: engine.store,
    acquireMotion: (reason) => engine.acquireMotion(reason)
  }
  const inputSurface = surface.querySelector('canvas')?.parentElement ?? surface
  const previousTabIndex = inputSurface.tabIndex
  inputSurface.tabIndex = 0
  cleanups.push(() => {
    inputSurface.tabIndex = previousTabIndex
  })
  const detachInput = attachGraphInput(inputSurface, inputHost, renderer, {
    onClick(pick) {
      if (pick?.type === 'node')
        exploration.focus({ type: 'node', nodeId: pick.nodeId })
      exploration.refresh()
    }
  })
  const select = document.createElement('select')
  select.setAttribute('aria-label', 'Update policy')
  for (const [value, text] of [
    ['manual', 'Manual: placement only on an explicit request'],
    ['new-nodes', 'Automatic: new unpositioned nodes only'],
    ['local', 'Automatic: new nodes and released Cache neighborhood']
  ]) {
    const option = document.createElement('option')
    option.value = value
    option.textContent = text
    select.append(option)
  }
  const label = document.createElement('label')
  label.textContent = 'Update policy '
  label.append(select)
  controls.append(label)
  const button = (text: string, action: () => void | Promise<void>) => {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = text
    const click = () => {
      Promise.resolve()
        .then(() => {
          if (!disposed) return action()
        })
        .catch((error) => {
          if (!disposed) {
            loadMessage =
              error instanceof Error ? error.message : 'Action failed.'
            render()
          }
        })
    }
    element.addEventListener('click', click)
    controls.append(element)
    cleanups.push(() => element.removeEventListener('click', click))
    return element
  }
  const loader = createNeighborLoader<LayoutDemoNode>({
    store: engine.store,
    maxConcurrent: 1,
    maxStates: 4,
    maxResponseNodes: 4,
    maxResponseEdges: 5,
    async transport(context) {
      if (String(context.nodeId) !== 'gateway' || cursor >= pages.length)
        throw new Error('No simulated neighbor page remains for this anchor.')
      const response = await fetch(pages[cursor], { signal: context.signal })
      if (!response.ok)
        throw new Error(`Fixture request failed (${response.status}).`)
      // A neighbor page is a fragment whose edges may reference existing nodes.
      // The public loader validates its bounded envelope and atomically validates
      // reconciliation against the current source before any mutation. The
      // standalone RawGraph parser would incorrectly require endpoint upserts.
      return (await response.json()) as RawGraph<LayoutDemoNode>
    },
    place: updates.place
  })
  const load = button('Load Gateway neighbors', async () => {
    if (busy || cursor >= pages.length) return
    busy = true
    loadMessage = 'Fetching a static fixture page (simulated API)…'
    render()
    const result = await loader.load('gateway')
    if (disposed) return
    if (result.dataCommitted && result.result?.addedNodeIds.length) cursor++
    busy = false
    loadMessage = `${result.status}; data ${result.dataCommitted ? 'committed' : 'not committed'}${result.phase ? `; ${result.phase}` : ''}.`
    if (result.error !== undefined)
      loadMessage += ` ${result.error instanceof Error ? result.error.message.slice(0, 256) : 'The loader reported a failure.'}`
    render()
  })
  const cancel = button('Cancel load and placement', () => {
    loader.cancel('gateway')
    updates.cancel()
    busy = false
    loadMessage =
      'Cancellation requested; any committed source data is retained.'
    render()
  })
  button('Place unpositioned nodes explicitly', async () => {
    const addedNodeIds = engine
      .snapshot()
      .nodes.filter((node) => node.position === null)
      .map((node) => node.id)
    const result = await updates.request({
      addedNodeIds,
      anchorNodeId: 'gateway'
    }).finished
    if (!disposed) {
      loadMessage = `Explicit placement ${result.status}: ${result.reason}.`
      render()
    }
  })
  button('Arrange all unpinned manually', async () => {
    loader.cancel('gateway')
    updates.cancel()
    const view = engine.viewSnapshot()
    const layout = createIncrementalLayout<LayoutDemoNode>({
      movableNodeKeys: view.nodes
        .filter(
          (node) => !['gateway', 'database', 'monitor'].includes(node.key)
        )
        .map((node) => node.key),
      fixedNodeKeys: ['gateway', 'database', 'monitor'],
      iterations: 48
    })
    try {
      await engine.startLayout(layout, {
        measureNodes: { padding: 8 },
        fitToView: false
      }).finished
    } finally {
      layout.dispose()
    }
    if (!disposed) {
      loadMessage =
        'Explicit manual layout complete; held nodes and camera preserved.'
      render()
    }
  })
  button('Focus new nodes explicitly', () => {
    const keys = new Set(updates.getState().addedNodeIds.map(String))
    const points = engine
      .snapshot()
      .nodes.filter((node) => keys.has(node.key) && node.position)
      .map((node) => node.position!)
    if (!points.length) {
      loadMessage = 'No surviving placed additions to focus.'
      render()
      return
    }
    const minX = Math.min(...points.map((point) => point.x)) - 40,
      maxX = Math.max(...points.map((point) => point.x)) + 40
    const minY = Math.min(...points.map((point) => point.y)) - 40,
      maxY = Math.max(...points.map((point) => point.y)) + 40
    engine.setViewport(
      fitBounds(
        engine.getViewport(),
        { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
        { padding: 40 }
      )
    )
    render()
  })
  const filter = button('Hide additions', () => {
    hidden = !hidden
    engine.setViewFilters(
      hidden
        ? [
            {
              id: 'held-only',
              kind: 'node-filter',
              predicate: (node) =>
                node.key === 'gateway' || node.key === 'database'
            }
          ]
        : []
    )
    filter.textContent = hidden ? 'Show additions' : 'Hide additions'
    render()
  })
  button('Move application-controlled Database', () => {
    engine.store.updateNodePosition('database', { x: 240, y: 120 })
    loadMessage = 'New controlled coordinates win over older placement work.'
    render()
  })
  button('Delete Gateway', () => {
    engine.store.removeNode('gateway')
    loadMessage = 'Gateway removed; an older request cannot recreate it.'
    render()
  })
  button('Unmount demo', () => {
    session.dispose()
    remove()
  })
  const policy = () => {
    updates.setPolicy({
      mode: select.value as LayoutUpdateMode,
      fixedNodeIds: ['gateway'],
      controlledNodeIds: ['database', 'monitor'],
      releaseNodeIds: ['cache'],
      maxHops: 1
    })
    loadMessage =
      'Policy changed explicitly; earlier placement work was invalidated.'
    render()
  }
  select.addEventListener('change', policy)
  cleanups.push(() => select.removeEventListener('change', policy))
  cleanups.push(
    attachLocalInsertionDemo(
      engine,
      renderer,
      updates,
      controls,
      initialLayoutDemoGraph,
      () => {
        loader.cancel('gateway')
        updates.cancel()
        cursor = 0
        busy = false
        hidden = false
        select.value = 'manual'
        filter.textContent = 'Hide additions'
        engine.setViewFilters([])
      },
      (text) => {
        loadMessage = text
        render()
      }
    )
  )
  cleanups.push(attachLayoutPreviewDemo(engine, renderer, controls, surface))
  function render() {
    if (disposed || engine.getDiagnostics().runtime.destroyed) return
    const state = updates.getState(),
      source = engine.snapshot()
    select.value = state.mode
    load.disabled =
      busy || cursor >= pages.length || !engine.store.getNode('gateway')
    cancel.disabled = !busy && !['pending', 'running'].includes(state.status)
    status.textContent = `${loadMessage} Placement ${state.status}${state.reason ? ` (${state.reason})` : ''}. ${state.movedCount} moved; ${state.authoritativeCount} offered positions kept; ${state.hiddenCount} hidden. ${state.outsideCount === null ? 'Outside count not inspected.' : `${state.outsideCount} additions outside the current view; Focus is explicit.`}`
    surface.dataset.policy = state.mode
    surface.dataset.placement = state.status
    surface.dataset.jobs = String(jobs)
    surface.dataset.positionCommits = String(positionCommits)
    surface.dataset.nodePositions = JSON.stringify(
      source.nodes.map((node) => ({ id: node.id, position: node.position }))
    )
    surface.dataset.nodeFields = JSON.stringify(
      source.nodes.map(({ id, key, label, data, attributes, position }) => ({
        id,
        key,
        label,
        data,
        attributes,
        position
      }))
    )
    surface.dataset.camera = JSON.stringify(engine.getViewport())
    surface.dataset.sourceVersion = String(source.version)
    surface.dataset.insertion = JSON.stringify(state.insertion ?? null)
    surface.dataset.measurements = JSON.stringify(engine.getNodeMeasurements())
    surface.dataset.layoutGeometry = JSON.stringify(engine.getLayoutGeometry())
    evidence.textContent = JSON.stringify(
      {
        policyRevision: state.policyRevision,
        sourceVersion: source.version,
        placed: state.movedNodeIds,
        outside: state.outsideCount,
        jobs,
        insertion: state.insertion
      },
      null,
      2
    )
  }
  cleanups.push(
    engine.on('node:positions-updated', () => {
      positionCommits++
      render()
    }),
    updates.subscribe(render),
    engine.onAny(render),
    engine.onAnyLifecycle((event) => {
      if (event.type === 'layout:started') jobs++
      if (event.type === 'render:after') frameStartingScene()
      if (
        event.type === 'render:after' ||
        event.type === 'view:changed' ||
        event.type === 'layout:started'
      )
        render()
    })
  )
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: ['gateway']
  })
  const session = {
    dispose() {
      if (disposed) return
      disposed = true
      loader.dispose()
      updates.dispose()
      for (const cleanup of cleanups.splice(0).reverse()) cleanup()
      detachInput()
      detachCompanion()
      exploration.destroy()
      controls.replaceChildren()
    }
  }
  frameStartingScene()
  render()
  return session
}
