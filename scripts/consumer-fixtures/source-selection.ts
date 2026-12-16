import * as React from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { type RawGraph } from '@graphspotlight/core'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import type { SelectionState } from '@graphspotlight/interactions'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'
import {
  attachVanillaSourceSelection,
  reconcileReactSourceSelection
} from './recipe.js'

const nodes = [
  { id: 'a', position: { x: -80, y: 0 } },
  { id: 'b', position: { x: 80, y: 0 } }
]
const graph = { nodes, edges: [{ id: 'edge', source: 'a', target: 'b' }] }
const surface = document.querySelector<HTMLDivElement>('#graph')!
const action = document.querySelector<HTMLButtonElement>('#inspect')!
const mode = new URL(location.href).searchParams.get('mode')
const observerError = new Error('source observer failed')
const callbackError = new Error('host selection callback failed')
let engine!: GraphEngine
let reconcile!: (incoming: RawGraph) => unknown
let api: GraphRef | undefined
let selection: SelectionState = { selectedNodeIds: [], selectedEdgeIds: [] }
let events = 0
let failHost = false

function publish(next: SelectionState) {
  selection = next
  events++
  action.disabled = next.selectedEdgeIds.length === 0
}

if (mode === 'vanilla') {
  const renderer = new CanvasGraphRenderer()
  engine = createGraphEngine({ graph, renderer })
  engine.mount(surface)
  reconcile = attachVanillaSourceSelection(
    surface,
    engine,
    renderer,
    (next) => {
      publish(next)
      if (failHost) throw callbackError
    }
  ).reconcile
} else {
  let commit!: (next: SelectionState) => void
  const controlled = mode === 'controlled'
  function Host() {
    const [current, setCurrent] = React.useState(selection)
    commit = (next) => {
      publish(next)
      setCurrent(next)
      if (failHost) throw callbackError
    }
    return React.createElement(Graph, {
      graph,
      selection: controlled ? current : undefined,
      onSelectionChange: commit,
      onReady(ready) {
        api = ready
        engine = ready.getEngine()!
      },
      style: { width: '100%', height: '100%' }
    })
  }
  const root = createRoot(surface)
  flushSync(() => root.render(React.createElement(Host)))
  reconcile = (incoming) =>
    reconcileReactSourceSelection(
      api!,
      incoming,
      controlled
        ? { getSelection: () => selection, commitSelection: commit }
        : undefined
    )
}

function read() {
  const view = engine.viewSnapshot()
  const { selectedEdgeIds, focusedEdgeId } = engine.getInteractionState()
  return {
    selectedEdgeIds,
    focusedEdgeId,
    events,
    action: !action.disabled,
    version: engine.store.getVersion(),
    sourceHasEdge: !!engine.store.getEdge('edge'),
    viewSourceVersion: view.sourceVersion,
    visibleEdges: view.edges.length,
    viewport: engine.getViewport(),
    position: engine.store.getNode('b')?.position,
    reactSelection: api?.getSelection().selectedEdgeIds
  }
}

function removeWithError(throwFromHost: boolean) {
  const release = engine.store.on('graph:batch-applied', () => {
    throw observerError
  })
  let original = false
  failHost = throwFromHost
  try {
    flushSync(() => {
      try {
        reconcile({ nodes, edges: [] })
      } catch (error) {
        original = error === observerError
      }
    })
  } finally {
    release()
    failHost = false
  }
  return { original, state: read() }
}

const fixture = {
  edgePoint: () => worldToScreen(engine.getViewport(), { x: 0, y: 0 }),
  read,
  focus() {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      focusedEdgeId: 'edge'
    })
  },
  filter(enabled: boolean) {
    engine.setViewFilters(
      enabled
        ? [{ id: 'hide', kind: 'edge-filter', predicate: () => false }]
        : []
    )
  },
  reject() {
    try {
      reconcile({ nodes: [nodes[0]], edges: graph.edges })
      return false
    } catch {
      return true
    }
  },
  noChange() {
    reconcile(graph)
  },
  removeWithError
}

declare global {
  interface Window {
    sourceSelection: typeof fixture
  }
}
window.sourceSelection = fixture
