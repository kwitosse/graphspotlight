import { networkTheme, diagramOutline } from '../../../shared/quick-start.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import {
  createGraphEngine,
  createGroupBackgroundLayer
} from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createRadialLayout
} from '@graphspotlight/layouts'
import {
  createElkLayout,
  createElkWorkerEngine,
  preflightElkLayout,
  type ElkLayoutEdgeRouting,
  type ElkLayoutEngine
} from '@graphspotlight/layout-elk'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphspotlight/renderer'
import './style.css'
import '../../../shared/layout-frame.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#layout-status')!
const elkButton = document.querySelector<HTMLButtonElement>('#run-elk')!
const dagreButton = document.querySelector<HTMLButtonElement>('#run-dagre')!
const routing = document.querySelector<HTMLSelectElement>('#routing')!
const radialButton = document.querySelector<HTMLButtonElement>('#run-radial')!
const focusSelect = document.querySelector<HTMLSelectElement>('#focus')!
const groupToggle = document.querySelector<HTMLInputElement>('#group')!
const pinButton = document.querySelector<HTMLButtonElement>('#check-pin')!
const metric = (id: string) => document.querySelector<HTMLElement>(id)!

type Stage = 'source' | 'build' | 'check' | 'release'
const fills: Record<Stage, string> = {
  source: '#c6d9ff',
  build: '#abc8ff',
  check: '#d7e4ff',
  release: '#8db6ff'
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

const renderer = new DemoShellRenderer({
  labels: { minZoom: 0, mode: 'placement', maxPlacementMs: 65 }
})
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
  theme: {
    ...networkTheme,
    label: { ...networkTheme.label, fontSize: 12, maxWidth: 92, maxLines: 2 },
    node: { ...networkTheme.node, stroke: diagramOutline }
  }
})
engine.mount(container)

// The group frame follows visible members. ELK keeps other cards out of it.
engine.setViewGroups({
  groups: [
    {
      id: 'checks',
      label: 'Quality checks',
      nodeIds: stages
        .filter(([, , stage]) => stage === 'check')
        .map(([id]) => id)
    }
  ]
})
const group = renderer.addLayer(
  createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
)
groupToggle.addEventListener('change', () => {
  if (groupToggle.checked) group.enable()
  else group.disable()
  engine.render()
})

let session:
  | { worker: Worker; remote: ReturnType<typeof createElkWorkerEngine> }
  | undefined
const measuredElk: ElkLayoutEngine = {
  async layout(graph) {
    const first = session === undefined
    const sent = performance.now()
    if (!session) {
      const worker = new Worker(new URL('./elk.worker.ts', import.meta.url), {
        type: 'module'
      })
      session = { worker, remote: createElkWorkerEngine(worker) }
    }
    const requestBytes = new TextEncoder().encode(JSON.stringify(graph)).length
    const result = await session.remote.layout(graph)
    const elapsed = performance.now() - sent
    const responseBytes = new TextEncoder().encode(
      JSON.stringify(result)
    ).length
    if (first) metric('#metric-start').textContent = ms(elapsed)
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
    direction: container.clientWidth < 580 ? 'TB' : 'LR',
    rankSpacing: 80,
    nodeSpacing: 36,
    edgeSpacing: 14,
    edgeRouting: routing.value as ElkLayoutEdgeRouting
  })
}

function setBusy(busy: boolean): void {
  for (const control of [
    elkButton,
    dagreButton,
    radialButton,
    focusSelect,
    routing,
    pinButton
  ])
    control.disabled = busy
}

function setActive(name: 'elk' | 'dagre' | 'radial'): void {
  radialButton.setAttribute('aria-pressed', String(name === 'radial'))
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
      fitToView: { padding: 24, extent: 'rendered' }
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

async function runBuiltin(mode: 'dagre' | 'radial'): Promise<void> {
  setBusy(true)
  status.dataset.ready = 'false'
  try {
    const started = performance.now()
    const radial = mode === 'radial'
    const layout = radial
      ? createRadialLayout({
          rootId: focusSelect.value,
          traversal: 'undirected'
        })
      : dagre
    await engine.startLayout(layout, {
      measureNodes: { padding: 10 },
      // The camera does not count loops, and this one can sit on the top node.
      fitToView: {
        padding: { top: 72, right: 24, bottom: 24, left: 24 },
        extent: 'rendered'
      }
    }).finished
    if (!radial)
      metric('#metric-dagre').textContent = ms(performance.now() - started)
    setActive(mode)
    status.dataset.layout = radial ? 'radial' : 'hierarchical'
    status.dataset.routes = String(
      engine.getLayoutArtifacts().edgeRoutes?.length ?? 0
    )
    status.textContent = radial
      ? `Hop distance from ${focusSelect.selectedOptions[0].text} · ${String(stages.length)} measured boxes`
      : `Dagre · ${String(stages.length)} measured boxes · long edges bend`
    status.dataset.ready = 'true'
  } catch (error) {
    status.dataset.ready = 'error'
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    setBusy(false)
  }
}

elkButton.addEventListener('click', () => void runElk())
dagreButton.addEventListener('click', () => void runBuiltin('dagre'))
radialButton.addEventListener('click', () => void runBuiltin('radial'))
focusSelect.addEventListener('change', () => void runBuiltin('radial'))
routing.addEventListener('change', () => void runElk())
pinButton.addEventListener('click', () => {
  const snapshot = engine.snapshot()
  const pinned = snapshot.nodes.find((node) => node.id === 'stage')!
  const check = preflightElkLayout(snapshot, { fixedNodeKeys: [pinned.key] })
  status.dataset.preflight = check.status
  status.textContent = `Not run: ${check.issues.map((issue) => issue.message).join(' ')}`
})

if (document.documentElement.dataset.storybookEmbed) {
  // The frame opens with the routed result and without the group box.
  group.disable()
  void runElk()
} else void runBuiltin('dagre')

window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  session?.remote.dispose()
  session?.worker.terminate()
  engine.destroy()
})

function ms(value: number): string {
  return `${value.toFixed(value < 10 ? 1 : 0)} ms`
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`
}
