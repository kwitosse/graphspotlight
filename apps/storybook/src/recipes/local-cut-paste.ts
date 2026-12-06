import {
  createGraphStore,
  type GraphId,
  type GraphStore
} from '@graphspotlight/core'
import {
  copySubgraph,
  planPasteSubgraph,
  type PastePlan
} from '@graphspotlight/editing'

// This synthetic Intake → Review workflow owns both areas of one store.
const intake = ['scan', 'pack'] as const
const reviewId = (id: GraphId) => 'review/' + String(id)

export function createCutFixture() {
  return createGraphStore({
    nodes: [
      {
        id: 'scan',
        label: 'Scan',
        position: { x: 0, y: 0 },
        attributes: { fill: '#a6d9c8', ports: [{ id: 'out', side: 'right' }] }
      },
      {
        id: 'pack',
        label: 'Pack',
        position: { x: 48, y: 0 },
        attributes: { ports: [{ id: 'in', side: 'left' }] }
      },
      { id: 'archive', label: 'Archive', position: { x: 160, y: 0 } }
    ],
    edges: [
      {
        id: 'route',
        source: 'scan',
        target: 'pack',
        directed: true,
        attributes: { sourcePort: 'out', targetPort: 'in', stroke: '#375b69' }
      }
    ]
  })
}

export function createLocalCut(store: GraphStore) {
  let pending: { version: number; plan: PastePlan } | undefined
  return {
    preview() {
      pending = undefined
      const version = store.getVersion()
      const copy = copySubgraph(store, intake, { externalEdges: 'reject' })
      if (!copy.ok) return { state: copy.reason } as const
      const { nodes, edges } = copy.clipboard
      // Copied store edges always carry IDs, including store-generated IDs.
      if (
        nodes.some(({ id }) => store.getNode(reviewId(id))) ||
        edges.some(({ id }) => id === undefined || store.getEdge(reviewId(id)))
      ) {
        return { state: 'collision' } as const
      }
      const plan = planPasteSubgraph(store, copy.clipboard, {
        createId: reviewId,
        offset: { x: 0, y: 80 }
      })
      pending = { version, plan }
      return {
        state: 'ready',
        nodes: [...plan.nodeIds],
        edges: [...plan.edgeIds]
      } as const
    },
    cancel() {
      pending = undefined
    },
    confirm() {
      const draft = pending
      pending = undefined
      if (!draft) return 'empty'
      if (store.getVersion() !== draft.version) return 'stale'
      try {
        store.applyBatch(
          [
            ...draft.plan.operations,
            ...intake.map((id) => ({ type: 'remove-node' as const, id }))
          ],
          { id: 'intake-to-review' }
        )
      } catch (error) {
        if (store.getVersion() === draft.version) throw error
        return 'committed-with-observer-error'
      }
      return 'committed'
    }
  }
}
