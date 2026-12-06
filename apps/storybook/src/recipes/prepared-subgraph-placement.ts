import {
  createGraphStore,
  type GraphBatchOperation,
  type GraphEdge,
  type GraphId,
  type GraphNode,
  type GraphStore,
  type Point
} from '@graphspotlight/core'
import {
  copySubgraph,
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

interface PlacementStep {
  readonly graphRevision: number
  readonly plan: PastePlan
  readonly geometry: DraftGeometry
  owned: {
    readonly nodes: readonly GraphNode[]
    readonly edges: readonly GraphEdge[]
  } | null
}

const placementLabel = 'Place relay kit'
const refusals = {
  stale: 'The saved placement no longer matches this graph.',
  occupied: 'A fixed node occupies this location. Free it before retrying.',
  'id-conflict': 'A saved placement ID is in use. Free it before retrying.',
  busy: 'The placement batch is still publishing.',
  empty: 'No placement step to replay.'
} as const

export const placementWarnings = {
  'host-conflict':
    'The batch committed, then a host change affected the placement.',
  'observer-error': 'The batch committed, but a host observer failed.'
} as const

type Refusal = keyof typeof refusals
type Warning = keyof typeof placementWarnings
type ReplayResult =
  | { readonly ok: true; readonly warning: Warning | undefined }
  | { readonly ok: false; readonly reason: Refusal; readonly message: string }

function refuse(reason: Refusal): ReplayResult {
  return { ok: false, reason, message: refusals[reason] }
}

// Topology changes can renumber a record's index. Its immutable attributes
// object still identifies the original insertion unless the record was replaced.
function sameNode(current: GraphNode | undefined, original: GraphNode) {
  return (
    current?.attributes === original.attributes &&
    current.position === original.position &&
    current.label === original.label &&
    current.data === original.data
  )
}

function sameEdge(current: GraphEdge | undefined, original: GraphEdge) {
  return (
    current?.attributes === original.attributes &&
    current.source === original.source &&
    current.target === original.target &&
    current.directed === original.directed &&
    current.label === original.label &&
    current.data === original.data
  )
}

export function createPreparedPlacement(store: GraphStore) {
  const undoStack: PlacementStep[] = []
  const redoStack: PlacementStep[] = []
  const listeners = new Set<(state: ReturnType<typeof historyState>) => void>()
  let publishing = false
  let draft: PlacementDraft | null = null
  let prepared: { version: number; step: PlacementStep } | null = null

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
    const anchor = Object.freeze(snapToGrid(point, grid))
    const plan = planPasteSubgraph(store, kit, { offset: anchor })
    const geometry: DraftGeometry = Object.freeze({
      anchor,
      nodes: Object.freeze(
        plan.operations.flatMap((op) =>
          op.type === 'add-node' && op.node.position
            ? [
                Object.freeze({
                  id: String(op.node.id),
                  label: op.node.label ?? '',
                  position: Object.freeze({ ...op.node.position })
                })
              ]
            : []
        )
      ),
      edges: Object.freeze(
        plan.operations.flatMap((op) =>
          op.type === 'add-edge'
            ? [
                Object.freeze({
                  id: String(op.edge.id),
                  source: String(op.edge.source),
                  target: String(op.edge.target)
                })
              ]
            : []
        )
      )
    })
    draft = Object.freeze({ state: location(geometry), geometry })
    if (draft.state === 'ready')
      prepared = {
        version: store.getVersion(),
        step: {
          graphRevision: store.getGraphReplacementVersion(),
          plan,
          geometry,
          owned: null
        }
      }
  }

  function location(
    geometry: DraftGeometry,
    ignoreKit = false
  ): PlacementState {
    const fixed = store
      .getNodes()
      .filter(
        (node) => !ignoreKit || !geometry.nodes.some(({ id }) => node.id === id)
      )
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
    return outside ? 'outside' : occupied ? 'occupied' : 'ready'
  }

  function historyState() {
    return Object.freeze({
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      undoLabel: undoStack.length > 0 ? placementLabel : null,
      redoLabel: redoStack.length > 0 ? placementLabel : null,
      undoCount: undoStack.length,
      redoCount: redoStack.length,
      recording: false
    })
  }

  function apply(
    operations: readonly GraphBatchOperation[],
    label: string,
    finish: () => void
  ): Warning | undefined {
    publishing = true
    const before = store.getVersion()
    let warning: Warning | undefined
    try {
      try {
        store.applyBatch(operations, { id: `graphora-history:${label}` })
      } catch (error) {
        // GraphStore increments the version before invoking external listeners.
        if (store.getVersion() === before) throw error
        warning = 'observer-error'
      }
      finish()
      // History observers see completed state, with no callback between the
      // placement checks and the actual graph mutation.
      const state = historyState()
      for (const listener of [...listeners]) {
        try {
          listener(state)
        } catch {
          warning ??= 'observer-error'
        }
      }
      return warning
    } finally {
      publishing = false
    }
  }

  function readInserted(step: PlacementStep): PlacementStep['owned'] {
    // The caller has already verified that no published write could replace
    // these records. The fixture only uses plain nodes and directed links.
    const nodes = step.geometry.nodes.flatMap(({ id, label, position }) => {
      const node = store.getNode(id)
      return node?.label === label &&
        node.position?.x === position.x &&
        node.position.y === position.y &&
        node.data === undefined &&
        Object.keys(node.attributes).length === 0
        ? [node]
        : []
    })
    const edges = step.geometry.edges.flatMap(({ id, source, target }) => {
      const edge = store.getEdge(id)
      return edge?.source === source &&
        edge.target === target &&
        edge.directed &&
        edge.label === undefined &&
        edge.data === undefined &&
        Object.keys(edge.attributes).length === 0
        ? [edge]
        : []
    })
    return step.graphRevision === store.getGraphReplacementVersion() &&
      nodes.length === step.geometry.nodes.length &&
      edges.length === step.geometry.edges.length
      ? { nodes, edges }
      : null
  }

  function canRemove(
    step: PlacementStep,
    owned: NonNullable<PlacementStep['owned']>
  ) {
    return (
      step.graphRevision === store.getGraphReplacementVersion() &&
      owned.edges.every((edge) => sameEdge(store.getEdge(edge.id), edge)) &&
      owned.nodes.every(
        (node) =>
          sameNode(store.getNode(node.id), node) &&
          store
            .getIncidentEdges(node.id)
            .every((edge) => owned.edges.some(({ id }) => id === edge.id))
      )
    )
  }

  function insert(
    step: PlacementStep,
    label: string,
    updateHistory: () => void
  ) {
    // The batch commits before observers run. Account for every subsequent
    // version before treating the live records as the kit's own insertions.
    const insertionVersion = store.getVersion() + 1
    const kitNodes = new Set(step.geometry.nodes.map(({ id }) => id))
    const kitEdges = new Set(step.geometry.edges.map(({ id }) => id))
    const otherNode = (id: GraphId) => !kitNodes.has(String(id))
    const otherEdge = (id: GraphId) => !kitEdges.has(String(id))
    const disjointWrites = new Set<number>()
    const otherEdgeRemovalVersions = new Set<number>()
    const stop = store.onAny((event) => {
      if (event.version <= insertionVersion) return
      switch (event.type) {
        case 'node:added':
        case 'node:updated':
        case 'node:position-updated':
          if (!otherNode(event.nodeId)) return
          break
        case 'node:positions-updated':
          if (!event.nodeIds.every(otherNode)) return
          break
        case 'node:removed':
          if (
            !otherNode(event.nodeId) ||
            !event.removedEdgeIds.every(otherEdge)
          )
            return
          break
        case 'edge:added':
        case 'edge:updated':
          if (!otherEdge(event.edgeId)) return
          break
        case 'edge:removed':
          // A cascading node removal also emits edge:removed for each link.
          // An individual link cannot vouch for the rest of that commit.
          if (otherEdge(event.edgeId))
            otherEdgeRemovalVersions.add(event.version)
          return
        case 'graph:changed':
          if (
            event.reason !== 'edge:remove' ||
            !otherEdgeRemovalVersions.has(event.version)
          )
            return
          break
        case 'graph:batch-applied':
          if (
            !event.affectedNodeIds.every(otherNode) ||
            !event.affectedEdgeIds.every(otherEdge)
          )
            return
          break
        default:
          return
      }
      disjointWrites.add(event.version)
    })
    let warning: Warning | undefined
    try {
      warning = apply(step.plan.operations, label, () => {
        updateHistory()
        step.owned =
          store.getVersion() - insertionVersion === disjointWrites.size
            ? readInserted(step)
            : null
        undoStack.push(step)
      })
    } finally {
      stop()
    }
    if (
      !step.owned ||
      !canRemove(step, step.owned) ||
      location(step.geometry, true) !== 'ready'
    )
      return 'host-conflict'
    return warning
  }

  function undo(): ReplayResult {
    if (publishing) return refuse('busy')
    const step = undoStack.at(-1)
    if (!step?.owned) return refuse(step ? 'stale' : 'empty')
    const { owned } = step
    if (!canRemove(step, owned)) return refuse('stale')
    const operations: GraphBatchOperation[] = [
      ...owned.edges.map(({ id }) => ({ type: 'remove-edge' as const, id })),
      ...owned.nodes.map(({ id }) => ({ type: 'remove-node' as const, id }))
    ]
    const warning = apply(operations, 'undo', () => {
      undoStack.pop()
      redoStack.push(step)
    })
    return { ok: true, warning }
  }

  function redo(): ReplayResult {
    if (publishing) return refuse('busy')
    const step = redoStack.at(-1)
    if (!step) return refuse('empty')
    if (step.graphRevision !== store.getGraphReplacementVersion())
      return refuse('stale')
    if (
      step.geometry.nodes.some(({ id }) => store.getNode(id)) ||
      step.geometry.edges.some(({ id }) => store.getEdge(id))
    )
      return refuse('id-conflict')
    if (location(step.geometry) !== 'ready') return refuse('occupied')
    const warning = insert(step, 'redo', () => {
      redoStack.pop()
    })
    return { ok: true, warning }
  }

  function cancel() {
    draft = null
    prepared = null
  }

  return {
    history: {
      getState: historyState,
      undo,
      redo,
      onChange(listener: (state: ReturnType<typeof historyState>) => void) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      dispose() {
        listeners.clear()
      }
    },
    preview,
    propose,
    cancel,
    confirm() {
      if (publishing) return 'busy'
      const current = preview()
      if (current?.state !== 'ready' || prepared === null)
        return current?.state ?? 'empty'
      const { step } = prepared
      cancel()
      const warning = insert(step, placementLabel, () => {
        if (undoStack.at(-1)?.graphRevision !== step.graphRevision)
          undoStack.length = 0
        redoStack.length = 0
      })
      return warning ?? 'placed'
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
        history: historyState()
      }
    }
  }
}
