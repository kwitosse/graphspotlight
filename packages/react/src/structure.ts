import * as React from 'react'
import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import {
  createGroupBackgroundLayer,
  createGroupControlLayer,
  createTreeCollapseFilter,
  createTreeControlLayer,
  type GraphEngine,
  type GraphTreeTraversal,
  type GraphViewFilter,
  type GraphViewGroup,
  type GraphViewGrouping
} from '@graphspotlight/engine'
import {
  groupBoxAt,
  isSameGroup,
  setGroupPicker,
  setViewPart,
  type GroupPick,
  type ViewPart
} from '@graphspotlight/engine/internal'
import type { MinimapLayerRegistrar } from '@graphspotlight/layer-minimap'

import { reportMissingLayers } from './view.js'

export interface GraphGroupBackground {
  /** Room around the members in graph units. Defaults to 28. */
  readonly padding?: number
  /** Extra room for every level of groups inside a group. Defaults to 24. */
  readonly nestedPadding?: number
  readonly fill?: string
  readonly stroke?: string
}

export interface GraphStructureProps {
  /**
   * Named sets of nodes, drawn as boxes. Set `parentId` to put a group inside
   * another one. A node can belong directly to one group only.
   */
  readonly groups?: readonly GraphViewGroup[]
  /**
   * Closed groups. Each is drawn as one node, and its connections to the
   * outside are merged. Update it in `onCollapsedGroupsChange`.
   */
  readonly collapsedGroupIds?: readonly string[]
  /** Groups that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedGroupIds?: readonly string[]
  /** All closed groups after someone opened or closed one. */
  readonly onCollapsedGroupsChange?: (groupIds: readonly string[]) => void
  /** The boxes behind open groups. `false` draws none. */
  readonly groupBackground?: false | GraphGroupBackground
  /**
   * Lets people close the branches of a tree. Every node with children gets a
   * button. `true` means that edges point from parent to child. Use `incoming`
   * when they point from child to parent. A `layout` that you pass runs again
   * after each change, and the node that was pressed stays in place.
   */
  readonly collapsible?: boolean | GraphTreeTraversal
  /** Nodes whose branches are closed. Update it in `onCollapsedNodesChange`. */
  readonly collapsedNodeIds?: readonly GraphId[]
  /** Nodes that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedNodeIds?: readonly GraphId[]
  /** All nodes with closed branches after someone opened or closed one. */
  readonly onCollapsedNodesChange?: (nodeIds: readonly GraphId[]) => void
  /**
   * The buttons that open and close groups and branches. Pass `false` when the
   * app has its own. Defaults to true.
   */
  readonly collapseControls?: boolean
  /**
   * Also opens and closes on a click on the item itself: the box of an open
   * group, the node of a closed group, or a node with children when the graph
   * is `collapsible`. Defaults to false.
   */
  readonly collapseOnClick?: boolean
  /**
   * Whether opening or closing a branch runs your `layout` again. Pass `false`
   * to leave the other nodes where they are. Defaults to true.
   */
  readonly rearrangeOnCollapse?: boolean
}

/** What the props mean for the engine. */
export interface GraphStructure<NodeData, EdgeData> {
  readonly viewGroups: GraphViewGrouping | undefined
  readonly viewFilters:
    readonly GraphViewFilter<NodeData, EdgeData>[] | undefined
  /** Null when the graph is not collapsible. */
  readonly collapsedNodeIds: readonly GraphId[] | null
  readonly toggleGroup: (groupId: string) => void
  readonly toggleNode: (nodeId: GraphId) => void
  /** Shows groups that a person chose. Null shows those of the app again. */
  readonly pickGroups: (pick: GroupPick | null) => void
  /** The closed groups and branches, for controls that change them. */
  readonly parts: readonly (readonly [name: string, ViewPart])[]
  /** Opens the groups and branches around a node. False when none is closed. */
  readonly reveal: (
    nodeId: GraphId,
    edges: GraphSnapshot<NodeData, EdgeData>['edges']
  ) => boolean
}

const NONE: readonly never[] = Object.freeze([])

const sameItems = (a: readonly unknown[], b: readonly unknown[]) =>
  a === b || (a.length === b.length && a.every((item, i) => item === b[i]))

function sameGroups(
  a: readonly GraphViewGroup[] | undefined,
  b: readonly GraphViewGroup[] | undefined
): boolean {
  if (a === b) return true
  return (
    a !== undefined &&
    b !== undefined &&
    a.length === b.length &&
    a.every((group, i) => isSameGroup(group, b[i]!))
  )
}

/** Keeps the first of equal values, so inline arrays do not refresh the view. */
function useStable<Value>(
  value: Value,
  isSame: (a: Value, b: Value) => boolean
): Value {
  const [stable, setStable] = React.useState(value)
  if (isSame(stable, value)) return stable
  // Render again at once with the new value, before any child or effect.
  setStable(value)
  return value
}

function useCollapsed<Id extends GraphId>(
  controlled: readonly Id[] | undefined,
  initial: readonly Id[] | undefined,
  onChange: ((ids: readonly Id[]) => void) | undefined
): readonly [
  readonly Id[],
  (id: Id) => void,
  (isOpened: (id: Id) => boolean) => boolean,
  ViewPart<readonly Id[]>
] {
  const [own, setOwn] = React.useState<readonly Id[]>(initial ?? NONE)
  const ids = useStable(controlled ?? own, sameItems)
  const latest = React.useRef({ ids, controlled, onChange })
  React.useEffect(() => {
    latest.current = { ids, controlled, onChange }
  })
  const change = React.useCallback((next: readonly Id[]) => {
    const { controlled, onChange } = latest.current
    if (controlled === undefined) {
      latest.current = { ...latest.current, ids: next }
      setOwn(next)
    }
    onChange?.(next)
  }, [])
  const toggle = React.useCallback((id: Id) => {
    const { ids } = latest.current
    const rest = ids.filter((item) => String(item) !== String(id))
    change(rest.length === ids.length ? [...ids, id] : rest)
  }, [])
  const open = React.useCallback((isOpened: (id: Id) => boolean) => {
    const { ids } = latest.current
    const rest = ids.filter((id) => !isOpened(id))
    if (rest.length === ids.length) return false
    change(rest)
    return true
  }, [])
  const part = React.useMemo(
    () => ({ read: () => latest.current.ids, write: change }),
    []
  )
  return [ids, toggle, open, part]
}

const traversalOf = (
  collapsible: GraphStructureProps['collapsible']
): GraphTreeTraversal => (collapsible === 'incoming' ? 'incoming' : 'outgoing')

/** Recognizes the nodes on the way from a root down to this node. */
function isAbove(
  key: string,
  edges: readonly { readonly source: GraphId; readonly target: GraphId }[],
  traversal: GraphTreeTraversal
): (id: GraphId) => boolean {
  const parents = new Map<string, string[]>()
  for (const { source, target } of edges) {
    const [parent, child] =
      traversal === 'outgoing' ? [source, target] : [target, source]
    const known = parents.get(String(child))
    if (known) known.push(String(parent))
    else parents.set(String(child), [String(parent)])
  }
  const above = new Set<string>()
  const open = [key]
  for (let next = open.pop(); next !== undefined; next = open.pop())
    for (const parent of parents.get(next) ?? NONE)
      if (parent !== key && !above.has(parent)) {
        above.add(parent)
        open.push(parent)
      }
  return (id) => above.has(String(id))
}

/** Opens or closes what was clicked, when that is a group or has children. */
export function toggleClicked<NodeData, EdgeData>(
  structure: GraphStructure<NodeData, EdgeData>,
  props: GraphStructureProps,
  engine: GraphEngine<NodeData, EdgeData>,
  click: {
    readonly nodeId?: GraphId
    readonly groupId?: string
    readonly worldPoint: { readonly x: number; readonly y: number }
  }
): void {
  if (click.groupId !== undefined) structure.toggleGroup(click.groupId)
  else if (click.nodeId !== undefined) {
    if (structure.collapsedNodeIds === null) return
    const key = String(click.nodeId)
    const end =
      traversalOf(props.collapsible) === 'outgoing' ? 'source' : 'target'
    if (engine.snapshot().edges.some((edge) => String(edge[end]) === key))
      structure.toggleNode(click.nodeId)
  } else if (structure.viewGroups && props.groupBackground !== false) {
    const { padding, nestedPadding } = props.groupBackground ?? {}
    const { x, y } = click.worldPoint
    const at = (y: number) =>
      groupBoxAt(engine, { x, y }, padding, nestedPadding)
    // The name of a group sits on the top border and belongs to it as well.
    const group = at(y) ?? at(y + 8 / engine.getViewport().zoom)
    if (group) structure.toggleGroup(group.id)
  }
}

export function useGraphStructure<NodeData, EdgeData>(
  props: GraphStructureProps & {
    readonly viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
  }
): GraphStructure<NodeData, EdgeData> {
  const ownGroups = useStable(props.groups, sameGroups)
  const [pick, setPick] = React.useState<{ readonly run: GroupPick } | null>(
    null
  )
  const pickGroups = React.useCallback(
    (run: GroupPick | null) => setPick(run && { run }),
    []
  )
  const picked = React.useMemo(
    () => (pick ? pick.run(ownGroups) : ownGroups),
    [pick, ownGroups]
  )
  const groups = useStable(picked, sameGroups)
  const [collapsedGroupIds, toggleGroup, openGroups, groupPart] = useCollapsed(
    props.collapsedGroupIds,
    props.defaultCollapsedGroupIds,
    props.onCollapsedGroupsChange
  )
  const [collapsedNodes, toggleNode, openNodes, branchPart] = useCollapsed(
    props.collapsedNodeIds,
    props.defaultCollapsedNodeIds,
    props.onCollapsedNodesChange
  )
  const collapsedNodeIds = props.collapsible ? collapsedNodes : null
  const traversal = traversalOf(props.collapsible)
  const viewGroups = React.useMemo(() => {
    if (groups === undefined) return undefined
    // A group that is gone can stay in the app's list of closed groups.
    const known = new Set(groups.map(({ id }) => id))
    return {
      groups,
      collapsedGroupIds: collapsedGroupIds.filter((id) => known.has(id))
    }
  }, [groups, collapsedGroupIds])
  const viewFilters = React.useMemo(
    () =>
      collapsedNodeIds === null
        ? props.viewFilters
        : [
            ...(props.viewFilters ?? NONE),
            createTreeCollapseFilter<NodeData, EdgeData>(collapsedNodeIds, {
              traversal
            })
          ],
    [props.viewFilters, collapsedNodeIds, traversal]
  )
  const isCollapsible = collapsedNodeIds !== null
  const reveal = React.useCallback<
    GraphStructure<NodeData, EdgeData>['reveal']
  >(
    (nodeId, edges) => {
      const around = new Set<string>()
      let group = groups?.find(({ nodeIds }) =>
        nodeIds?.some((id) => String(id) === String(nodeId))
      )
      while (group && !around.has(group.id)) {
        around.add(group.id)
        const { parentId } = group
        group = groups?.find(({ id }) => id === parentId)
      }
      const opened = openGroups((id) => around.has(id))
      return (
        (isCollapsible &&
          openNodes(isAbove(String(nodeId), edges, traversal))) ||
        opened
      )
    },
    [groups, isCollapsible, traversal]
  )
  return {
    viewGroups,
    viewFilters,
    collapsedNodeIds,
    toggleGroup,
    toggleNode,
    pickGroups,
    parts: [
      ['groups', groupPart],
      ['branches', branchPart]
    ] as GraphStructure<NodeData, EdgeData>['parts'],
    reveal
  }
}

/** Installs the boxes and buttons, and removes them when they are not needed. */
export function useStructureLayers<NodeData, EdgeData>(
  getHost: () => {
    readonly engine: GraphEngine<NodeData, EdgeData>
    readonly layers: MinimapLayerRegistrar<NodeData, EdgeData> | null
  } | null,
  props: GraphStructureProps & {
    readonly onError?: (error: unknown) => void
  },
  structure: GraphStructure<NodeData, EdgeData>,
  engineKey: readonly unknown[]
): void {
  const { groupBackground, collapseControls = true } = props
  const { toggleGroup, toggleNode, pickGroups, parts, collapsedNodeIds } =
    structure
  const background = groupBackground === false ? null : (groupBackground ?? {})
  const { padding = 28, nestedPadding = 24, fill, stroke } = background ?? {}
  const hasGroups = structure.viewGroups !== undefined
  const needsLayers =
    (hasGroups && (background !== null || collapseControls)) ||
    (collapsedNodeIds !== null && collapseControls)
  React.useEffect(() => {
    const host = getHost()
    if (needsLayers && host && !host.layers)
      reportMissingLayers('Drawing groups and collapse buttons', props.onError)
  }, [...engineKey, needsLayers])
  const drawsGroups = background !== null
  React.useEffect(() => {
    const host = getHost()
    if (!host?.layers || !hasGroups) return
    const { engine, layers } = host
    const snapshot = () => engine.viewSnapshot()
    if (drawsGroups) engine.setGroupBoxPadding({ padding, nestedPadding })
    const handles = [
      drawsGroups &&
        layers.addLayer(
          createGroupBackgroundLayer({
            snapshot,
            padding,
            nestedPadding,
            fill,
            stroke,
            labels: true
          })
        ),
      collapseControls &&
        layers.addLayer(
          createGroupControlLayer({
            snapshot,
            padding,
            nestedPadding,
            onToggle: toggleGroup
          })
        )
    ]
    return () => {
      for (const handle of handles) if (handle) handle.dispose()
    }
  }, [
    ...engineKey,
    hasGroups,
    drawsGroups,
    collapseControls,
    padding,
    nestedPadding,
    fill,
    stroke
  ])

  React.useEffect(() => {
    const host = getHost()
    if (!host) return
    const removeParts = parts.map(([name, part]) =>
      setViewPart(host.engine, name, part)
    )
    const removePicker = setGroupPicker(host.engine, pickGroups)
    return () => {
      for (const remove of removeParts) remove()
      removePicker()
      // The next engine starts with the groups of the app.
      pickGroups(null)
    }
  }, engineKey)

  const latestCollapsed = React.useRef(collapsedNodeIds ?? NONE)
  latestCollapsed.current = collapsedNodeIds ?? NONE
  const traversal = traversalOf(props.collapsible)
  const hasTreeControls = collapsedNodeIds !== null && collapseControls
  React.useEffect(() => {
    const host = getHost()
    if (!host?.layers || !hasTreeControls) return
    const handle = host.layers.addLayer(
      createTreeControlLayer<NodeData, EdgeData>({
        snapshot: () => host.engine.snapshot(),
        collapsedNodeIds: () => latestCollapsed.current,
        onToggle: toggleNode,
        traversal
      })
    )
    return () => handle.dispose()
  }, [...engineKey, hasTreeControls, traversal])
}
