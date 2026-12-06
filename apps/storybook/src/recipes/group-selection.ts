import {
  createGraphStore,
  type GraphBatchOperation,
  type GraphId,
  type GraphNode,
  type GraphStore
} from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'

// These attributes and rules belong to this example's application.
function isGroup(node: GraphNode) {
  return node.attributes.group === true
}

function parentId(node: GraphNode) {
  const parent = node.attributes.parent
  if (parent === undefined) return null
  if (
    typeof parent === 'string' ||
    (typeof parent === 'number' && Number.isFinite(parent))
  )
    return String(parent)
}

type Failure = {
  readonly status:
    'empty' | 'invalid' | 'locked' | 'cycle' | 'hidden' | 'stale' | 'unchanged'
  readonly message: string
}
type Move = { readonly id: GraphId; readonly from: string | null }
type Preview = {
  readonly target: GraphId
  readonly moves: readonly Move[]
}

export function createGroupAssignment(store: GraphStore) {
  const history = createEditHistory(store, { limit: 1 })
  let selected: readonly GraphId[] = []
  let rejectedSelection: {
    readonly status: 'invalid'
    readonly message: string
  } | null = null
  let hidden = new Set<string>()
  let visibilityVersion = 0
  let pending: {
    preview: Preview
    sourceVersion: number
    visibilityVersion: number
    parents: ReadonlyMap<GraphId, string | null>
  } | null = null
  let previousParents: ReadonlyMap<GraphId, string | null> | null = null
  const unsubscribe = store.onAny(({ type }) => {
    if (type === 'graph:loaded' || type === 'graph:cleared') {
      selected = []
      rejectedSelection = null
    } else if (type === 'graph:batch-applied' || type === 'node:removed')
      selected = selected.filter((id) => store.getNode(id) !== undefined)
  })

  function selection() {
    const nodes = selected.flatMap((id) => {
      const node = store.getNode(id)
      return node === undefined ? [] : [node.id]
    })
    return {
      source: nodes,
      visible: nodes.filter((id) => !hidden.has(String(id)))
    }
  }

  function ancestry(
    start: GraphNode,
    selectedKeys: ReadonlySet<string>,
    parents: Map<GraphId, string | null>
  ): Failure | undefined {
    const seen = new Set<string>()
    let current: GraphNode | undefined = start
    while (current !== undefined) {
      if (!isGroup(current))
        return { status: 'invalid', message: 'A parent must refer to a group.' }
      if (seen.has(current.key) || selectedKeys.has(current.key))
        return {
          status: 'cycle',
          message:
            'A group cannot move inside itself or one of its descendants. Select separate branches.'
        }
      if (current.attributes.locked === true)
        return { status: 'locked', message: 'A group on this path is locked.' }
      seen.add(current.key)
      const parent = parentId(current)
      if (parent === undefined)
        return {
          status: 'invalid',
          message: 'A group on this path has an invalid parent ID.'
        }
      parents.set(current.id, parent)
      if (parent === null) break
      current = store.getNode(parent)
      if (current === undefined)
        return {
          status: 'invalid',
          message: 'A group on this path has a missing parent.'
        }
    }
  }

  function propose(
    targetId: GraphId
  ): { readonly status: 'preview'; readonly preview: Preview } | Failure {
    pending = null
    if (rejectedSelection) return rejectedSelection
    const { source, visible } = selection()
    if (source.length === 0)
      return {
        status: 'empty',
        message: 'Select nodes before preparing a move.'
      }
    if (visible.length !== source.length || hidden.has(String(targetId)))
      return {
        status: 'hidden',
        message: 'Show the entire selection and destination before moving.'
      }

    const target = store.getNode(targetId)
    if (target === undefined || !isGroup(target))
      return {
        status: 'invalid',
        message: 'Choose an existing destination group.'
      }
    const selectedKeys = new Set(source.map(String))
    const parents = new Map<GraphId, string | null>()
    const targetIssue = ancestry(target, selectedKeys, parents)
    if (targetIssue) return targetIssue

    const moves: Move[] = []
    for (const id of source) {
      const node = store.getNode(id)!
      if (node.attributes.locked === true)
        return { status: 'locked', message: 'A selected item is locked.' }
      const from = parentId(node)
      if (from === undefined)
        return {
          status: 'invalid',
          message: 'A selected item has an invalid parent ID.'
        }
      if (from !== null) {
        const parent = store.getNode(from)
        if (parent === undefined)
          return {
            status: 'invalid',
            message: 'A selected item has a missing parent.'
          }
        const sourceIssue = ancestry(parent, selectedKeys, parents)
        if (sourceIssue) return sourceIssue
      }
      if (from !== target.key) moves.push(Object.freeze({ id: node.id, from }))
    }
    if (moves.length === 0)
      return {
        status: 'unchanged',
        message: 'The selection is already in this group.'
      }
    const preview = Object.freeze({
      target: target.id,
      moves: Object.freeze(moves)
    })
    pending = {
      preview,
      sourceVersion: store.getVersion(),
      visibilityVersion,
      parents
    }
    return { status: 'preview', preview }
  }

  function confirm() {
    const candidate = pending
    pending = null
    if (rejectedSelection) return rejectedSelection
    if (!candidate)
      return {
        status: 'empty',
        message: 'Prepare a move before confirming.'
      } as const
    if (
      candidate.sourceVersion !== store.getVersion() ||
      candidate.visibilityVersion !== visibilityVersion
    )
      return {
        status: 'stale',
        message: 'The graph or visibility changed. Prepare the move again.'
      } as const
    const operations = candidate.preview.moves.map(
      ({ id }): GraphBatchOperation => ({
        type: 'update-node-attributes',
        id,
        attributes: { parent: candidate.preview.target },
        mode: 'merge'
      })
    )
    const result = history.apply('Assign selected nodes', operations)
    previousParents = candidate.parents
    return { status: 'applied', result } as const
  }

  function replay(direction: 'undo' | 'redo') {
    pending = null
    const state = history.getState()
    if (direction === 'undo' ? state.canUndo : state.canRedo) {
      for (const [id, parent] of previousParents ?? []) {
        const group = store.getNode(id)
        if (
          !group ||
          !isGroup(group) ||
          group.attributes.locked === true ||
          parentId(group) !== parent
        )
          return {
            ok: false,
            reason: 'group-changed',
            message:
              'A group on the recorded path changed. History cannot restore this move.'
          } as const
      }
    }
    return history[direction]()
  }

  return {
    selection,
    select(ids: readonly GraphId[]) {
      pending = null
      const next = new Map<string, GraphId>()
      for (const id of ids) {
        const node = store.getNode(id)
        if (!node) {
          rejectedSelection = Object.freeze({
            status: 'invalid',
            message: `Node "${String(id)}" is unavailable. The previous selection is kept. Change the selection before preparing a move.`
          })
          return rejectedSelection
        }
        next.set(node.key, node.id)
      }
      selected = [...next.values()]
      rejectedSelection = null
      return { status: 'selected' } as const
    },
    setHidden(ids: readonly GraphId[]) {
      const next = new Set(ids.map(String))
      if (
        next.size === hidden.size &&
        [...next].every((key) => hidden.has(key))
      )
        return
      hidden = next
      visibilityVersion++
    },
    propose,
    confirm,
    cancel() {
      pending = null
    },
    getHistory: () => history.getState(),
    undo: () => replay('undo'),
    redo: () => replay('redo'),
    dispose() {
      unsubscribe()
      history.dispose()
    }
  }
}

export function createGroupAssignmentExample() {
  const store = createGraphStore({
    nodes: [
      {
        id: 'platform',
        label: 'Platform',
        attributes: { group: true },
        position: { x: -118, y: -60 }
      },
      {
        id: 'billing',
        label: 'Billing',
        attributes: { group: true, parent: 'platform' },
        position: { x: -30, y: -60 }
      },
      {
        id: 'secure',
        label: 'Secure',
        attributes: { group: true, locked: true, parent: 'platform' },
        position: { x: 105, y: -60 }
      },
      {
        id: 'staging',
        label: 'Staging',
        attributes: { group: true },
        position: { x: 46, y: -60 }
      },
      { id: 1, label: 'API', position: { x: -116, y: 18 } },
      {
        id: 'cache',
        label: 'Cache',
        attributes: { parent: 'staging', tier: 'warm' },
        position: { x: -39, y: 60 }
      },
      {
        id: 'ledger',
        label: 'Ledger',
        attributes: { parent: 'billing' },
        position: { x: 39, y: 18 }
      },
      { id: 'audit', label: 'Audit', position: { x: 117, y: 60 } }
    ],
    edges: [
      { id: 'read', source: 1, target: 'cache' },
      { id: 'charge', source: 1, target: 'ledger' },
      { id: 'audit-log', source: 'ledger', target: 'audit' }
    ]
  })
  return { store, assignment: createGroupAssignment(store) }
}
