import { networkTheme } from '../../../shared/quick-start.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createObstacleRouter } from '@graphspotlight/layouts'
import {
  createViewport,
  worldToScreen,
  type DisplayDetailMode,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
if (document.documentElement.dataset.storybookEmbed === 'obstacle-routing') {
  const controls = container.previousElementSibling
  if (controls?.classList.contains('demo-header')) container.after(controls)
}

const status = document.querySelector<HTMLOutputElement>('#status')!
const selection = document.querySelector<HTMLParagraphElement>('#selection')!
const initial = [
  { id: 'a', label: 'API', position: { x: 0, y: 0 } },
  { id: 'b', label: 'Database', position: { x: 300, y: 0 } },
  {
    id: 'blocker',
    label: 'Blocker',
    position: { x: 150, y: 0 },
    attributes: {
      'graphora:style': { shape: 'square', radius: 32, fill: '#eab308' }
    }
  },
  { id: 'c', label: 'Worker', position: { x: 0, y: 220 } },
  { id: 'd', label: 'Queue', position: { x: 300, y: 220 } }
]
const fixedPorts = document.querySelector<HTMLInputElement>('#fixed-ports')!
const router = createObstacleRouter({
  portSides: (id) =>
    id === 'ab' && fixedPorts.checked
      ? { source: 'bottom', target: 'bottom' }
      : undefined
})
const renderer = new DemoShellRenderer({
  labels: { mode: 'placement', maxPlacementMs: 50 }
})
const engine = createGraphEngine({
  graph: {
    nodes: initial,
    edges: [
      { id: 'ab', source: 'a', target: 'b', directed: true, label: 'calls' },
      { id: 'ab2', source: 'a', target: 'b', directed: true, label: 'writes' },
      { id: 'aa', source: 'a', target: 'a', directed: true, label: 'retries' },
      {
        id: 'cd',
        source: 'c',
        target: 'd',
        directed: true,
        label: 'dispatches'
      }
    ]
  },
  layout: router,
  renderer,
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight,
    center: { x: 150, y: 80 },
    zoom: Math.min(1.2, container.clientWidth / 500)
  }),
  theme: {
    backgroundColor: networkTheme.backgroundColor,
    node: { ...networkTheme.node, radius: 20 },
    label: networkTheme.label,
    edge: { stroke: '#2563eb', strokeWidth: 3 }
  }
})
let run = 0
let destroyed = false
async function route(): Promise<void> {
  const sequence = ++run
  status.dataset.ready = 'false'
  status.textContent = 'Routing…'
  engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
  try {
    await engine.runLayout({ output: { edgeRoutes: 'required' } })
    if (destroyed || sequence !== run) return
    engine.render()
    const edges = router.getDiagnostics()!.edges
    status.textContent = `${edges.filter((edge) => edge.status === 'routed').length} routed · ${edges.filter((edge) => edge.status === 'reused').length} reused · ${edges.filter((edge) => ['no-path', 'work-limit'].includes(edge.status)).length} fallback`
    status.dataset.ready = 'true'
    expose()
  } catch (error) {
    if (destroyed || sequence !== run) return
    status.textContent = error instanceof Error ? error.message : String(error)
    status.dataset.ready = 'cancelled'
  }
}
function expose() {
  const artifacts = engine.getLayoutArtifacts()
  const points =
    artifacts.edgeRoutes?.find((edge) => edge.key === 'ab')?.points ?? []
  const segment = points
    .slice(1)
    .map((point, index) => [points[index], point])
    .find(
      ([a, b]) =>
        a.y === b.y && Math.min(a.x, b.x) < 150 && Math.max(a.x, b.x) > 150
    )
  window.__GRAPHORA_ROUTING__ = {
    path: points.map((point) => worldToScreen(engine.getViewport(), point)),
    point: worldToScreen(
      engine.getViewport(),
      segment ? { x: 150, y: segment[0].y } : { x: 0, y: 0 }
    ),
    blocker: worldToScreen(
      engine.getViewport(),
      engine.snapshot().nodes.find((node) => node.id === 'blocker')!.position!
    ),
    sourceVersion: engine.snapshot().version,
    zoom: engine.getViewport().zoom,
    labels: renderer.getLabelPlacements()?.placements ?? [],
    statuses: (router.getDiagnostics()?.edges ?? []).map((edge) => ({
      key: edge.key,
      status: edge.status
    }))
  }
}
engine.onLifecycle('render:after', expose)
engine.mount(container)
const disposeInput = attachGraphInput(container, engine, renderer, {
  onDragEnd: () => {
    void route()
  },
  onClick: (pick) => {
    selection.textContent =
      pick?.type === 'edge'
        ? `Selected edge ${String(pick.edgeId)}`
        : pick?.type === 'node'
          ? `Selected node ${String(pick.nodeId)}`
          : 'Selection cleared'
  }
})
fixedPorts.addEventListener('change', () => void route())
document.querySelector('#detail')!.addEventListener('change', (event) => {
  engine.setDisplayDetail({
    mode: (event.target as HTMLSelectElement).value as DisplayDetailMode
  })
})
document.querySelector('#zoom')!.addEventListener('input', (event) => {
  engine.setViewport({ zoom: Number((event.target as HTMLInputElement).value) })
})
document.querySelector('#export')!.addEventListener('click', () => {
  const link = document.querySelector<HTMLAnchorElement>('#download')!
  link.href = renderer.exportImage().dataUrl
  link.hidden = false
  const vector = document.querySelector<HTMLAnchorElement>('#download-svg')!
  const svg = renderer.exportSvg({ includeLabelPlacementBudget: true })
  vector.href = svg.dataUrl
  vector.hidden = false
  const summary = document.querySelector<HTMLElement>('#svg-export-status')!
  const budget = svg.labelPlacementBudget
  summary.hidden = !budget
  summary.textContent = budget
    ? `SVG omitted ${budget.omittedCount} ${budget.omittedCount === 1 ? 'label' : 'labels'} after reaching the placement ${budget.reason} limit.`
    : ''
})
document.querySelector('#move')!.addEventListener('click', () => {
  const points =
    engine.getLayoutArtifacts().edgeRoutes?.find((edge) => edge.key === 'ab')
      ?.points ?? []
  const segment = points
    .slice(1)
    .map((point, index) => [points[index], point])
    .find(
      ([a, b]) =>
        a.y === b.y && Math.min(a.x, b.x) < 150 && Math.max(a.x, b.x) > 150
    )
  engine.store.updateNodePosition('blocker', {
    x: 150,
    y: segment?.[0].y ?? -80
  })
  void route()
})
document.querySelector('#reset')!.addEventListener('click', () => {
  engine.store.updateNodePositions(
    initial.map((node) => ({ id: node.id, position: node.position }))
  )
  void route()
})
document.querySelector('#cancel')!.addEventListener('click', () => {
  router.cancel()
})
window.addEventListener(
  'pagehide',
  () => {
    destroyed = true
    run++
    disposeInput()
    router.dispose()
    engine.destroy()
  },
  { once: true }
)
void document.fonts.ready.then(() => {
  if (!destroyed) engine.render()
})
void route()

declare global {
  interface Window {
    __GRAPHORA_ROUTING__?: {
      path: readonly ScreenPoint[]
      point: ScreenPoint
      blocker: ScreenPoint
      sourceVersion: number
      zoom: number
      labels: readonly import('@graphspotlight/renderer').RenderLabelPlacement[]
      statuses: readonly { key: string; status: string }[]
    }
  }
}
