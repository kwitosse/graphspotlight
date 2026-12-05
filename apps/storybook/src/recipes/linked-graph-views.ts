import type { GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  type ViewportState
} from '@graphspotlight/renderer'

type ViewId = 'overview' | 'review'
type Camera = Pick<ViewportState, 'center' | 'zoom'>
type Selection = {
  readonly selectedNodeIds: readonly GraphId[]
  readonly selectedEdgeIds: readonly GraphId[]
}

const viewIds = ['overview', 'review'] as const
const graph = {
  nodes: [
    { id: 'intake', label: 'Intake', position: { x: -82, y: -28 } },
    { id: 'review', label: 'Review', position: { x: 0, y: -39 } },
    { id: 'publish', label: 'Publish', position: { x: 82, y: -20 } },
    { id: 'archive', label: 'Archive', position: { x: 39, y: 49 } }
  ],
  edges: [
    // Node and edge IDs have separate namespaces. This edge shares Archive's ID.
    { id: 'archive', source: 'intake', target: 'review', directed: true },
    {
      id: 'review-publish',
      source: 'review',
      target: 'publish',
      directed: true
    },
    {
      id: 'review-archive',
      source: 'review',
      target: 'archive',
      directed: true
    }
  ]
}
const initialCameras: Record<ViewId, Camera> = {
  overview: { center: { x: 0, y: 0 }, zoom: 1 },
  review: { center: { x: 0, y: 0 }, zoom: 0.9 }
}
const emptySelection: Selection = { selectedNodeIds: [], selectedEdgeIds: [] }
const peer = (id: ViewId): ViewId => (id === 'overview' ? 'review' : 'overview')
const sameIds = (a: readonly GraphId[], b: readonly GraphId[]) =>
  a.length === b.length && a.every((id, index) => id === b[index])

function openView(surface: HTMLElement, camera: Camera) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      ...camera,
      width: surface.clientWidth,
      height: surface.clientHeight,
      minZoom: 0.5,
      maxZoom: 2
    }),
    theme: { node: { fill: '#b5ded3', radius: 15 }, edge: { strokeWidth: 2 } }
  })
  engine.mount(surface)
  return {
    engine,
    renderer,
    surface,
    cameraIntents: 0,
    selectionIntents: 0,
    cameraCopies: 0,
    selectionCopies: 0
  }
}

export interface LinkedGraphViewsReadout {
  readonly linkCameras: boolean
  readonly linkSelection: boolean
  readonly filterReview: boolean
  readonly hiddenSelection: Record<ViewId, Selection>
  readonly views: Record<ViewId, ReturnType<typeof viewReadout>>
}

function viewReadout(view: ReturnType<typeof openView>) {
  const { width, height, center, zoom } = view.engine.getViewport()
  const { selectedNodeIds, selectedEdgeIds } = view.engine.getInteractionState()
  const { nodes, edges } = view.engine.viewSnapshot()
  return {
    size: { width, height },
    camera: { center, zoom },
    selectedNodeIds,
    selectedEdgeIds,
    nodes: nodes.map(({ id, label }) => ({ id, label })),
    edgeIds: edges.map(({ id }) => id),
    cameraIntents: view.cameraIntents,
    selectionIntents: view.selectionIntents,
    cameraCopies: view.cameraCopies,
    selectionCopies: view.selectionCopies
  }
}

/** Mount two normal Canvas views of the same graph in independently sized elements. */
export function mountLinkedGraphViews(
  surfaces: Record<ViewId, HTMLElement>,
  publish: (state: LinkedGraphViewsReadout) => void = () => {}
) {
  const views = {
    overview: openView(surfaces.overview, initialCameras.overview),
    review: openView(surfaces.review, initialCameras.review)
  }
  let linkCameras = false
  let linkSelection = false
  let filterReview = true
  let cameraLeader: ViewId = 'overview'
  let lastSelection = emptySelection

  function visibleSelection(id: ViewId, selection: Selection): Selection {
    const { nodes, edges } = views[id].engine.viewSnapshot()
    return {
      selectedNodeIds: selection.selectedNodeIds.filter((key) =>
        nodes.some((node) => node.id === key)
      ),
      selectedEdgeIds: selection.selectedEdgeIds.filter((key) =>
        edges.some((edge) => edge.id === key)
      )
    }
  }

  function report() {
    function hidden(id: ViewId) {
      if (!linkSelection) return emptySelection
      const visible = visibleSelection(id, lastSelection)
      return {
        selectedNodeIds: lastSelection.selectedNodeIds.filter(
          (nodeId) => !visible.selectedNodeIds.includes(nodeId)
        ),
        selectedEdgeIds: lastSelection.selectedEdgeIds.filter(
          (edgeId) => !visible.selectedEdgeIds.includes(edgeId)
        )
      }
    }
    publish({
      linkCameras,
      linkSelection,
      filterReview,
      hiddenSelection: {
        overview: hidden('overview'),
        review: hidden('review')
      },
      views: {
        overview: viewReadout(views.overview),
        review: viewReadout(views.review)
      }
    })
  }

  // Only the input callbacks publish user intent. Programmatic writes to
  // the other engine never enter those callbacks or copy its dimensions.
  function copyCamera(from: ViewId) {
    const { center, zoom } = views[from].engine.getViewport()
    const target = views[peer(from)]
    const current = target.engine.getViewport()
    if (
      current.zoom === zoom &&
      current.center.x === center.x &&
      current.center.y === center.y
    )
      return
    target.cameraCopies++
    target.engine.setViewport({ center, zoom })
  }

  function cameraChanged(id: ViewId) {
    cameraLeader = id
    views[id].cameraIntents++
    if (linkCameras) copyCamera(id)
    report()
  }

  function writeSelection(id: ViewId, selection: Selection, copied = false) {
    const view = views[id]
    const current = view.engine.getInteractionState()
    const visible = visibleSelection(id, selection)
    if (
      sameIds(current.selectedNodeIds, visible.selectedNodeIds) &&
      sameIds(current.selectedEdgeIds, visible.selectedEdgeIds)
    )
      return
    if (copied) view.selectionCopies++
    view.engine.setInteractionState({ ...current, ...visible })
  }

  function selectionChanged(id: ViewId, selection: Selection) {
    views[id].selectionIntents++
    lastSelection = visibleSelection(id, selection)
    writeSelection(id, lastSelection)
    if (linkSelection) writeSelection(peer(id), lastSelection, true)
    report()
  }

  function setReviewFilter(enabled: boolean) {
    filterReview = enabled
    const engine = views.review.engine
    const selected = engine.getInteractionState()
    engine.setViewFilters(
      enabled
        ? [
            {
              id: 'hide-archive',
              kind: 'node-filter',
              predicate: ({ id }) => id !== 'archive'
            }
          ]
        : []
    )
    writeSelection('review', linkSelection ? lastSelection : selected)
    report()
  }

  const cleanups = viewIds.flatMap((id) => {
    const { engine, renderer, surface } = views[id]
    return [
      attachGraphInput(surface, engine, renderer, {
        policy: { drag: false, touchOwnership: 'page' },
        cursorFeedback: true,
        onViewportChange: () => cameraChanged(id),
        onSelectionChange: (selection) => selectionChanged(id, selection)
      }),
      // Observe each viewport after native container resizes without treating
      // a resize or a render as navigation intent.
      engine.onLifecycle('render:after', report)
    ]
  })
  setReviewFilter(true)

  return {
    setCameraLink(enabled: boolean) {
      linkCameras = enabled
      if (enabled) copyCamera(cameraLeader)
      report()
    },
    setSelectionLink(enabled: boolean) {
      linkSelection = enabled
      // Reapply the last user intent to both views, including choices made
      // while unlinked. A filtered view may only be showing part of it.
      if (enabled)
        for (const id of viewIds) writeSelection(id, lastSelection, true)
      report()
    },
    setReviewFilter,
    pan(id: ViewId, direction: -1 | 1) {
      const engine = views[id].engine
      const { center, zoom } = engine.getViewport()
      engine.setViewport({
        center: { x: center.x + (direction * 40) / zoom, y: center.y }
      })
      cameraChanged(id)
    },
    zoom(id: ViewId, factor: number) {
      const engine = views[id].engine
      engine.setViewport({ zoom: engine.getViewport().zoom * factor })
      cameraChanged(id)
    },
    selectNode(id: ViewId, nodeId: GraphId | null) {
      if (
        nodeId !== null &&
        !views[id].engine.viewSnapshot().nodes.some(({ id }) => id === nodeId)
      )
        return
      selectionChanged(id, {
        selectedNodeIds: nodeId === null ? [] : [nodeId],
        selectedEdgeIds: []
      })
    },
    reset() {
      linkCameras = false
      linkSelection = false
      cameraLeader = 'overview'
      lastSelection = emptySelection
      for (const id of viewIds) {
        views[id].engine.setViewport(initialCameras[id])
        writeSelection(id, emptySelection)
      }
      setReviewFilter(true)
    },
    destroy() {
      for (const cleanup of cleanups) cleanup()
      for (const id of viewIds) views[id].engine.destroy()
    }
  }
}
