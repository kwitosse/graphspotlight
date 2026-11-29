import { MultiGraph as Graph } from 'graphology'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  createGraphologyPullBridge,
  graphSnapshotToGraphology,
  type GraphologySnapshotMapping
} from '@graphspotlight/adapter-graphology'

/** An explicit local Graphology owner, not a live/bidirectional synchronizer. */
export function attachGraphologyDemo<N, E>(
  host: HTMLElement,
  engine: GraphEngine<N, E>,
  mapping: GraphologySnapshotMapping<N, E>
): () => void {
  const initial = graphSnapshotToGraphology(engine.snapshot()),
    source = new Graph(initial.graph.options)
  source.import(initial.graph)
  const bridge = createGraphologyPullBridge({
      source,
      store: engine.store,
      mapping
    }),
    document = host.ownerDocument,
    root = document.createElement('section'),
    status = document.createElement('output'),
    list = document.createElement('ul')
  root.setAttribute('aria-label', 'Explicit Graphology snapshot bridge')
  status.id = 'graphology-status'
  status.setAttribute('aria-live', 'polite')
  const description = document.createElement('p')
  description.textContent =
    'Graphology is a separate local owner. Change its records, then explicitly pull one atomic update. Export builds a fresh editable consumer; no live synchronization or backend is involved.'
  const cleanups: (() => void)[] = []
  const expose = () => {
    list.replaceChildren(
      ...source.mapNodes((id, attributes) => {
        const row = document.createElement('li')
        row.textContent = `${id}: ${String(attributes.label ?? id)}`
        return row
      })
    )
    status.dataset.sourceNodes = String(source.order)
    status.dataset.targetNodes = String(engine.snapshot().nodes.length)
    status.dataset.targetVersion = String(engine.snapshot().version)
  }
  const button = (name: string, action: () => void) => {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = name
    const click = () => {
      try {
        action()
      } catch (error) {
        status.value = `Operation failed; a foreign writer may already be partial: ${error instanceof Error ? error.message : String(error)}`
      }
      expose()
    }
    element.addEventListener('click', click)
    cleanups.push(() => element.removeEventListener('click', click))
    root.append(element)
  }
  root.append(description)
  button('Change Graphology records', () => {
    const nodes = source.nodes()
    if (nodes.length < 3) {
      status.value =
        'This fixture needs three source services; reload the example to reset.'
      return
    }
    source.setNodeAttribute(nodes[0], 'label', 'Gateway from Graphology')
    const edge = source.edges()[0]
    if (edge !== undefined) {
      source.dropEdge(edge)
      source.addDirectedEdgeWithKey(edge, nodes[2], nodes[0], {
        label: 'external rewrite'
      })
    }
    source.dropNode(nodes[1])
    status.value =
      'External Graphology changed. Graphora stays unchanged until Pull.'
  })
  button('Pull Graphology snapshot', () => {
    const before = engine.getViewport(),
      result = bridge.pull()
    status.value = `${result.status}; committed: ${result.targetCommitted}; target version: ${result.targetVersion}.`
    status.dataset.report = JSON.stringify(result)
    status.dataset.cameraPreserved = String(
      JSON.stringify(before) === JSON.stringify(engine.getViewport())
    )
  })
  button('Export editable Graphology consumer', () => {
    const exported = graphSnapshotToGraphology(engine.snapshot()),
      candidate = new Graph(exported.graph.options)
    candidate.import(exported.graph)
    const first = candidate.nodes()[0]
    if (first !== undefined)
      candidate.setNodeAttribute(first, 'consumerEdited', true)
    status.value = `Fresh Graphology consumer: ${candidate.order} nodes, ${candidate.size} edges; omitted opaque data: ${exported.report.nodeDataOmitted + exported.report.edgeDataOmitted}. Consumer edits stay isolated.`
    status.dataset.exportReport = JSON.stringify(exported.report)
    status.dataset.consumerIsolated = String(
      first === undefined ||
        (!Object.hasOwn(
          engine.store.getNode(first)!.attributes,
          'consumerEdited'
        ) &&
          !source.hasNodeAttribute(first, 'consumerEdited'))
    )
  })
  root.append(list, status)
  host.append(root)
  status.value = 'Explicit Graphology bridge ready.'
  expose()
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    bridge.dispose()
    for (const cleanup of cleanups.splice(0).reverse()) cleanup()
    root.remove()
  }
}
