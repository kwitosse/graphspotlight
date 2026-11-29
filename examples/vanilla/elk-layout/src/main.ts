import { createGraphEngine } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  createElkLayout,
  createElkWorkerEngine,
  preflightElkLayout,
  type ElkLayoutEdgeRouting,
  type ElkLayoutEngine
} from '@graphspotlight/layout-elk'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphspotlight/renderer'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#layout-status')!
const elkButton = document.querySelector<HTMLButtonElement>('#run-elk')!
const dagreButton = document.querySelector<HTMLButtonElement>('#run-dagre')!
const routing = document.querySelector<HTMLSelectElement>('#routing')!
const pinButton = document.querySelector<HTMLButtonElement>('#check-pin')!
const metric = (id: string) => document.querySelector<HTMLElement>(id)!

type Stage = 'source' | 'build' | 'check' | 'release'
const fills: Record<Stage, string> = {
  source: '#0f766e',
  build: '#2563eb',
  check: '#7c3aed',
  release: '#d97706'
}
const stages: readonly [string, string, Stage, number][] = [
  ['repo', 'Repository', 'source', 30],
  ['deps', 'Dependency cache', 'source', 22],
  ['compile', 'Compile', 'build', 26],
  ['bundle', 'Bundle', 'build', 20],
  ['types', 'Type check', 'check', 18],
  ['unit', 'Unit tests', 'check', 22],
  ['e2e', 'Browser tests', 'check', 28],
  ['lint', 'Lint', 'check', 16],
  ['docs', 'API docs', 'build', 18],
  ['sign', 'Sign artifacts', 'release', 24],
  ['stage', 'Staging deploy', 'release', 30],
  ['prod', 'Production', 'release', 36]
]
const flows: readonly [string, string][] = [
  ['repo', 'compile'],
  ['deps', 'compile'],
  ['repo', 'lint'],
  ['repo', 'docs'],
  ['compile', 'bundle'],
  ['compile', 'types'],
  ['compile', 'unit'],
  ['bundle', 'e2e'],
  ['bundle', 'sign'],
  ['types', 'sign'],
  ['unit', 'sign'],
  ['e2e', 'stage'],
  ['lint', 'stage'],
  ['sign', 'stage'],
  ['docs', 'prod'],
  ['stage', 'prod'],
  ['e2e', 'e2e']
]

const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph: {
    nodes: stages.map(([id, label, stage, radius]) => ({
      id,
      label,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'rounded-rect',
          radius,
          fill: fills[stage]
        }
      }
    })),
    edges: flows.map(([source, target]) => ({
      id: `${source}->${target}`,
      source,
      target,
      directed: true
    }))
  },
  renderer,
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: { node: { strokeWidth: 2 }, edge: { strokeWidth: 2 } }
})
engine.mount(container)

// ELK runs in a module Worker. The app owns the Worker and the elkjs licence
// choice; @graphspotlight/layout-elk only speaks plain ELK JSON to it.
let startedAt = performance.now()
const worker = new Worker(new URL('./elk.worker.ts', import.meta.url), {
  type: 'module'
})
const remote = createElkWorkerEngine(worker)
let firstResponse = true
const measuredElk: ElkLayoutEngine = {
  async layout(graph) {
    const requestBytes = new TextEncoder().encode(JSON.stringify(graph)).length
    const sent = performance.now()
    const result = await remote.layout(graph)
    const elapsed = performance.now() - sent
    const responseBytes = new TextEncoder().encode(
      JSON.stringify(result)
    ).length
    if (firstResponse) {
      firstResponse = false
      metric('#metric-start').textContent = ms(performance.now() - startedAt)
    }
    metric('#metric-elk').textContent = ms(elapsed)
    metric('#metric-payload').textContent =
      `${kb(requestBytes)} / ${kb(responseBytes)}`
    return result
  }
}

const dagre = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 80,
  nodeSpacing: 36
})

function elkLayout() {
  return createElkLayout({
    elk: measuredElk,
    direction: 'LR',
    rankSpacing: 80,
    nodeSpacing: 36,
    edgeSpacing: 14,
    edgeRouting: routing.value as ElkLayoutEdgeRouting
  })
}

function setBusy(busy: boolean): void {
  for (const control of [elkButton, dagreButton, routing, pinButton])
    control.disabled = busy
}

function setActive(name: 'elk' | 'dagre'): void {
  elkButton.setAttribute('aria-pressed', String(name === 'elk'))
  dagreButton.setAttribute('aria-pressed', String(name === 'dagre'))
}

async function runElk(): Promise<void> {
  setBusy(true)
  status.dataset.ready = 'false'
  status.textContent = 'ELK Layered is running in the worker…'
  try {
    await engine.startLayout(elkLayout(), {
      measureNodes: { padding: 10 },
      output: { edgeRoutes: 'required' },
      fitToView: { padding: 48 }
    }).finished
    const routes = engine.getLayoutArtifacts().edgeRoutes?.length ?? 0
    setActive('elk')
    status.dataset.layout = 'elk-layered'
    status.dataset.routes = String(routes)
    status.dataset.routing = routing.value
    status.textContent = `ELK Layered · ${String(stages.length)} measured boxes · ${String(routes)} ${routing.value} routes`
    status.dataset.ready = 'true'
  } catch (error) {
    status.dataset.ready = 'error'
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    setBusy(false)
  }
}

async function runDagre(): Promise<void> {
  setBusy(true)
  status.dataset.ready = 'false'
  try {
    const started = performance.now()
    await engine.startLayout(dagre, {
      measureNodes: { padding: 10 },
      fitToView: { padding: 48 }
    }).finished
    metric('#metric-dagre').textContent = ms(performance.now() - started)
    setActive('dagre')
    status.dataset.layout = 'hierarchical'
    status.dataset.routes = String(
      engine.getLayoutArtifacts().edgeRoutes?.length ?? 0
    )
    status.textContent = `Dagre · ${String(stages.length)} measured boxes · straight edges`
    status.dataset.ready = 'true'
  } catch (error) {
    status.dataset.ready = 'error'
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    setBusy(false)
  }
}

elkButton.addEventListener('click', () => void runElk())
dagreButton.addEventListener('click', () => void runDagre())
routing.addEventListener('change', () => void runElk())
pinButton.addEventListener('click', () => {
  const snapshot = engine.snapshot()
  const pinned = snapshot.nodes.find((node) => node.id === 'stage')!
  const check = preflightElkLayout(snapshot, { fixedNodeKeys: [pinned.key] })
  status.dataset.preflight = check.status
  status.textContent = `Not run: ${check.issues.map((issue) => issue.message).join(' ')}`
})

startedAt = performance.now()
void runElk()

window.addEventListener('pagehide', () => {
  remote.dispose()
  worker.terminate()
})

function ms(value: number): string {
  return `${value.toFixed(value < 10 ? 1 : 0)} ms`
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`
}
