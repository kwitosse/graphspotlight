import { createGraphEngine } from '@graphora/engine'
import {
  attachGraphInput,
  createGraphExploration,
  attachGraphCompanion
} from '@graphora/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'
import './style.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const companion = document.querySelector<HTMLElement>('#companion')!
const renderer = new CanvasGraphRenderer<{ team: string }>()
const engine = createGraphEngine({
  graph: {
    nodes: [
      {
        id: 'web',
        label: 'Web',
        position: { x: -100, y: 0 },
        data: { team: 'frontend' }
      },
      {
        id: 'api',
        label: 'API',
        position: { x: 100, y: 0 },
        data: { team: 'backend' }
      },
      {
        id: 'docs',
        label: 'Docs',
        position: { x: 0, y: 130 },
        data: { team: 'frontend' }
      }
    ],
    edges: [
      {
        id: 'calls',
        source: 'web',
        target: 'api',
        label: 'Calls API',
        directed: true
      },
      {
        id: 'links',
        source: 'docs',
        target: 'web',
        label: 'Links to Web',
        directed: true
      }
    ]
  },
  renderer,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    center: { x: 0, y: 50 },
    zoom: 1
  }),
  theme: {
    backgroundColor: '#f8fafc',
    node: { radius: 24, fill: '#0f766e' },
    label: { fontSize: 15 }
  }
})
engine.mount(surface)
const exploration = createGraphExploration(engine, {
  nodeText: (node) => node.data?.team ?? '',
  subscribe(refresh) {
    const lifecycle = engine.onAnyLifecycle((event) => {
      if (
        event.type === 'render:after' ||
        event.type === 'view:changed' ||
        event.type === 'view:error'
      )
        refresh()
    })
    const source = engine.onAny(refresh)
    return () => {
      lifecycle()
      source()
    }
  }
})
let detachCompanion = attachGraphCompanion(companion, exploration)
const detachInput = attachGraphInput(surface, engine, renderer, {
  onClick(pick) {
    if (pick?.type === 'node')
      exploration.focus({ type: 'node', nodeId: pick.nodeId })
    if (pick?.type === 'edge')
      exploration.focus({ type: 'edge', edgeId: pick.edgeId })
    exploration.refresh()
  }
})
let filtered = false
document.querySelector('#reorder')!.addEventListener('click', () => {
  const source = engine.snapshot()
  engine.loadGraph({
    nodes: [...source.nodes]
      .reverse()
      .map((node) => ({ ...node, position: node.position ?? undefined })),
    edges: [...source.edges].reverse()
  })
})
const filterButton = document.querySelector<HTMLButtonElement>('#filter')!
filterButton.addEventListener('click', () => {
  filtered = !filtered
  engine.setViewFilters(
    filtered
      ? [
          {
            id: 'team',
            kind: 'node-filter',
            predicate: (node) => node.data?.team !== 'backend'
          }
        ]
      : []
  )
  filterButton.setAttribute('aria-pressed', String(filtered))
})
document
  .querySelector('#remove')!
  .addEventListener('click', () => engine.store.removeNode('api'))
document.querySelector('#remount')!.addEventListener('click', () => {
  detachCompanion()
  detachCompanion = attachGraphCompanion(companion, exploration)
})
window.addEventListener(
  'pagehide',
  () => {
    detachInput()
    detachCompanion()
    exploration.destroy()
    engine.destroy()
  },
  { once: true }
)
