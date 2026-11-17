import { createGraphEngine } from '@graphora/engine'
import type { Point } from '@graphora/core'
import {
  createRadialLayout,
  createConcentricLayout,
  createTreeLayout,
  type GraphLayout
} from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  worldToScreen
} from '@graphora/renderer'
import './style.css'

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Missing ${selector}`)
  return element
}
const container = required<HTMLDivElement>('#graph'),
  status = required<HTMLOutputElement>('#status'),
  picked = required<HTMLOutputElement>('#picked'),
  diagnostics = required<HTMLPreElement>('#diagnostics')
const bodies = [
  { id: 'a', width: 140, height: 42, fill: '#2563eb', priority: 10 },
  { id: 'b', width: 86, height: 90, fill: '#0f766e', priority: 10 },
  { id: 'c', width: 170, height: 32, fill: '#9333ea', priority: 5 },
  { id: 'd', width: 64, height: 110, fill: '#c2410c', priority: 5 },
  { id: 'e', width: 108, height: 44, fill: '#be123c', priority: 1 },
  { id: 'x', width: 100, height: 50, fill: '#0369a1', priority: 0 },
  { id: 'y', width: 56, height: 88, fill: '#4d7c0f', priority: 0 },
  { id: 'z', width: 120, height: 36, fill: '#a16207', priority: 0 }
]
let pinned = false
let active = createRadialLayout({ rootId: 'a' }) as
  | ReturnType<typeof createRadialLayout>
  | ReturnType<typeof createConcentricLayout>
  | ReturnType<typeof createTreeLayout>
const layout: GraphLayout = {
  name: 'structural-layout-demo',
  capabilities: {
    nodeGeometry: 'optional',
    edgeRoutes: false,
    labelPlacements: false
  },
  run(snapshot, context) {
    return active.run(snapshot, context)
  }
}
const renderer = new CanvasGraphRenderer()
const edges = [
  { id: 'ab', source: 'a', target: 'b' },
  { id: 'ac', source: 'a', target: 'c' },
  { id: 'bd', source: 'b', target: 'd' },
  { id: 'da', source: 'd', target: 'a' },
  { id: 'ce', source: 'c', target: 'e' },
  { id: 'xy', source: 'x', target: 'y' }
]
function fixtureGraph(
  kind: 'cyclic' | 'forest',
  positions: ReadonlyMap<string, Point | null> = new Map()
) {
  return {
    nodes: bodies.map((body) => ({
      id: body.id,
      label: body.id,
      ...(positions.get(body.id) ? { position: positions.get(body.id)! } : {}),
      attributes: {
        priority: body.priority,
        [GRAPHORA_STYLE_ATTRIBUTE]: { fill: body.fill, strokeWidth: 0 }
      }
    })),
    edges: kind === 'forest' ? edges.filter((edge) => edge.id !== 'da') : edges
  }
}
let sourceFixture: 'cyclic' | 'forest' = 'cyclic'
const engine = createGraphEngine({
  renderer,
  layout,
  graph: fixtureGraph('cyclic'),
  theme: {
    label: { visible: false },
    edge: { stroke: '#94a3b8', strokeWidth: 1 }
  }
})
engine.mount(container)
engine.updateNodeMeasurements(
  bodies.map(({ id, width, height }) => ({ id, width, height }))
)
type Mode =
  | 'radial'
  | 'focus'
  | 'concentric'
  | 'metric'
  | 'tree-tb'
  | 'tree-lr'
  | 'reroot'
  | 'spanning'
let mode: Mode = 'radial'
let generation = 0
function snapshotGeometry(): void {
  const view = engine.getViewport(),
    nodes = engine.viewSnapshot().nodes
  container.dataset.boxes = JSON.stringify(
    nodes.map((node) => {
      const body = bodies.find((body) => body.id === node.id)!
      return {
        id: node.id,
        x: node.position!.x,
        y: node.position!.y,
        screen: worldToScreen(view, node.position!),
        width: body.width * view.zoom,
        height: body.height * view.zoom,
        fill: body.fill
      }
    })
  )
}
async function run(next: Mode): Promise<void> {
  const current = ++generation
  mode = next
  container.dataset.ready = 'false'
  const pins = pinned ? { controlledNodeKeys: ['a'] } : {}
  const wantedFixture =
    next === 'tree-tb' || next === 'tree-lr' || next === 'reroot'
      ? 'forest'
      : 'cyclic'
  if (sourceFixture !== wantedFixture) {
    const positions = new Map(
      engine.snapshot().nodes.map((node) => [node.key, node.position])
    )
    engine.loadGraph(fixtureGraph(wantedFixture, positions))
    sourceFixture = wantedFixture
    engine.updateNodeMeasurements(
      bodies.map(({ id, width, height }) => ({ id, width, height }))
    )
  }
  active =
    next === 'tree-tb' ||
    next === 'tree-lr' ||
    next === 'reroot' ||
    next === 'spanning'
      ? createTreeLayout({
          mode: next === 'spanning' ? 'spanning' : 'strict',
          rootIds: next === 'reroot' ? ['d'] : ['a'],
          traversal: next === 'reroot' ? 'undirected' : 'outgoing',
          direction: next === 'tree-lr' ? 'LR' : 'TB',
          ...pins
        })
      : next === 'radial'
        ? createRadialLayout({ rootId: 'a', ...pins })
        : next === 'focus'
          ? createRadialLayout({ rootId: 'c', traversal: 'outgoing', ...pins })
          : next === 'metric'
            ? createConcentricLayout({
                metric: (node) => Number(node.attributes.priority),
                ...pins
              })
            : createConcentricLayout(pins)
  try {
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
    const applied = await engine.runLayout({ fitToView: { padding: 48 } })
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    if (current !== generation) return
    const report = active.getDiagnostics()!
    const unreachable =
        'unreachableNodeKeys' in report ? report.unreachableNodeKeys : [],
      references = 'referenceEdgeKeys' in report ? report.referenceEdgeKeys : []
    diagnostics.textContent = JSON.stringify(report, null, 2)
    status.value = `${active.name}: ${report.components.length} components; fixture ${sourceFixture}; unreachable ${unreachable.join(', ') || 'none'}; reference edges ${references.join(', ') || 'none'}; ${report.fixedNodeKeys.length} pinned nodes. Positions only.`
    status.dataset.report = JSON.stringify({
      name: active.name,
      ...report,
      unreachableNodeKeys: unreachable,
      referenceEdgeKeys: references,
      sourceFixture,
      sourceEdgeCount: engine.snapshot().edges.length,
      hasRoutes: applied?.result.edgeRoutes !== undefined,
      hasLabelPlacements: applied?.result.labelPlacements !== undefined
    })
    snapshotGeometry()
    container.dataset.ready = 'true'
  } catch (error) {
    if (current !== generation) return
    status.value = error instanceof Error ? error.message : String(error)
    status.dataset.error = 'true'
    container.dataset.ready = 'error'
  }
}
for (const name of [
  'radial',
  'focus',
  'concentric',
  'metric',
  'tree-tb',
  'tree-lr',
  'reroot',
  'spanning'
] as const)
  required<HTMLButtonElement>('#' + name).addEventListener(
    'click',
    () => void run(name)
  )
required<HTMLButtonElement>('#pin').addEventListener('click', () => {
  pinned = !pinned
  required('#pin').textContent = pinned
    ? 'Release a'
    : 'Pin a at its current position'
  void run(mode)
})
container.addEventListener('click', (event) => {
  const box = container.getBoundingClientRect(),
    pick = engine.pick({
      x: event.clientX - box.left,
      y: event.clientY - box.top
    })
  picked.value =
    pick?.type === 'node' ? `Node ${String(pick.nodeId)}` : 'Canvas'
  picked.dataset.node = pick?.type === 'node' ? String(pick.nodeId) : ''
})
window.addEventListener('pagehide', () => engine.destroy(), { once: true })
void run('radial')
