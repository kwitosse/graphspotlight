import { networkTheme, addServiceMarks } from '../../../shared/quick-start.js'
import {
  createGraphStore,
  createNeighborLoader,
  type NeighborLoader,
  type GraphBatchOperation,
  createRawGraphFromRecords,
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph,
  reconcileGraph
} from '@graphspotlight/core'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
import { createViewport } from '@graphspotlight/renderer'

import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'
import { attachGraphologyDemo } from './graphology-demo.js'
import { showGraphBesideText } from './side-by-side.js'

interface ServiceRecord {
  readonly key: string
  readonly name: string
  readonly team: string
}

interface DependencyRecord {
  readonly from: string
  readonly to: string
  readonly protocol: string
}

const services: readonly ServiceRecord[] = [
  { key: 'gateway', name: 'Gateway', team: 'edge' },
  { key: 'catalog', name: 'Catalog', team: 'commerce' },
  { key: 'database', name: 'Database', team: 'platform' }
]
const dependencies: readonly DependencyRecord[] = [
  { from: 'gateway', to: 'catalog', protocol: 'HTTPS' },
  { from: 'catalog', to: 'database', protocol: 'SQL' }
]

const mapped = createRawGraphFromRecords({
  nodes: services,
  edges: dependencies,
  node: {
    id: (service) => service.key,
    label: (service) => service.name,
    data: (service) => service,
    attributes: (service) => ({ team: service.team })
  },
  edge: {
    source: (dependency) => dependency.from,
    target: (dependency) => dependency.to,
    label: (dependency) => dependency.protocol,
    data: (dependency) => dependency
  }
})

// Normalization assigns stable IDs to the two id-less business edges before save.
const savedJson = serializeRawGraph(
  snapshotToRawGraph(createGraphStore(mapped).snapshot()),
  { space: 2 }
)

const container = requiredElement<HTMLDivElement>('#graph')
const editor = requiredElement<HTMLTextAreaElement>('#saved-json')
const reload = requiredElement<HTMLButtonElement>('#reload')
const status = requiredElement<HTMLParagraphElement>('#status')
let engine: GraphEngine<ServiceRecord, DependencyRecord> | undefined
let reloadCount = 0
let neighbors: NeighborLoader | undefined
let detachGraphology: (() => void) | undefined
const neighborStatus = requiredElement<HTMLOutputElement>('#neighbor-status')
const neighborHelp = requiredElement<HTMLParagraphElement>(
  '#neighbor-actions-help'
)
const loadNeighborButton = requiredElement<HTMLButtonElement>('#load-neighbors')
const retryNeighborButton =
  requiredElement<HTMLButtonElement>('#retry-neighbors')
const cancelNeighborButton =
  requiredElement<HTMLButtonElement>('#cancel-neighbors')
const failNext = requiredElement<HTMLInputElement>('#fail-next')

editor.value = savedJson
reload.addEventListener('click', () => void renderSavedJson())
requiredElement<HTMLButtonElement>('#reconcile').addEventListener(
  'click',
  () => {
    if (!engine) return
    try {
      const graph = parseRawGraphJson<ServiceRecord, DependencyRecord>(
        editor.value
      )
      const result = reconcileGraph(engine.store, graph)
      status.textContent = `Reconciled: ${result.addedNodeIds.length} added, ${result.updatedNodeIds.length} updated, ${result.removedNodeIds.length} removed services. Existing positions and camera retained; new unpositioned services need application layout.`
      updateNeighborActions()
    } catch (error) {
      status.textContent = `Reconciliation rejected: ${error instanceof Error ? error.message : String(error)}`
    }
  }
)
window.addEventListener(
  'pagehide',
  () => {
    detachGraphology?.()
    neighbors?.dispose()
    engine?.destroy()
  },
  { once: true }
)
loadNeighborButton.addEventListener('click', () => void loadNeighbors(false))
retryNeighborButton.addEventListener('click', () => void loadNeighbors(true))
cancelNeighborButton.addEventListener('click', () =>
  neighbors?.cancel('gateway')
)
// The Storybook frame shows the text and the graph side by side.
if (document.documentElement.dataset.storybookEmbed)
  showGraphBesideText(container, editor, status)
else void renderSavedJson()

function updateNeighborActions(): void {
  const focused = document.activeElement
  const hasGateway = Boolean(neighbors && engine?.store.getNode('gateway'))
  const phase = neighbors?.getState('gateway')?.status
  const loading = phase === 'loading'
  const retryable = phase === 'error' || phase === 'cancelled'
  loadNeighborButton.disabled = !hasGateway || loading
  retryNeighborButton.disabled = !hasGateway || !retryable
  cancelNeighborButton.disabled = !hasGateway || !loading
  neighborHelp.textContent = !neighbors
    ? 'Neighbor actions are unavailable while the graph is prepared.'
    : !hasGateway
      ? 'Neighbor actions need the Gateway service in the graph.'
      : loading
        ? 'Load and Retry wait for the active request. Cancel is available.'
        : retryable
          ? 'You can retry the request. Cancel requires an active request.'
          : 'Retry requires a failed or cancelled request. Cancel requires an active request.'
  if (
    [loadNeighborButton, retryNeighborButton, cancelNeighborButton].some(
      (button) => button === focused && button.disabled
    )
  ) {
    const next = hasGateway
      ? loading
        ? cancelNeighborButton
        : retryable
          ? retryNeighborButton
          : loadNeighborButton
      : editor
    next.focus()
  }
}

async function loadNeighbors(retry: boolean): Promise<void> {
  const current = neighbors
  const action = retry ? retryNeighborButton : loadNeighborButton
  if (!current || action.disabled || current.getPendingCount() > 0) return
  try {
    const promise = retry ? current.retry('gateway') : current.load('gateway')
    updateNeighborActions()
    neighborStatus.value = 'Loading Gateway neighbors…'
    const state = await promise
    if (
      neighbors !== current ||
      current.getState('gateway')?.requestId !== state.requestId
    )
      return
    neighborStatus.value =
      state.status === 'success'
        ? `Loaded ${state.result?.addedNodeIds.length ?? 0} new services; existing positions and camera retained.`
        : state.status === 'error'
          ? `Neighbor error (${state.phase}): ${state.error instanceof Error ? state.error.message : String(state.error)}. Retry is available; data committed: ${state.dataCommitted}.`
          : `Neighbor request cancelled (${state.reason}); data committed: ${state.dataCommitted}.`
  } catch (error) {
    neighborStatus.value =
      error instanceof Error ? error.message : String(error)
  } finally {
    if (neighbors === current) updateNeighborActions()
  }
}

function setupNeighbors(
  currentEngine: GraphEngine<ServiceRecord, DependencyRecord>
): NeighborLoader {
  return createNeighborLoader({
    store: currentEngine.store,
    maxConcurrent: 1,
    transport: ({ signal }) =>
      new Promise((resolve, reject) => {
        const fail = failNext.checked
        failNext.checked = false
        const cancel = () => {
          clearTimeout(timer)
          reject(new Error('Request aborted'))
        }
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', cancel)
          if (fail) {
            reject(new Error('Demo transport failed'))
            return
          }
          resolve({
            nodes: [
              {
                id: 'metrics',
                label: 'Metrics',
                data: { key: 'metrics', name: 'Metrics', team: 'platform' }
              }
            ],
            edges: [
              {
                id: 'gateway-metrics',
                source: 'gateway',
                target: 'metrics',
                label: 'telemetry',
                data: { from: 'gateway', to: 'metrics', protocol: 'telemetry' }
              }
            ]
          })
        }, 700)
        signal.addEventListener('abort', cancel, { once: true })
      }),
    place: ({ nodeId, addedNodeIds, signal, isCurrent }) => {
      if (signal.aborted || !isCurrent()) return
      const anchor = currentEngine.store.getNode(nodeId)?.position ?? {
        x: 0,
        y: 0
      }
      currentEngine.store.applyBatch(
        addedNodeIds.map(
          (
            id,
            index
          ): GraphBatchOperation<ServiceRecord, DependencyRecord> => ({
            type: 'update-node-position',
            id,
            position: { x: anchor.x + 100, y: anchor.y + 60 + index * 50 }
          })
        )
      )
    }
  })
}

async function renderSavedJson(): Promise<void> {
  if (reload.getAttribute('aria-disabled') === 'true') return
  reload.setAttribute('aria-disabled', 'true')
  status.textContent = 'Reloading saved JSON…'

  try {
    const graph = parseRawGraphJson<ServiceRecord, DependencyRecord>(
      editor.value
    )
    neighbors?.dispose()
    detachGraphology?.()
    engine?.destroy()
    const renderer = new DemoShellRenderer<ServiceRecord, DependencyRecord>()
    addServiceMarks(renderer)
    engine = createGraphEngine({
      graph,
      renderer,
      layout: createCircularLayout({ radius: 120 }),
      viewport: createViewport({
        width: container.clientWidth,
        height: container.clientHeight
      }),
      theme: networkTheme
    })
    engine.mount(container)
    neighbors = setupNeighbors(engine)
    updateNeighborActions()
    neighborStatus.value =
      'Choose Load Gateway neighbors to try the bounded loader.'
    await engine.runLayout({ fitToView: { padding: 72 } })
    detachGraphology = attachGraphologyDemo(
      requiredElement<HTMLElement>('#graphology-panel'),
      engine,
      {
        mapNodeData: (id, attributes) => ({
          key: String(id),
          name:
            typeof attributes.label === 'string'
              ? attributes.label
              : String(id),
          team:
            typeof attributes.team === 'string' ? attributes.team : 'external'
        }),
        mapEdgeData: (_id, attributes, source, target) => ({
          from: String(source),
          to: String(target),
          protocol:
            typeof attributes.label === 'string' ? attributes.label : 'external'
        })
      }
    )
    reloadCount += 1
    container.dataset.ready = 'true'
    container.dataset.reloadCount = String(reloadCount)
    status.textContent = `Reloaded ${graph.nodes.length} nodes and ${graph.edges?.length ?? 0} edges from JSON.`
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    reload.removeAttribute('aria-disabled')
    reload.disabled = false
  }
}

function requiredElement<ElementType extends Element>(
  selector: string
): ElementType {
  const element = document.querySelector<ElementType>(selector)
  if (element === null) throw new Error(`Missing element ${selector}.`)
  return element
}
