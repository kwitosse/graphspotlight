import type { GraphId } from '@graphspotlight/core'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { createForceLayout } from '@graphspotlight/layouts'
import {
  attachGraphInput,
  attachGraphResultList,
  type ExplorationTarget
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  fitBounds
} from '@graphspotlight/renderer'

import {
  createPerformanceGraph,
  DEFAULT_PERFORMANCE_FIXTURE_SEED
} from '../../medium-graph/src/fixture'
import {
  buildNeighborhoodView,
  type NeighborhoodDirection,
  type NeighborhoodView
} from './neighborhood'
import './style.css'

/**
 * GAP-I09 (#192) app recipe: a separately laid out, bounded neighborhood view
 * next to a dense main graph. The side view is a second engine fed from a pure
 * projection with original ids. Activation there selects and centers the node
 * in the main graph; it never re-roots the side view or re-runs a layout.
 */

interface NeighborhoodDiagnostics {
  readonly open: boolean
  readonly anchorId: GraphId | null
  readonly activatedId: GraphId | null
  readonly builds: number
  readonly status: 'closed' | 'ready' | 'error'
  readonly view: NeighborhoodView | null
}

declare global {
  interface Window {
    __graphoraNeighborhood?: {
      readonly main: GraphEngine
      side(): GraphEngine | null
      state(): NeighborhoodDiagnostics
    }
  }
}

const $ = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const surface = $<HTMLDivElement>('#graph')
const status = $<HTMLSpanElement>('#status')
const anchorSelect = $<HTMLSelectElement>('#anchor')
const openButton = $<HTMLButtonElement>('#open')
const aside = $<HTMLElement>('#neighborhood')
const title = $<HTMLHeadingElement>('#neighborhood-title')
const summary = $<HTMLParagraphElement>('#summary')
const sideSurface = $<HTMLDivElement>('#side-graph')
const direction = $<HTMLSelectElement>('#direction')
const depth = $<HTMLInputElement>('#depth')
const maxNodes = $<HTMLInputElement>('#max-nodes')
const reanchor = $<HTMLButtonElement>('#reanchor')

let anchorId: GraphId | null = null
let activatedId: GraphId | null = null
let view: NeighborhoodView | null = null
let side: GraphEngine | null = null
let detachSide: (() => void) | null = null
let returnFocus: HTMLElement | null = null
let builds = 0
let viewStatus: NeighborhoodDiagnostics['status'] = 'closed'

async function main(): Promise<void> {
  const query = new URLSearchParams(location.search)
  const nodeCount = Number(query.get('nodes') ?? 1200)
  const fixture = createPerformanceGraph({
    nodeCount,
    edgeCount: Math.round(nodeCount * 1.8),
    seed: DEFAULT_PERFORMANCE_FIXTURE_SEED
  })
  const graph = {
    nodes: fixture.nodes,
    edges: fixture.edges.map((edge) => ({ ...edge, directed: true }))
  }
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 4, strokeWidth: 0.6 },
      edge: { strokeWidth: 0.6 },
      label: { fontSize: 9 }
    },
    interactionStyles: {
      selection: { node: { stroke: '#dc2626', strokeWidth: 4 } },
      focus: { node: { stroke: '#2563eb', strokeWidth: 4 } }
    }
  })
  engine.mount(surface)
  const layout = await createForceLayout({
    iterations: 90,
    linkDistance: 36,
    chargeStrength: -55,
    collisionRadius: 6,
    centerStrength: 0.05,
    seed: 82
  }).run(engine.snapshot())
  engine.applyLayoutResult(layout, { fitToView: { padding: 32 } })

  for (const node of engine.snapshot().nodes) {
    if (!node.label) continue
    const option = document.createElement('option')
    option.value = String(node.id)
    option.textContent = node.label
    anchorSelect.append(option)
  }
  anchorSelect.disabled = false
  openButton.disabled = false
  anchorId = anchorSelect.value
  const resizeObserver = new ResizeObserver(() => {
    engine.resize({ width: surface.clientWidth, height: surface.clientHeight })
    if (side)
      side.resize({
        width: sideSurface.clientWidth,
        height: sideSurface.clientHeight
      })
  })
  resizeObserver.observe(surface)
  resizeObserver.observe(sideSurface)

  attachGraphInput(surface, engine, renderer, {
    onClick(pick) {
      if (pick?.type !== 'node') return
      anchorId = pick.nodeId
      if (
        !Array.from(anchorSelect.options).some(
          (option) => option.value === String(anchorId)
        )
      ) {
        const option = document.createElement('option')
        option.value = String(anchorId)
        option.textContent = String(anchorId)
        anchorSelect.append(option)
      }
      anchorSelect.value = String(anchorId)
      status.textContent = `Anchor: ${anchorSelect.selectedOptions[0]?.textContent}. Open the neighborhood view to inspect it.`
      if (!aside.hidden) rebuild({ fit: true })
    }
  })
  anchorSelect.addEventListener('change', () => {
    anchorId = anchorSelect.value
    if (!aside.hidden) rebuild({ fit: true })
  })

  const results = attachGraphResultList($<HTMLDivElement>('#side-results'), {
    label: 'Neighborhood members',
    onActivate: (target) => activate(target)
  })

  /** Explicit camera action in the main graph; the side view is untouched. */
  function activate(target: ExplorationTarget): void {
    if (target.type !== 'node') return
    const node = engine.store.getNode(target.nodeId)
    if (!node?.position) return
    activatedId = target.nodeId
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: [target.nodeId],
      selectedEdgeIds: []
    })
    engine.setViewport({ center: node.position })
    side?.setInteractionState({
      ...side.getInteractionState(),
      selectedNodeIds: [target.nodeId]
    })
    reanchor.disabled = target.nodeId === anchorId
    status.textContent = `Showing ${node.label || String(node.id)} in the main graph.`
    publish()
  }

  function rebuild(options: { fit: boolean }): void {
    if (anchorId === null) return
    let next: NeighborhoodView | null
    try {
      next = buildNeighborhoodView(engine.snapshot(), anchorId, {
        direction: direction.value as NeighborhoodDirection,
        depth: Number(depth.value),
        maxNodes: Number(maxNodes.value)
      })
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error))
      return
    }
    if (next === null) {
      showError(
        'The anchor is no longer in the source graph. Choose another anchor or close the view.'
      )
      return
    }
    builds++
    view = next
    viewStatus = 'ready'
    aside.dataset.status = 'ready'
    summary.textContent = next.summary
    aside.dataset.truncated = String(next.truncated)
    if (!side) {
      const sideRenderer = new CanvasGraphRenderer()
      side = createGraphEngine({
        graph: next.graph,
        renderer: sideRenderer,
        viewport: createViewport({
          width: sideSurface.clientWidth,
          height: sideSurface.clientHeight
        }),
        theme: {
          backgroundColor: '#ffffff',
          edge: { strokeWidth: 1 },
          label: { fontSize: 10 }
        },
        interactionStyles: {
          selection: { node: { stroke: '#dc2626', strokeWidth: 4 } }
        }
      })
      side.mount(sideSurface)
      detachSide = attachGraphInput(sideSurface, side, sideRenderer, {
        onClick(pick) {
          if (pick?.type === 'node')
            activate({ type: 'node', nodeId: pick.nodeId })
        }
      })
    } else side.loadGraph(next.graph)
    const bounds = side.store.getBounds()
    if (bounds && options.fit)
      side.setViewport(fitBounds(side.getViewport(), bounds, { padding: 36 }))
    // Keep the anchor visible and the neighborhood marked in the main graph.
    engine.setInteractionState({
      ...engine.getInteractionState(),
      focusedNodeId: next.anchorId,
      highlightedNodeIds: next.items.map((item) => item.id)
    })
    results.update({
      status: next.items.length > 1 ? 'ready' : 'empty',
      message:
        next.items.length > 1
          ? `${next.items.length} members. Activate one to show it in the main graph.`
          : 'No neighbors in this direction.',
      rows: next.items.map((item) => ({
        key: String(item.id),
        target: { type: 'node', nodeId: item.id },
        label: item.label,
        description:
          item.side === 'anchor'
            ? 'anchor'
            : `${item.side}, ${item.depth} hop${item.depth === 1 ? '' : 's'}`,
        available: true,
        unavailableReason: null
      }))
    })
    publish()
  }

  function showError(message: string): void {
    viewStatus = 'error'
    aside.dataset.status = 'error'
    summary.textContent = message
    results.update({ status: 'error', message, rows: [] })
    publish()
  }

  function open(): void {
    returnFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : openButton
    aside.hidden = false
    activatedId = null
    reanchor.disabled = true
    rebuild({ fit: true })
    const anchor = anchorId === null ? null : engine.store.getNode(anchorId)
    if (anchor?.position) engine.setViewport({ center: anchor.position })
    title.focus()
  }

  function close(): void {
    if (aside.hidden) return
    aside.hidden = true
    detachSide?.()
    side?.destroy()
    side = null
    detachSide = null
    view = null
    viewStatus = 'closed'
    engine.setInteractionState({
      ...engine.getInteractionState(),
      highlightedNodeIds: []
    })
    publish()
    ;(returnFocus ?? openButton).focus()
  }

  openButton.addEventListener('click', open)
  $('#close').addEventListener('click', close)
  aside.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      close()
    }
  })
  for (const control of [direction, depth, maxNodes])
    control.addEventListener('change', () => rebuild({ fit: true }))
  reanchor.addEventListener('click', () => {
    if (activatedId === null) return
    anchorId = activatedId
    activatedId = null
    reanchor.disabled = true
    rebuild({ fit: true })
    title.focus()
  })
  $('#remove-edge').addEventListener('click', () => {
    const edge = engine
      .snapshot()
      .edges.find(
        (item) => item.source === anchorId || item.target === anchorId
      )
    if (edge) engine.store.removeEdge(edge.id)
  })
  $('#remove-anchor').addEventListener('click', () => {
    if (anchorId !== null) engine.store.removeNode(anchorId)
  })
  // Source changes refresh the open view in place (no camera jump).
  let lastVersion = engine.snapshot().version
  engine.onAny(() => {
    const version = engine.snapshot().version
    if (version === lastVersion) return
    lastVersion = version
    if (!aside.hidden) rebuild({ fit: false })
  })

  function publish(): void {
    surface.dataset.neighborhood = aside.hidden ? 'closed' : viewStatus
    surface.dataset.builds = String(builds)
  }

  window.__graphoraNeighborhood = {
    main: engine,
    side: () => side,
    state: () => ({
      open: !aside.hidden,
      anchorId,
      activatedId,
      builds,
      status: viewStatus,
      view
    })
  }
  publish()
  surface.dataset.ready = 'true'
  status.textContent = `Ready: ${engine.snapshot().nodes.length} nodes. Pick an anchor and open its neighborhood.`
}

void main().catch((error: unknown) => {
  surface.dataset.error = 'true'
  status.textContent =
    error instanceof Error ? error.message : 'Neighborhood view failed.'
  throw error
})
