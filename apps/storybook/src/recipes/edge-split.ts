import {
  createEditHistory,
  createPortAnchorResolver,
  createPortModel,
  planEdgeSplit,
  type EdgeSplitFailure,
  type EdgeSplitPlan,
  type EdgeSplitRequest
} from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

export function mountEdgeSplit(
  host: HTMLElement,
  publish: (report: unknown) => void
) {
  const ports = createPortModel()
  const engine = createGraphEngine({
    renderer: new CanvasGraphRenderer(),
    edgeAnchors: createPortAnchorResolver(ports),
    theme: {
      node: { fill: '#b9dcf4', stroke: '#22557d', radius: 20 },
      edge: { stroke: '#4c83ad', strokeWidth: 3 }
    },
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          position: { x: -118, y: 0 },
          attributes: {
            ports: [
              { id: 'send', side: 'right', direction: 'out', maxConnections: 2 }
            ]
          }
        },
        {
          id: 'archive',
          label: 'Archive',
          position: { x: 118, y: 0 },
          attributes: {
            ports: [
              {
                id: 'receive',
                side: 'left',
                direction: 'in',
                maxConnections: 2
              }
            ]
          }
        }
      ],
      edges: [
        {
          id: 'backup',
          source: 'gateway',
          target: 'archive',
          label: 'Backup',
          attributes: {
            sourcePort: 'send',
            targetPort: 'receive',
            bends: [{ x: 0, y: 66 }]
          }
        },
        {
          id: 'delivery',
          source: 'gateway',
          target: 'archive',
          label: 'Delivery',
          attributes: {
            sourcePort: 'send',
            targetPort: 'receive',
            service: 'express'
          }
        }
      ]
    }
  })
  engine.mount(host)
  const store = engine.store
  const history = createEditHistory(store)
  let pending: EdgeSplitPlan | undefined
  let batches = 0
  const unlisten = store.on('graph:batch-applied', () => {
    batches += 1
  })

  function show(
    message: string,
    result?: { ok: boolean; reason?: string; operationCount?: number }
  ) {
    publish({
      message,
      result,
      batches,
      undoCount: history.getState().undoCount,
      redoCount: history.getState().redoCount,
      version: store.getVersion(),
      proposal: pending && {
        baseVersion: pending.baseVersion,
        operations: pending.operations
      },
      nodes: store.getNodes().map(({ id }) => id),
      edges: store
        .getEdges()
        .map(({ id, source, target, directed, label, attributes }) => ({
          id,
          source,
          target,
          directed,
          label,
          ports: ports.getEdgePorts({ attributes }),
          service: attributes.service
        }))
    })
  }

  function showFailure(failure: EdgeSplitFailure) {
    show(failure.message, { ok: failure.ok, reason: failure.reason })
  }

  show('Choose Preview split to review the proposed records.')
  return {
    propose() {
      const service = store.getEdge('delivery')?.attributes.service
      const request: EdgeSplitRequest = {
        edgeId: 'delivery',
        node: {
          id: 'relay',
          label: 'Relay',
          position: { x: 0, y: 0 },
          attributes: {
            ports: [
              { id: 'in', side: 'left', direction: 'in' },
              { id: 'out', side: 'right', direction: 'out' }
            ]
          }
        },
        inputPortId: 'in',
        outputPortId: 'out',
        // Keep the original service only on the upstream edge.
        upstream: {
          id: 'to-relay',
          label: 'Express',
          ...(service === undefined ? {} : { attributes: { service } })
        },
        downstream: { id: 'to-archive', label: 'Relay to archive' }
      }
      const result = planEdgeSplit(store, request, { ports })
      pending = result.ok ? result.plan : undefined
      if (result.ok)
        show(
          `Proposed edges ${request.upstream.id} and ${request.downstream.id}.`,
          {
            ok: result.ok
          }
        )
      else showFailure(result)
    },
    accept() {
      if (!pending) return
      const result = history.commitEdgeSplit(pending)
      pending = undefined
      if (result.ok)
        show('Relay inserted in one edit.', {
          ok: result.ok,
          operationCount: result.result.operationCount
        })
      else showFailure(result)
    },
    reject() {
      // Rejecting a proposal only discards the host's pending plan.
      pending = undefined
      show('Proposal rejected.')
    },
    simulateUpdate() {
      store.updateNodePosition('archive', { x: 118, y: 8 })
      show('The host moved Archive.')
    },
    undo() {
      const result = history.undo()
      show(result.ok ? 'Original delivery restored.' : result.message)
    },
    redo() {
      const result = history.redo()
      show(result.ok ? 'Split reapplied.' : result.message)
    },
    destroy() {
      unlisten()
      history.dispose()
      engine.destroy()
    }
  }
}
