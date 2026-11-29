import type {
  GraphId,
  GraphNode,
  GraphEdge,
  GraphSnapshot
} from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'
import type { FocusTarget } from './keyboard.js'

export type ExplorationTarget = Exclude<FocusTarget, null>

export interface GraphSearchOptions<NodeData = unknown, EdgeData = unknown> {
  readonly nodeText?: (node: GraphNode<NodeData>) => string
  readonly edgeText?: (edge: GraphEdge<EdgeData>) => string
  readonly nodeFilter?: (node: GraphNode<NodeData>) => boolean
  readonly edgeFilter?: (edge: GraphEdge<EdgeData>) => boolean
}

export interface GraphSearchResult {
  readonly key: string
  readonly target: ExplorationTarget
  readonly label: string
}

/** Pure, ordered AND-token search over source IDs, labels and edge endpoints. */
export function searchGraph<NodeData, EdgeData>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  query: string,
  options: GraphSearchOptions<NodeData, EdgeData> = {}
): readonly GraphSearchResult[] {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = (text: string) =>
    tokens.every((token) => text.toLowerCase().includes(token))
  return Object.freeze([
    ...graph.nodes
      .filter((node) => options.nodeFilter?.(node) ?? true)
      .filter((node) =>
        matches(
          `${node.id} ${node.label ?? ''} ${options.nodeText?.(node) ?? ''}`
        )
      )
      .map((node) =>
        Object.freeze({
          key: `node:${node.key}`,
          target: Object.freeze({ type: 'node' as const, nodeId: node.id }),
          label: node.label ?? String(node.id)
        })
      ),
    ...graph.edges
      .filter((edge) => options.edgeFilter?.(edge) ?? true)
      .filter((edge) =>
        matches(
          `${edge.id} ${edge.label ?? ''} ${edge.source} ${edge.target} ${options.edgeText?.(edge) ?? ''}`
        )
      )
      .map((edge) =>
        Object.freeze({
          key: `edge:${edge.key}`,
          target: Object.freeze({ type: 'edge' as const, edgeId: edge.id }),
          label:
            edge.label ??
            `${edge.source} ${edge.directed ? '→' : '—'} ${edge.target} (${edge.id})`
        })
      )
  ])
}

/** Structural bridge: GraphEngine satisfies this without an engine dependency. */
export interface ExplorationHost<NodeData = unknown, EdgeData = unknown> {
  snapshot(): GraphSnapshot<NodeData, EdgeData>
  getViewState():
    | {
        readonly status: 'current'
        readonly snapshot: GraphSnapshot<NodeData, EdgeData>
      }
    | { readonly status: 'stale' }
  getInteractionState(): InteractionRenderState
  setInteractionState(state: InteractionRenderState): unknown
}

export interface ExplorationItem extends GraphSearchResult {
  readonly visible: boolean
  readonly hiddenReason: string | null
  readonly selected: boolean
  readonly focused: boolean
}

export interface ExplorationState {
  readonly query: string
  readonly items: readonly ExplorationItem[]
  readonly visibleCount: number
  readonly hiddenCount: number
  readonly selectedCount: number
  readonly focus: FocusTarget
  readonly stale: boolean
  readonly announcement: string
}

export interface GraphExplorationOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphSearchOptions<NodeData, EdgeData> {
  /** Notify on source, view and interaction changes; return listener cleanup. */
  readonly subscribe?: (refresh: () => void) => () => void
}

export interface GraphExploration {
  getState(): ExplorationState
  setQuery(query: string): void
  refresh(): void
  focus(target: ExplorationTarget): boolean
  select(target: ExplorationTarget, selected?: boolean): boolean
  subscribe(listener: (state: ExplorationState) => void): () => void
  destroy(): void
}

function targetKey(target: ExplorationTarget): string {
  return target.type === 'node'
    ? `node:${target.nodeId}`
    : `edge:${target.edgeId}`
}

function focusedTarget(state: InteractionRenderState): FocusTarget {
  if (state.focusedNodeId !== null)
    return { type: 'node', nodeId: state.focusedNodeId }
  if (state.focusedEdgeId !== null)
    return { type: 'edge', edgeId: state.focusedEdgeId }
  return null
}

/** Source-aware search, selection and logical focus, independent of DOM/React. */
export function createGraphExploration<NodeData, EdgeData>(
  host: ExplorationHost<NodeData, EdgeData>,
  options: GraphExplorationOptions<NodeData, EdgeData> = {}
): GraphExploration {
  let query = ''
  let disposed = false
  let refreshing = false
  let pending = false
  let state: ExplorationState
  let previousOrder: readonly string[] = []
  let previousSyntheticKeys = new Set<string>()
  let signature = ''
  const listeners = new Set<(state: ExplorationState) => void>()

  function assertActive() {
    if (disposed) throw new Error('Graph exploration has been destroyed.')
  }

  function refresh() {
    if (disposed) return
    if (refreshing) {
      pending = true
      return
    }
    refreshing = true
    try {
      for (let pass = 0; pass < 16; pass++) {
        pending = false
        refreshOnce()
        if (!pending || disposed) return
      }
      throw new Error(
        'Graph exploration refresh did not settle after 16 notifications.'
      )
    } finally {
      refreshing = false
      pending = false
    }
  }

  function refreshOnce() {
    const source = host.snapshot()
    const view = host.getViewState()
    const all = searchGraph(source, '')
    const sourceKeys = new Set(all.map((item) => item.key))
    const visible =
      view.status === 'current' ? searchGraph(view.snapshot, '') : []
    const visibleKeys = new Set(visible.map((item) => item.key))
    if (view.status === 'current')
      previousSyntheticKeys = new Set(
        visible
          .filter((item) => !sourceKeys.has(item.key))
          .map((item) => item.key)
      )
    const validKeys = new Set([
      ...sourceKeys,
      ...visibleKeys,
      ...(view.status === 'stale' ? previousSyntheticKeys : [])
    ])
    const candidates = [
      ...all,
      ...visible.filter((item) => !sourceKeys.has(item.key))
    ]
    const current = host.getInteractionState()
    let focus = focusedTarget(current)
    if (
      focus !== null &&
      !validKeys.has(targetKey(focus)) &&
      view.status === 'stale'
    )
      focus = null
    if (
      focus !== null &&
      view.status === 'current' &&
      !visibleKeys.has(targetKey(focus))
    ) {
      const previousIndex = Math.max(0, previousOrder.indexOf(targetKey(focus)))
      const ordered = candidates.filter((item) => visibleKeys.has(item.key))
      const next =
        ordered.find((item) => candidates.indexOf(item) >= previousIndex) ??
        ordered.at(-1)
      focus = next?.target ?? null
    }
    const selectedNodeIds = current.selectedNodeIds.filter((id) =>
      validKeys.has(`node:${id}`)
    )
    const selectedEdgeIds = current.selectedEdgeIds.filter((id) =>
      validKeys.has(`edge:${id}`)
    )
    const reconciled = {
      ...current,
      focusedNodeId: focus?.type === 'node' ? focus.nodeId : null,
      focusedEdgeId: focus?.type === 'edge' ? focus.edgeId : null,
      selectedNodeIds,
      selectedEdgeIds
    }
    if (JSON.stringify(reconciled) !== JSON.stringify(current))
      host.setInteractionState(reconciled)
    previousOrder = candidates.map((item) => item.key)
    const selectedNodes = new Set(selectedNodeIds.map(String))
    const selectedEdges = new Set(selectedEdgeIds.map(String))
    const focusKey = focus === null ? null : targetKey(focus)
    const items = Object.freeze(
      searchGraph(source, query, options).map((item) => {
        const visible = visibleKeys.has(item.key)
        return Object.freeze({
          ...item,
          visible,
          hiddenReason: visible
            ? null
            : view.status === 'stale'
              ? 'View unavailable: resolve the filter error.'
              : 'Hidden by the current view filters or grouping.',
          selected:
            item.target.type === 'node'
              ? selectedNodes.has(String(item.target.nodeId))
              : selectedEdges.has(String(item.target.edgeId)),
          focused: item.key === focusKey
        })
      })
    )
    const visibleCount = items.filter((item) => item.visible).length
    const hiddenCount = items.length - visibleCount
    const selectedCount = selectedNodeIds.length + selectedEdgeIds.length
    const focusLabel = candidates.find((item) => item.key === focusKey)?.label
    const nextState = Object.freeze({
      query,
      items,
      visibleCount,
      hiddenCount,
      selectedCount,
      focus: focus === null ? null : Object.freeze({ ...focus }),
      stale: view.status === 'stale',
      announcement: `${items.length} matches: ${visibleCount} visible, ${hiddenCount} hidden. ${selectedCount} selected.${focusLabel ? ` Focused ${focusLabel}.` : ''}${view.status === 'stale' ? ' View unavailable.' : ''}`
    })
    const nextSignature = JSON.stringify(nextState)
    state = nextState
    if (signature !== nextSignature) {
      signature = nextSignature
      for (const listener of [...listeners]) listener(state)
    }
  }
  refresh()
  const unsubscribe = options.subscribe?.(refresh)

  function resolve(target: ExplorationTarget): ExplorationTarget | undefined {
    refresh()
    const view = host.getViewState()
    if (view.status === 'stale') return undefined
    const key = targetKey(target)
    if (!searchGraph(view.snapshot, '').some((item) => item.key === key))
      return undefined
    return searchGraph(host.snapshot(), '').find((item) => item.key === key)
      ?.target
  }

  return {
    getState() {
      assertActive()
      return state
    },
    refresh,
    setQuery(next) {
      assertActive()
      query = next
      refresh()
    },
    focus(target) {
      assertActive()
      const item = resolve(target)
      if (!item) return false
      const current = host.getInteractionState()
      const focused = focusedTarget(current)
      if (focused === null || targetKey(focused) !== targetKey(item)) {
        host.setInteractionState({
          ...current,
          focusedNodeId: item.type === 'node' ? item.nodeId : null,
          focusedEdgeId: item.type === 'edge' ? item.edgeId : null
        })
      }
      refresh()
      return true
    },
    select(target, selected) {
      assertActive()
      const item = resolve(target)
      if (!item) return false
      const current = host.getInteractionState()
      const field = item.type === 'node' ? 'selectedNodeIds' : 'selectedEdgeIds'
      const id = item.type === 'node' ? item.nodeId : item.edgeId
      const ids: readonly GraphId[] = current[field]
      const has = ids.some((candidate) => String(candidate) === String(id))
      const include = selected ?? !has
      if (include !== has)
        host.setInteractionState({
          ...current,
          [field]: include
            ? [...ids, id]
            : ids.filter((candidate) => String(candidate) !== String(id))
        })
      refresh()
      return true
    },
    subscribe(listener) {
      assertActive()
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    destroy() {
      if (disposed) return
      disposed = true
      unsubscribe?.()
      listeners.clear()
    }
  }
}
