import { createGraphEngine, type GraphSimulationHandle } from '@graphora/engine'
import {
  createForceLayout,
  createForceSimulation,
  createBrowserWorkerForceSimulation
} from '@graphora/layouts'
import { attachGraphInput } from '@graphora/interactions'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  worldToScreen,
  exportGraphImage
} from '@graphora/renderer'

import './style.css'

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element === null) throw new Error(`Missing ${selector}`)
  return element
}
const container = required<HTMLDivElement>('#graph')

void main()

async function main(): Promise<void> {
  const services = [
    'Gateway',
    'Auth',
    'Billing',
    'Search',
    'Orders',
    'Inventory',
    'Email'
  ]
  const graph = {
    nodes: services.map((label, index) => ({
      id: label.toLowerCase(),
      label,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: index === 0 ? '#0f766e' : '#2563eb',
          radius: index === 0 ? 26 : 18
        }
      }
    })),
    edges: [
      ['gateway', 'auth'],
      ['gateway', 'orders'],
      ['gateway', 'search'],
      ['orders', 'billing'],
      ['orders', 'inventory'],
      ['billing', 'email'],
      ['inventory', 'email'],
      ['search', 'inventory']
    ].map(([source, target], index) => ({
      id: `${source}-${target}`,
      source,
      target,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          stroke: index % 2 === 0 ? '#64748b' : '#94a3b8',
          strokeWidth: 1.8
        }
      }
    }))
  }

  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    layout: createForceLayout({
      iterations: 120,
      linkDistance: 96,
      chargeStrength: -260,
      collisionRadius: 30,
      seed: 4
    }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#fbfdff',
      label: { fontSize: 12 },
      edge: { arrow: { end: true, size: 7 } }
    }
  })

  engine.mount(container)
  await engine.runLayout({ fitToView: { padding: 64 } })
  const surface = container
  let simulation: GraphSimulationHandle | null = null
  const status = required<HTMLOutputElement>('#simulation-status')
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
    const nodes = engine.viewSnapshot().nodes.map((node) => {
      const canonical = node.position!
      // Export/pick use the most recently rendered preview. Find the live center
      // through renderer bounds only in browser tests; published source stays here.
      return {
        id: node.id,
        canonical,
        screen: worldToScreen(engine.getViewport(), canonical)
      }
    })
    surface.dataset.canonical = JSON.stringify(nodes)
    surface.dataset.sourceVersion = String(engine.snapshot().version)
  }
  engine.onLifecycle('simulation:progress', (event) => {
    status.value = `${simulation?.getStatus() ?? 'running'}: tick ${event.progress.tick}, alpha ${event.progress.alpha.toFixed(3)}`
    surface.dataset.simulationTick = String(event.progress.tick)
    updateCoordinates()
  })
  engine.onLifecycle('simulation:terminal', (event) => {
    status.value = `${event.result.status}: ${event.result.reason}, committed ${event.result.committed}`
    surface.dataset.simulation = event.result.status
    surface.dataset.committed = String(event.result.committed)
    updateCoordinates()
  })
  const listen = (id: string, callback: () => void): void =>
    required<HTMLButtonElement>(`#${id}`).addEventListener('click', callback)
  const start = (worker: boolean): void => {
    surface.dataset.simulationTick = '0'
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 4 }))
    simulation = engine.startSimulation(
      worker
        ? createBrowserWorkerForceSimulation({
            measuredCollision: true,
            linkDistance: 150,
            chargeStrength: -350,
            seed: 4
          })
        : createForceSimulation({
            measuredCollision: true,
            linkDistance: 150,
            chargeStrength: -350,
            seed: 4
          }),
      { fixedNodeIds: ['gateway'] }
    )
    surface.dataset.simulation = 'running'
    updateCoordinates()
  }
  listen('simulate', () => start(false))
  listen('simulate-worker', () => start(true))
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
      detach()
      engine.destroy()
    },
    { once: true }
  )
}
