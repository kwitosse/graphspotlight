import {
  captureSavedView,
  parseSavedView,
  restoreSavedView,
  type GraphEngine,
  type GraphViewFilter,
  type GraphViewGroup,
  type GraphViewGrouping,
  type SavedView,
  type SavedViewFilterCodec,
  type SavedViewOptions
} from '@graphspotlight/engine'
import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'

/**
 * Group scope recipe (GAP-I15): enter one nested group as its own view and
 * return to the exact previous context.
 *
 * The recipe composes public engine contracts only:
 * - scope = one extra node filter, evaluated after the application's filters,
 *   so the visible result is the explicit intersection "user filters AND group
 *   members (including nested sub-groups)";
 * - context = a SavedView captured before entering and restored on Back, so
 *   camera, filters, collapse state, selection and focus come back unchanged;
 * - source data, group membership and main-graph positions are never written.
 */

export const GROUP_SCOPE_FILTER_ID = 'graphora-recipe.group-scope'
export const GROUP_SCOPE_CODEC_ID = 'graphora-recipe.group-scope.v1'

export interface GroupScopeCrumb {
  readonly groupId: string
  readonly label: string
}

export interface GroupScopeChild {
  readonly groupId: string
  readonly label: string
  /** Source nodes in this group and its descendants. */
  readonly memberCount: number
  /** Members that also pass the application's own filters. */
  readonly visibleMemberCount: number
}

export interface GroupScopeBoundaryEdge {
  readonly edgeId: GraphId
  readonly sourceId: GraphId
  readonly targetId: GraphId
  readonly directed: boolean
  /** `outgoing`: source is inside the scope; `incoming`: target is inside. */
  readonly direction: 'outgoing' | 'incoming'
  readonly insideNodeId: GraphId
  readonly outsideNodeId: GraphId
  readonly outsideLabel: string
}

export type GroupScopeStatus =
  'overview' | 'scoped' | 'empty-group' | 'filtered-empty'

export interface GroupScopeState {
  readonly status: GroupScopeStatus
  /** `null` while the overview is shown. */
  readonly scope: GroupScopeCrumb | null
  /** Ancestors from the root group to the current scope (inclusive). */
  readonly path: readonly GroupScopeCrumb[]
  /** Sub-groups one level below the scope (root groups in the overview). */
  readonly children: readonly GroupScopeChild[]
  readonly memberIds: readonly GraphId[]
  readonly visibleMemberIds: readonly GraphId[]
  /** Visible edges whose endpoints are both inside the scope. */
  readonly insideEdgeIds: readonly GraphId[]
  /**
   * Original edges crossing the scope border that the application's filters
   * already allow. Hidden edges or hidden outside endpoints are never listed.
   */
  readonly boundaryEdges: readonly GroupScopeBoundaryEdge[]
  /** Saved contexts available for Back. */
  readonly depth: number
  readonly message: string
  /** Explanations for saved IDs that no longer exist. Cleared on next action. */
  readonly notices: readonly string[]
}

export interface GroupScopeControllerOptions<N, E> {
  readonly groups: readonly GraphViewGroup[]
  /** Codecs for the application's own filters, as used for saved views. */
  readonly savedView?: SavedViewOptions<N, E>
  /** World-unit padding around the scope when the camera fits it. */
  readonly fitPadding?: number
}

export interface GroupScopeController<N, E> {
  getState(): GroupScopeState
  subscribe(listener: (state: GroupScopeState) => void): () => void
  /** Enter a group from the current view; the current context is saved. */
  enter(groupId: string): GroupScopeState
  /** Restore the previously saved context (one level up). */
  back(): GroupScopeState
  /** Breadcrumb navigation: `null` = overview, otherwise a group on the path. */
  goTo(groupId: string | null): GroupScopeState
  /** Replace the application filters while keeping the active scope last. */
  setUserFilters(filters: readonly GraphViewFilter<N, E>[]): GroupScopeState
  /** Reloaded or edited group definitions; an active scope is re-resolved. */
  setGroups(groups: readonly GraphViewGroup[]): GroupScopeState
  /** Group ID behind a visible node, for pointer/keyboard entry. */
  groupForViewNode(nodeIdOrKey: GraphId): string | null
  /** Serialize the navigation stack (current view + Back contexts). */
  capture(): GroupScopeSnapshot
  /** Restore a serialized navigation stack against current data and groups. */
  restore(snapshot: unknown): GroupScopeState
  dispose(): void
}

export interface GroupScopeSnapshot {
  readonly version: 1
  readonly current: SavedView
  readonly back: readonly SavedView[]
}

interface GroupIndex {
  readonly byId: ReadonlyMap<string, GraphViewGroup>
  readonly children: ReadonlyMap<string | null, readonly GraphViewGroup[]>
}

function indexGroups(groups: readonly GraphViewGroup[]): GroupIndex {
  const byId = new Map<string, GraphViewGroup>()
  const children = new Map<string | null, GraphViewGroup[]>()
  for (const group of groups) {
    if (byId.has(group.id)) throw new Error(`Duplicate group ID ${group.id}.`)
    byId.set(group.id, group)
  }
  for (const group of groups) {
    const parent = group.parentId ?? null
    if (parent !== null && !byId.has(parent))
      throw new Error(`Group ${group.id} has unknown parent ${parent}.`)
    const list = children.get(parent) ?? []
    list.push(group)
    children.set(parent, list)
  }
  return { byId, children }
}

const label = (group: GraphViewGroup) => group.label ?? group.id

/** Ancestor chain from the root down to `groupId` (inclusive). */
export function groupPath(
  groups: readonly GraphViewGroup[],
  groupId: string
): readonly GroupScopeCrumb[] {
  const { byId } = indexGroups(groups)
  const path: GroupScopeCrumb[] = []
  const seen = new Set<string>()
  let current = byId.get(groupId)
  if (!current) throw new Error(`Unknown group ${groupId}.`)
  while (current) {
    if (seen.has(current.id)) throw new Error(`Group cycle at ${current.id}.`)
    seen.add(current.id)
    path.unshift({ groupId: current.id, label: label(current) })
    current =
      current.parentId === undefined ? undefined : byId.get(current.parentId)
  }
  return path
}

/** Group plus all nested descendant group IDs. */
export function groupSubtree(
  groups: readonly GraphViewGroup[],
  groupId: string
): readonly string[] {
  const { byId, children } = indexGroups(groups)
  if (!byId.has(groupId)) throw new Error(`Unknown group ${groupId}.`)
  const result: string[] = []
  const queue = [groupId]
  while (queue.length) {
    const id = queue.shift()!
    if (result.includes(id)) throw new Error(`Group cycle at ${id}.`)
    result.push(id)
    for (const child of children.get(id) ?? []) queue.push(child.id)
  }
  return result
}

/** Source node keys that belong to the group directly or through sub-groups. */
export function groupMemberKeys(
  groups: readonly GraphViewGroup[],
  groupId: string
): ReadonlySet<string> {
  const { byId } = indexGroups(groups)
  const keys = new Set<string>()
  for (const id of groupSubtree(groups, groupId))
    for (const nodeId of byId.get(id)?.nodeIds ?? []) keys.add(String(nodeId))
  return keys
}

/** Node filter for one group scope. Keep it last in the filter list. */
export function createGroupScopeFilter<N, E>(
  groups: readonly GraphViewGroup[],
  groupId: string
): GraphViewFilter<N, E> & { readonly groupId: string } {
  const members = groupMemberKeys(groups, groupId)
  return {
    id: GROUP_SCOPE_FILTER_ID,
    kind: 'node-filter',
    groupId,
    predicate: (node) => members.has(node.key)
  }
}

/**
 * Apply enabled filters exactly like the engine view runtime: sequentially,
 * with each predicate seeing the result of the previous filters.
 */
export function evaluateFilters<N, E>(
  sourceVersion: number,
  sourceNodes: readonly GraphNode<N>[],
  sourceEdges: readonly GraphEdge<E>[],
  filters: readonly GraphViewFilter<N, E>[]
): {
  readonly nodes: readonly GraphNode<N>[]
  readonly edges: readonly GraphEdge<E>[]
} {
  let nodes = sourceNodes
  let edges = sourceEdges
  for (const filter of filters) {
    if (filter.enabled === false) continue
    const context = Object.freeze({ sourceVersion, nodes, edges })
    if (filter.kind === 'node-filter') {
      nodes = nodes.filter((node) => filter.predicate(node, context) === true)
      const keys = new Set(nodes.map((node) => node.key))
      edges = edges.filter(
        (edge) => keys.has(edge.sourceKey) && keys.has(edge.targetKey)
      )
    } else {
      edges = edges.filter((edge) => filter.predicate(edge, context) === true)
    }
  }
  return { nodes, edges }
}

function scopeCodec<N, E>(
  groups: () => readonly GraphViewGroup[]
): SavedViewFilterCodec<N, E> {
  return {
    id: GROUP_SCOPE_CODEC_ID,
    encode: (filter) => {
      const groupId = (filter as { groupId?: unknown }).groupId
      if (typeof groupId !== 'string')
        throw new TypeError('Group scope filter without group ID.')
      return { version: 1, groupId }
    },
    decode: (config) => {
      const groupId = scopeGroupId(config)
      if (groupId === null) throw new TypeError('Invalid group scope config.')
      return createGroupScopeFilter<N, E>(groups(), groupId)
    }
  }
}

function scopeGroupId(config: unknown): string | null {
  if (!config || typeof config !== 'object' || Array.isArray(config))
    return null
  const value = config as Record<string, unknown>
  return value.version === 1 && typeof value.groupId === 'string'
    ? value.groupId
    : null
}

function savedScopeGroupId(view: SavedView): string | null {
  const filter = view.filters.find((item) => item.id === GROUP_SCOPE_FILTER_ID)
  return filter ? scopeGroupId(filter.config) : null
}

export function createGroupScopeController<N, E>(
  engine: GraphEngine<N, E>,
  options: GroupScopeControllerOptions<N, E>
): GroupScopeController<N, E> {
  let groups = [...options.groups]
  indexGroups(groups)
  const userOptions = options.savedView ?? {}
  const savedOptions: SavedViewOptions<N, E> = {
    ...userOptions,
    codecs: [...(userOptions.codecs ?? []), scopeCodec<N, E>(() => groups)],
    filterCodecIds: {
      ...userOptions.filterCodecIds,
      [GROUP_SCOPE_FILTER_ID]: GROUP_SCOPE_CODEC_ID
    }
  }
  const padding = options.fitPadding ?? 64
  const stack: SavedView[] = []
  const listeners = new Set<(state: GroupScopeState) => void>()
  let notices: string[] = []
  let disposed = false

  const config = () => engine.getViewConfiguration()
  const userFilters = () =>
    config().filters.filter((filter) => filter.id !== GROUP_SCOPE_FILTER_ID)
  const activeScope = (): string | null => {
    const filter = config().filters.find(
      (item) => item.id === GROUP_SCOPE_FILTER_ID
    ) as { groupId?: unknown } | undefined
    return typeof filter?.groupId === 'string' ? filter.groupId : null
  }

  function currentGrouping(
    collapsed: readonly string[],
    scope: string | null
  ): GraphViewGrouping {
    const ids = new Set(groups.map((group) => group.id))
    const open = new Set(scope === null ? [] : groupPathIds(scope))
    return {
      groups,
      collapsedGroupIds: collapsed.filter((id) => ids.has(id) && !open.has(id))
    }
  }
  const groupPathIds = (groupId: string) =>
    groupPath(groups, groupId).map((crumb) => crumb.groupId)

  function apply(scope: string | null, filters = userFilters()): void {
    const collapsed = config().grouping?.collapsedGroupIds ?? []
    const next =
      scope === null
        ? filters
        : [...filters, createGroupScopeFilter<N, E>(groups, scope)]
    const result = engine.setViewConfiguration(
      next,
      currentGrouping(collapsed, scope)
    )
    if (!result.ok) throw result.error
  }

  function fitScope(): void {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    for (const node of engine.viewSnapshot().nodes) {
      if (node.position === null) continue
      minX = Math.min(minX, node.position.x)
      minY = Math.min(minY, node.position.y)
      maxX = Math.max(maxX, node.position.x)
      maxY = Math.max(maxY, node.position.y)
    }
    if (!Number.isFinite(minX)) return
    engine.zoomToRectangle({
      minX: minX - padding,
      minY: minY - padding,
      maxX: maxX + padding,
      maxY: maxY + padding
    })
  }

  function capture(): SavedView {
    return captureSavedView(engine, savedOptions)
  }

  /** Rewrite a saved context against current groups before restoring it. */
  function reconcile(view: SavedView): SavedView {
    const ids = new Set(groups.map((group) => group.id))
    const savedGroups = view.grouping?.groups.map((group) => group.id) ?? []
    const missing = savedGroups.filter((id) => !ids.has(id))
    if (missing.length)
      notices.push(
        `Saved groups no longer exist: ${missing.join(', ')}. Current groups are shown instead.`
      )
    let filters = view.filters
    const scope = savedScopeGroupId(view)
    if (scope !== null && !ids.has(scope)) {
      filters = filters.filter((item) => item.id !== GROUP_SCOPE_FILTER_ID)
      notices.push(
        `Saved group scope "${scope}" no longer exists. Showing the overview with the saved filters.`
      )
    }
    return {
      ...view,
      filters,
      grouping: currentGrouping(
        view.grouping?.collapsedGroupIds ?? [],
        scope !== null && ids.has(scope) ? scope : null
      )
    }
  }

  function restoreContext(view: SavedView): void {
    const result = restoreSavedView(engine, reconcile(view), savedOptions)
    const missing = [...result.missingNodeIds, ...result.missingEdgeIds]
    if (missing.length)
      notices.push(
        `Saved IDs no longer in the data: ${missing.map(String).join(', ')}.`
      )
  }

  function state(): GroupScopeState {
    const source = engine.snapshot()
    const scope = activeScope()
    const filtered = evaluateFilters(
      source.version,
      source.nodes,
      source.edges,
      userFilters()
    )
    const visibleKeys = new Set(filtered.nodes.map((node) => node.key))
    const labels = new Map(
      source.nodes.map((node) => [node.key, node.label ?? String(node.id)])
    )
    const index = indexGroups(groups)
    const childList = (index.children.get(scope) ?? []).map((group) => {
      const members = groupMemberKeys(groups, group.id)
      return {
        groupId: group.id,
        label: label(group),
        memberCount: [...members].filter((key) => labels.has(key)).length,
        visibleMemberCount: [...members].filter((key) => visibleKeys.has(key))
          .length
      }
    })
    const base = { children: childList, depth: stack.length, notices }
    if (scope === null) {
      return {
        ...base,
        status: 'overview',
        scope: null,
        path: [],
        memberIds: [],
        visibleMemberIds: [],
        insideEdgeIds: [],
        boundaryEdges: [],
        message: `Overview: ${filtered.nodes.length} of ${source.nodes.length} nodes visible.`
      }
    }
    const members = groupMemberKeys(groups, scope)
    const memberNodes = source.nodes.filter((node) => members.has(node.key))
    const visibleMembers = memberNodes.filter((node) =>
      visibleKeys.has(node.key)
    )
    const inside = new Set(visibleMembers.map((node) => node.key))
    const insideEdgeIds: GraphId[] = []
    const boundaryEdges: GroupScopeBoundaryEdge[] = []
    for (const edge of filtered.edges) {
      const sourceIn = inside.has(edge.sourceKey)
      const targetIn = inside.has(edge.targetKey)
      if (sourceIn && targetIn) insideEdgeIds.push(edge.id)
      else if (sourceIn || targetIn)
        boundaryEdges.push({
          edgeId: edge.id,
          sourceId: edge.source,
          targetId: edge.target,
          directed: edge.directed,
          direction: sourceIn ? 'outgoing' : 'incoming',
          insideNodeId: sourceIn ? edge.source : edge.target,
          outsideNodeId: sourceIn ? edge.target : edge.source,
          outsideLabel: labels.get(sourceIn ? edge.targetKey : edge.sourceKey)!
        })
    }
    const path = groupPath(groups, scope)
    const name = path[path.length - 1]!.label
    const status: GroupScopeStatus =
      memberNodes.length === 0
        ? 'empty-group'
        : visibleMembers.length === 0
          ? 'filtered-empty'
          : 'scoped'
    const message =
      status === 'empty-group'
        ? `${name} contains no nodes.`
        : status === 'filtered-empty'
          ? `${name} has ${memberNodes.length} nodes, but the active filters hide all of them.`
          : `${name}: ${visibleMembers.length} of ${memberNodes.length} nodes visible, ${boundaryEdges.length} relationships cross the border.`
    return {
      ...base,
      status,
      scope: path[path.length - 1]!,
      path,
      memberIds: memberNodes.map((node) => node.id),
      visibleMemberIds: visibleMembers.map((node) => node.id),
      insideEdgeIds,
      boundaryEdges,
      message
    }
  }

  let current = state()
  function publish(): GroupScopeState {
    current = state()
    notices = []
    engine.render()
    for (const listener of [...listeners]) listener(current)
    return current
  }
  function guard(): void {
    if (disposed) throw new Error('Group scope controller is disposed.')
  }

  const controller: GroupScopeController<N, E> = {
    getState: () => current,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    enter(groupId) {
      guard()
      groupPath(groups, groupId) // validates before saving context
      const saved = capture()
      apply(groupId)
      stack.push(saved)
      fitScope()
      return publish()
    },
    back() {
      guard()
      const saved = stack.pop()
      if (!saved) return publish()
      restoreContext(saved)
      return publish()
    },
    goTo(groupId) {
      guard()
      // Prefer an exact saved context; otherwise open the ancestor freshly.
      for (let index = stack.length - 1; index >= 0; index--) {
        if (savedScopeGroupId(stack[index]!) === groupId) {
          const saved = stack[index]!
          stack.length = index
          restoreContext(saved)
          return publish()
        }
      }
      if (groupId === null) {
        const saved = stack[0]
        stack.length = 0
        if (saved) restoreContext(saved)
        else apply(null)
        return publish()
      }
      const ancestors = new Set(groupPathIds(groupId))
      while (stack.length) {
        const scope = savedScopeGroupId(stack[stack.length - 1]!)
        if (scope === null || ancestors.has(scope)) break
        stack.pop()
      }
      apply(groupId)
      fitScope()
      return publish()
    },
    setUserFilters(filters) {
      guard()
      apply(activeScope(), [...filters])
      return publish()
    },
    setGroups(next) {
      guard()
      indexGroups(next)
      const scope = activeScope()
      const oldPath = scope === null ? [] : groupPath(groups, scope)
      groups = [...next]
      const ids = new Set(groups.map((group) => group.id))
      let target: string | null = scope
      if (scope !== null && !ids.has(scope)) {
        const fallback = [...oldPath]
          .reverse()
          .find((crumb) => ids.has(crumb.groupId))
        target = fallback?.groupId ?? null
        notices.push(
          `Group "${scope}" no longer exists. Showing ${fallback?.label ?? 'the overview'} instead.`
        )
      }
      apply(target)
      return publish()
    },
    groupForViewNode(nodeIdOrKey) {
      const view = engine.viewSnapshot()
      const key = String(nodeIdOrKey)
      const index = view.nodes.findIndex(
        (node) => node.key === key || node.id === nodeIdOrKey
      )
      const provenance = index < 0 ? undefined : view.provenance.nodes[index]
      return provenance?.kind === 'group' ? provenance.groupId : null
    },
    capture() {
      return { version: 1, current: capture(), back: [...stack] }
    },
    restore(input) {
      guard()
      if (
        !input ||
        typeof input !== 'object' ||
        (input as { version?: unknown }).version !== 1 ||
        !Array.isArray((input as { back?: unknown }).back)
      )
        throw new TypeError('Invalid group scope snapshot.')
      const snapshot = input as GroupScopeSnapshot
      const back = snapshot.back.map((view) => parseSavedView(view))
      restoreContext(parseSavedView(snapshot.current))
      stack.length = 0
      stack.push(...back)
      return publish()
    },
    dispose() {
      disposed = true
      listeners.clear()
    }
  }
  return controller
}
