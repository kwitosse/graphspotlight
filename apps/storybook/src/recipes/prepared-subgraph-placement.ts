import {
  createGraphStore,
  type GraphStore,
  type Point
} from '@graphspotlight/core'
import {
  copySubgraph,
  createEditHistory,
  planPasteSubgraph,
  snapToGrid,
  type PastePlan
} from '@graphspotlight/editing'

export const placementTitle = 'Place a prepared subgraph with a preview'
export const grid = 32
export const initialAnchor = { x: 0, y: -64 } as const
const world = { left: -224, right: 224, top: -128, bottom: 128 }
const clearance = 28

const source = createGraphStore({
  nodes: [
    { id: 'relay-in', label: 'Intake', position: { x: 0, y: 0 } },
    { id: 'relay-out', label: 'Dispatch', position: { x: 64, y: 0 } },
    { id: 'relay-log', label: 'Log', position: { x: 64, y: 64 } }
  ],
  edges: [
    {
      id: 'kit-transfer',
      source: 'relay-in',
      target: 'relay-out',
      directed: true
    },
    {
      id: 'kit-record',
      source: 'relay-out',
      target: 'relay-log',
      directed: true
    }
  ]
})
const copied = copySubgraph(source, ['relay-in', 'relay-out', 'relay-log'], {
  externalEdges: 'reject'
})
if (!copied.ok) throw new Error(copied.message)
const kit = copied.clipboard

export function createPlacementGraph() {
  return createGraphStore({
    nodes: [
      { id: 'supply', label: 'Supply', position: { x: -160, y: -32 } },
      { id: 'gate', label: 'Fixed gate', position: { x: -64, y: -32 } },
      { id: 'archive', label: 'Archive', position: { x: 160, y: 80 } }
    ],
    edges: [
      { id: 'feed', source: 'supply', target: 'gate', directed: true },
      { id: 'keep-record', source: 'gate', target: 'archive', directed: true }
    ]
  })
}

interface DraftGeometry {
  readonly anchor: Readonly<Point>
  readonly nodes: readonly {
    readonly id: string
    readonly label: string
    readonly position: Readonly<Point>
  }[]
  readonly edges: readonly {
    readonly id: string
    readonly source: string
    readonly target: string
  }[]
}

type PlacementState = 'ready' | 'outside' | 'occupied' | 'invalid' | 'stale'

interface PlacementDraft {
  readonly state: PlacementState
  readonly geometry: DraftGeometry | null
}

export function createPreparedPlacement(store: GraphStore) {
  const history = createEditHistory(store)
  let draft: PlacementDraft | null = null
  let prepared: { version: number; plan: PastePlan } | null = null

  function preview(): PlacementDraft | null {
    return draft && prepared && prepared.version !== store.getVersion()
      ? { ...draft, state: 'stale' }
      : draft
  }

  function propose(point: Point) {
    prepared = null
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      draft = { state: 'invalid', geometry: null }
      return
    }

    // Snap the anchor once. Every node and internal edge follows one translation.
    const anchor = snapToGrid(point, grid)
    const plan = planPasteSubgraph(store, kit, { offset: anchor })
    const geometry: DraftGeometry = {
      anchor,
      nodes: plan.operations.flatMap((op) =>
        op.type === 'add-node' && op.node.position
          ? [
              {
                id: String(op.node.id),
                label: op.node.label ?? '',
                position: { ...op.node.position }
              }
            ]
          : []
      ),
      edges: plan.operations.flatMap((op) =>
        op.type === 'add-edge'
          ? [
              {
                id: String(op.edge.id),
                source: String(op.edge.source),
                target: String(op.edge.target)
              }
            ]
          : []
      )
    }
    const fixed = store.getNodes()
    const outside = geometry.nodes.some(
      ({ position: { x, y } }) =>
        x < world.left + clearance ||
        x > world.right - clearance ||
        y < world.top + clearance ||
        y > world.bottom - clearance
    )
    const occupied = geometry.nodes.some(({ position }) =>
      fixed.some(
        ({ position: other }) =>
          other !== null &&
          Math.hypot(position.x - other.x, position.y - other.y) < clearance
      )
    )
    draft = {
      state: outside ? 'outside' : occupied ? 'occupied' : 'ready',
      geometry
    }
    if (draft.state === 'ready')
      prepared = { version: store.getVersion(), plan }
  }

  function cancel() {
    draft = null
    prepared = null
  }

  return {
    history,
    preview,
    propose,
    cancel,
    confirm() {
      const current = preview()
      if (current?.state !== 'ready' || prepared === null)
        return current?.state ?? 'empty'
      const { plan } = prepared
      cancel()
      history.apply('Place relay kit', plan.operations)
      return 'placed'
    },
    inspect() {
      return {
        version: store.getVersion(),
        original: {
          nodes: kit.nodes.map(({ id }) => id),
          edges: kit.edges.map(({ id }) => id)
        },
        live: {
          nodes: store.getNodes().map(({ id, position }) => ({ id, position })),
          edges: store.getEdges().map(({ id, source, target, directed }) => ({
            id,
            source,
            target,
            directed
          }))
        },
        preview: preview(),
        history: history.getState()
      }
    }
  }
}
