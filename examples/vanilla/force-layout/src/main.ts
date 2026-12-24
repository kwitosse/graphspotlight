import { networkTheme } from '../../../shared/quick-start.js'
import {
  createGraphEngine,
  type GraphSimulationHandle
} from '@graphspotlight/engine'
import {
  createForceLayout,
  createForceSimulation,
  type GraphLayout
} from '@graphspotlight/layouts'
import {
  createBrowserWorkerForceSimulation,
  createBrowserWorkerForceLayout
} from '@graphspotlight/layouts/browser'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  createViewport,
  worldToScreen,
  exportGraphImage
} from '@graphspotlight/renderer'
import {
  createServiceForceGraph,
  createServiceForceAccessors,
  SERVICE_FORCE_DEFAULT_GOLDEN,
  type ServiceForceNode,
  type ServiceForceEdge
} from '../../../shared/force-accessor-fixture.js'

import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import '../../../shared/layout-frame.css'

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element === null) throw new Error(`Missing ${selector}`)
  return element
}
const container = required<HTMLDivElement>('#graph')

void main()

async function main(): Promise<void> {
  const graph = createServiceForceGraph()
  // The Storybook frame has no buttons there: dragging a node is enough.
  const embedded = document.documentElement.dataset.storybookEmbed !== undefined
  const forceOptions = {
    iterations: embedded ? 300 : 120,
    linkDistance: embedded ? 150 : 96,
    chargeStrength: embedded ? -350 : -260,
    collisionRadius: 30,
    seed: 4
  }
  let weighted = false
  let activeLayout: GraphLayout<ServiceForceNode, ServiceForceEdge> =
    createForceLayout(forceOptions)
  let disposeLayout = (): void => {}
  const layout: GraphLayout<ServiceForceNode, ServiceForceEdge> = {
    name: 'force-example',
    get capabilities() {
      return activeLayout.capabilities
    },
    run(snapshot, context) {
      // An explicit weighted run restarts from the same seeded input, preserving
      // the visible graph until its result is applied by the engine.
      const input = weighted
        ? {
            ...snapshot,
            bounds: null,
            nodes: snapshot.nodes.map((node) => ({
              ...node,
              position: null,
              needsLayout: true
            }))
          }
        : snapshot
      return activeLayout.run(input, context)
    }
  }

  const renderer = new DemoShellRenderer<ServiceForceNode, ServiceForceEdge>({
    labels: { mode: 'all', minZoom: 0 }
  })
  const engine = createGraphEngine<ServiceForceNode, ServiceForceEdge>({
    graph,
    renderer,
    layout,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: { ...networkTheme, label: { ...networkTheme.label, fontSize: 13 } }
  })

  const initialSnapshot = engine.viewSnapshot()
  engine.mount(container)
  await engine.runLayout({
    fitToView: { padding: embedded ? 72 : 32, extent: 'rendered' }
  })
  const surface = container
  let simulation: GraphSimulationHandle | null = null
  let closing = false,
    layoutGeneration = 0,
    comparisonGeneration = 0
  let defaultProbe: ReturnType<typeof createBrowserWorkerForceLayout> | null =
    null
  const status = required<HTMLOutputElement>('#simulation-status')
  const layoutStatus = required<HTMLOutputElement>('#force-status')
  const detach = attachGraphInput(surface, engine, renderer, {
    onDragStart(event) {
      surface.dataset.dragged = String(event.nodeId)
    },
    onDrag(event) {
      surface.dataset.dragPosition = JSON.stringify(event.position)
    },
    onClick(pick) {
      surface.dataset.picked = pick?.type === 'node' ? String(pick.nodeId) : ''
      surface.dataset.pickedPosition =
        pick?.type === 'node' ? JSON.stringify(pick.node.position) : ''
    }
  })
  const updateCoordinates = (): void => {
    if (closing) return
    const nodes = engine.viewSnapshot().nodes.map((node) => {
      const canonical = node.position!
      // Export/pick use the most recently rendered preview. Find the live center
      // through renderer bounds only in browser tests; published source stays here.
      return {
        id: node.id,
        canonical,
        screen: worldToScreen(engine.getViewport(), canonical),
        radius: node.data?.radius ?? 16,
        community: node.data?.community,
        fill: node.id === 'gateway' ? '#0f766e' : '#2563eb'
      }
    })
    surface.dataset.canonical = JSON.stringify(nodes)
    surface.dataset.sourceVersion = String(engine.snapshot().version)
    surface.dataset.forceEdges = JSON.stringify(
      engine.viewSnapshot().edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        strength: edge.data?.strength
      }))
    )
  }
  engine.onLifecycle('simulation:progress', (event) => {
    if (closing) return
    status.value = `${simulation?.getStatus() ?? 'running'}: tick ${event.progress.tick}, alpha ${event.progress.alpha.toFixed(3)}`
    surface.dataset.simulationTick = String(event.progress.tick)
    updateCoordinates()
  })
  engine.onLifecycle('simulation:terminal', (event) => {
    if (closing) return
    status.value = `${event.result.status}: ${event.result.reason}, committed ${event.result.committed}`
    surface.dataset.simulation = event.result.status
    surface.dataset.committed = String(event.result.committed)
    updateCoordinates()
  })
  const listen = (id: string, callback: () => void): void =>
    required<HTMLButtonElement>(`#${id}`).addEventListener('click', callback)
  const start = (worker: boolean, weightedSimulation = false): void => {
    surface.dataset.simulationTick = '0'
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 4 }))
    simulation = engine.startSimulation(
      worker
        ? createBrowserWorkerForceSimulation({
            measuredCollision: true,
            linkDistance: 150,
            chargeStrength: -350,
            seed: 4,
            ...(weightedSimulation
              ? { accessors: createServiceForceAccessors() }
              : {})
          })
        : createForceSimulation({
            measuredCollision: true,
            linkDistance: 150,
            chargeStrength: -350,
            seed: 4,
            ...(weightedSimulation
              ? { accessors: createServiceForceAccessors() }
              : {})
          }),
      { fixedNodeIds: ['gateway'] }
    )
    surface.dataset.simulation = 'running'
    updateCoordinates()
  }
  if (embedded)
    // Capture runs before the graph starts the drag.
    surface.addEventListener(
      'pointerdown',
      () => {
        if (simulation?.getStatus() === 'running') simulation.reheat()
        else start(false)
      },
      { capture: true }
    )
  listen('simulate', () => start(false))
  listen('simulate-worker', () => start(true))
  listen('simulate-weighted', () => start(false, true))
  listen('simulate-weighted-worker', () => start(true, true))
  const runWeighted = async (worker: boolean): Promise<void> => {
    const generation = ++layoutGeneration
    disposeLayout()
    weighted = true
    const options = {
      ...forceOptions,
      accessors: createServiceForceAccessors()
    }
    if (worker) {
      const backend = createBrowserWorkerForceLayout(options)
      activeLayout = backend
      disposeLayout = () => backend.dispose()
    } else {
      activeLayout = createForceLayout(options)
      disposeLayout = () => {}
    }
    surface.dataset.forceJob = 'running'
    try {
      await engine.runLayout({ fitToView: { padding: 32, extent: 'rendered' } })
      if (closing || generation !== layoutGeneration) return
      updateCoordinates()
      engine.render()
      surface.dataset.forceJob = 'complete'
      surface.dataset.forceBackend = worker ? 'worker' : 'cpu'
      layoutStatus.value = `Weighted links and degree-aware hubs · ${worker ? 'Worker' : 'CPU'} · same seeded input. Platform and commerce links use different distances and strengths.`
    } catch (error) {
      if (!closing && generation === layoutGeneration) {
        surface.dataset.forceJob = 'error'
        layoutStatus.value = String(error)
      }
    }
  }
  listen('weighted-cpu', () => {
    void runWeighted(false)
  })
  listen('weighted-worker', () => {
    void runWeighted(true)
  })
  listen('compare-defaults', () => {
    const generation = ++comparisonGeneration
    defaultProbe?.dispose()
    const owned = createBrowserWorkerForceLayout()
    defaultProbe = owned
    surface.dataset.defaultParity = 'running'
    void (async () => {
      try {
        const cpu = createForceLayout().run(initialSnapshot),
          result = await owned.run(initialSnapshot)
        if (closing || generation !== comparisonGeneration) return
        if (
          [cpu, result].some(
            (output) =>
              output.positions.length !== SERVICE_FORCE_DEFAULT_GOLDEN.length
          )
        )
          throw new Error('Default result coverage changed.')
        const errors = [cpu, result].flatMap((output) =>
          output.positions.map((node, index) => {
            const expected = SERVICE_FORCE_DEFAULT_GOLDEN[index]
            if (
              output.positions.length !== SERVICE_FORCE_DEFAULT_GOLDEN.length ||
              node.id !== expected.id ||
              node.key !== expected.id
            )
              throw new Error('Default result bindings changed.')
            return Math.hypot(
              node.position.x - expected.x,
              node.position.y - expected.y
            )
          })
        )
        const maximumError = Math.max(...errors)
        surface.dataset.defaultParity =
          maximumError < 1e-8 ? 'verified' : 'mismatch'
        surface.dataset.defaultMaxError = String(maximumError)
        surface.dataset.defaultPositions = JSON.stringify(result.positions)
        layoutStatus.value =
          maximumError < 1e-8
            ? 'CPU and Worker agree with the original default result. The visible graph has not changed.'
            : 'Backend comparison differs; inspect the reported positions.'
      } catch (error) {
        if (!closing && generation === comparisonGeneration) {
          surface.dataset.defaultParity = 'error'
          layoutStatus.value = String(error)
        }
      } finally {
        owned.dispose()
        if (defaultProbe === owned) defaultProbe = null
      }
    })()
  })
  listen('pause', () => {
    simulation?.pause()
    surface.dataset.simulation = simulation?.getStatus() ?? 'idle'
  })
  listen('resume', () => {
    simulation?.resume()
    surface.dataset.simulation = simulation?.getStatus() ?? 'idle'
  })
  listen('step', () => {
    if (simulation?.getStatus() === 'paused')
      void simulation.step().catch((error: unknown) => {
        status.value = error instanceof Error ? error.message : String(error)
      })
  })
  listen('reheat', () => simulation?.reheat())
  listen('commit', () => simulation?.stop())
  listen('cancel', () => simulation?.cancel())
  // Public renderer export is used unchanged, proving simulation has one render path.
  surface.addEventListener('simulation-export', () => {
    engine.render()
    surface.dataset.previewPng = exportGraphImage(renderer).dataUrl
  })
  updateCoordinates()
  window.addEventListener(
    'pagehide',
    () => {
      closing = true
      layoutGeneration++
      comparisonGeneration++
      detach()
      defaultProbe?.dispose()
      disposeLayout()
      engine.destroy()
    },
    { once: true }
  )
}
