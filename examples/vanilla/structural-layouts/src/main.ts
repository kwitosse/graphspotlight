import { networkTheme, diagramOutline } from '../../../shared/quick-start.js'
import { createGraphEngine } from '@graphspotlight/engine'
import type { Point } from '@graphspotlight/core'
import {
  createRadialLayout,
  createConcentricLayout,
  createTreeLayout,
  createConstrainedDagLayout,
  DagConstraintError,
  type GraphLayout
} from '@graphspotlight/layouts'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  worldToScreen
} from '@graphspotlight/renderer'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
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
  { id: 'a', width: 140, height: 42, fill: '#8db6ff', priority: 10 },
  { id: 'b', width: 86, height: 90, fill: '#8db6ff', priority: 10 },
  { id: 'c', width: 170, height: 32, fill: '#abc8ff', priority: 5 },
  { id: 'd', width: 64, height: 110, fill: '#abc8ff', priority: 5 },
  { id: 'e', width: 108, height: 44, fill: '#ceddff', priority: 1 },
  { id: 'x', width: 100, height: 50, fill: '#ceddff', priority: 0 },
  { id: 'y', width: 56, height: 88, fill: '#ceddff', priority: 0 },
  { id: 'z', width: 120, height: 36, fill: '#ceddff', priority: 0 }
]
let pinned = false
let override: GraphLayout | null = null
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
    return (override ?? active).run(snapshot, context)
  }
}
const renderer = new DemoShellRenderer({ labels: { minZoom: 0 } })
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
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: body.fill,
          stroke: diagramOutline,
          strokeWidth: 2
        }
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
  theme: networkTheme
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
  override = null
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
async function runDag(conflict: boolean): Promise<void> {
  const current = ++generation
  if (pinned) {
    status.value =
      'Constrained DAG does not support coordinate pins. Release a before changing to this layout.'
    status.dataset.error = 'true'
    diagnostics.textContent = JSON.stringify(
      { kind: 'unsupported', nodeKeys: ['a'], edgeKeys: [] },
      null,
      2
    )
    container.dataset.ready = 'error'
    return
  }
  container.dataset.ready = 'false'
  // The staged workflow replaces the cyclic fixture explicitly; no edge is
  // silently removed by the adapter to manufacture a DAG.
  engine.loadGraph(fixtureGraph('forest'))
  sourceFixture = 'forest'
  engine.updateNodeMeasurements(
    bodies.map(({ id, width, height }) => ({ id, width, height }))
  )
  const dag = createConstrainedDagLayout({
    direction: 'LR',
    rankSpacing: 60,
    constraints: {
      roots: ['a', 'x'],
      sinks: ['d', 'e', 'y'],
      layers: [
        { nodeId: 'b', layer: conflict ? 0 : 1 },
        { nodeId: 'c', layer: 1 },
        { nodeId: 'd', layer: 3 },
        { nodeId: 'e', layer: 3 },
        { nodeId: 'y', layer: 3 },
        { nodeId: 'z', layer: 2 }
      ],
      order: [{ before: 'c', after: 'b' }]
    }
  })
  // Reuse the engine's existing layout ownership and stale-result application.
  override = dag
  try {
    engine.setLayoutGeometry(
      engine.createLayoutGeometry({
        padding: { left: 12, right: 24, top: 8, bottom: 16 }
      })
    )
    const applied = await engine.runLayout({ fitToView: { padding: 48 } })
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    if (current !== generation) return
    const report = dag.getDiagnostics()!
    diagnostics.textContent = JSON.stringify(report, null, 2)
    status.value =
      'Constrained DAG: exact stages 0–3, measured bodies, c before b. Positions only; no crossing optimization.'
    status.dataset.report = JSON.stringify({
      name: dag.name,
      ...report,
      sourceEdgeCount: engine.snapshot().edges.length,
      hasRoutes: applied?.result.edgeRoutes !== undefined
    })
    delete status.dataset.error
    snapshotGeometry()
    container.dataset.ready = 'true'
  } catch (error) {
    if (current !== generation) return
    status.value = error instanceof Error ? error.message : String(error)
    diagnostics.textContent = JSON.stringify(
      error instanceof DagConstraintError
        ? {
            kind: error.kind,
            nodeKeys: error.nodeKeys,
            edgeKeys: error.edgeKeys
          }
        : { error: String(error) },
      null,
      2
    )
    status.dataset.error = 'true'
    container.dataset.ready = 'error'
  } finally {
    // Keep subsequent original mode controls on their original diagnostic type.
    if (current === generation) override = null
  }
}
required('#dag').addEventListener('click', () => void runDag(false))
required('#dag-conflict').addEventListener('click', () => void runDag(true))
required('#export').addEventListener('click', () => {
  const before = engine.getViewport()
  const image = renderer.exportImage({
    scope: 'graph',
    pixelRatio: 2,
    padding: 24
  })
  const output = required<HTMLImageElement>('#exported')
  output.src = image.dataUrl
  output.dataset.cameraUnchanged = String(
    JSON.stringify(before) === JSON.stringify(engine.getViewport())
  )
  output.dataset.width = String(image.width)
  output.dataset.height = String(image.height)
})
void run('radial')
