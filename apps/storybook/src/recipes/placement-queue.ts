import {
  createGraphEngine,
  createLayoutUpdateController,
  type LayoutUpdateInsertionOptions,
  type LayoutUpdateLimits,
  type LayoutUpdateState
} from '@graphspotlight/engine'
import type { LocalInsertionLimits } from '@graphspotlight/layouts'

export type QueueCase =
  'place' | 'cancel job' | 'obsolete' | 'limited' | 'disabled'

function summary({
  revision,
  mode,
  status,
  reason,
  message,
  sourceVersion,
  viewVersion,
  addedCount,
  movedCount,
  addedNodeIds,
  movedNodeIds,
  insertion
}: LayoutUpdateState) {
  return {
    revision,
    mode,
    status,
    reason,
    message,
    sourceVersion,
    viewVersion,
    addedCount,
    movedCount,
    addedNodeIds,
    movedNodeIds,
    insertion
  }
}

export async function inspectPlacementQueue(mode: QueueCase) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -60, y: 0 } },
        { id: 'storage', label: 'Storage', position: { x: 115, y: 20 } }
      ],
      edges: [{ id: 'base', source: 'gateway', target: 'storage' }]
    },
    viewId: 'processing-services',
    viewFilters: [
      {
        id: 'hide-retired',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'retired'
      }
    ]
  })
  const limits: LayoutUpdateLimits = {
    nodes: mode === 'limited' ? 2 : 12,
    edges: 12,
    pendingNodes: 8,
    movableNodes: 6,
    requests: 6,
    visits: 500,
    iterations: 16,
    queueMs: 12,
    timeoutMs: 1500
  }
  const insertionLimits: LocalInsertionLimits = {
    nodes: 12,
    edges: 12,
    movableNodes: 6,
    components: 4,
    candidatesPerComponent: 64,
    candidates: 80,
    repairRounds: 4,
    pairChecks: 1000,
    stationaryPairChecks: 1000
  }
  const insertion: LayoutUpdateInsertionOptions = {
    candidateStep: 18,
    maxLocalDisplacement: 0,
    limits: insertionLimits
  }
  const observerErrors: string[] = []
  const historic: ReturnType<typeof summary>[] = []
  const placement = createLayoutUpdateController(engine, {
    id: 'neighborhood-queue',
    mode: 'new-nodes',
    fixedNodeIds: ['gateway'],
    controlledNodeIds: ['storage'],
    origin: { x: 0, y: 70 },
    regions: [
      {
        nodeKeys: ['worker'],
        bounds: {
          minX: -45,
          minY: 55,
          maxX: 125,
          maxY: 195,
          width: 170,
          height: 140
        }
      }
    ],
    limits,
    insertion,
    measureNodes: { padding: 4 },
    onObserverError(error) {
      observerErrors.push(
        error instanceof Error ? error.message : String(error)
      )
    }
  })
  const off = placement.subscribe((state) => {
    historic.push(summary(state))
    if (state.status === 'pending' && mode === 'place')
      throw new Error(
        'Example listener could not display its pending indicator.'
      )
  })
  const context = new AbortController()
  try {
    engine.store.addNode({ id: 'worker', label: 'Worker' })
    engine.store.addEdge({ id: 'queue', source: 'gateway', target: 'worker' })
    engine.updateNodeMeasurements([{ id: 'worker', width: 42, height: 30 }])
    if (mode === 'disabled') {
      placement.disable()
      const disabled = summary(placement.getState())
      let rejected: string | undefined
      try {
        placement.request({ addedNodeIds: ['worker'] })
      } catch (error) {
        if (!(error instanceof Error)) throw error
        rejected = error.message
      }
      placement.enable()
      return {
        mode,
        result: disabled,
        after: placement.getState().status,
        rejected,
        positions: engine
          .snapshot()
          .nodes.map(({ id, position }) => ({ id, position }))
      }
    }
    let current = true
    const job = placement.request({
      kind: 'new-nodes',
      addedNodeIds: ['worker'],
      anchorNodeId: 'gateway',
      signal: context.signal,
      isCurrent: () => current
    })
    if (mode === 'cancel job') job.cancel()
    if (mode === 'obsolete') current = false
    const result = await job.finished
    return {
      mode,
      result: summary(result),
      after: placement.getState().status,
      historic,
      observerErrors,
      positions: engine
        .snapshot()
        .nodes.map(({ id, position }) => ({ id, position }))
    }
  } finally {
    off()
    placement.dispose()
    engine.destroy()
  }
}
