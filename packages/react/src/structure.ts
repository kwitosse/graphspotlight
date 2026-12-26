import * as React from 'react'
import type { GraphId } from '@graphspotlight/core'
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
    a.every((group, i) => {
      const other = b[i]!
      return (
        group === other ||
        (group.id === other.id &&
          group.parentId === other.parentId &&
          group.label === other.label &&
          group.attributes === other.attributes &&
          sameItems(group.nodeIds ?? NONE, other.nodeIds ?? NONE))
      )
    })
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
): readonly [readonly Id[], (id: Id) => void] {
  const [own, setOwn] = React.useState<readonly Id[]>(initial ?? NONE)
  const ids = useStable(controlled ?? own, sameItems)
  const latest = React.useRef({ ids, controlled, onChange })
  React.useEffect(() => {
    latest.current = { ids, controlled, onChange }
  })
  const toggle = React.useCallback((id: Id) => {
    const { ids, controlled, onChange } = latest.current
    const rest = ids.filter((item) => String(item) !== String(id))
    const next = rest.length === ids.length ? [...ids, id] : rest
    if (controlled === undefined) {
      latest.current = { ...latest.current, ids: next }
      setOwn(next)
    }
    onChange?.(next)
  }, [])
  return [ids, toggle]
}

const traversalOf = (
  collapsible: GraphStructureProps['collapsible']
): GraphTreeTraversal => (collapsible === 'incoming' ? 'incoming' : 'outgoing')

export function useGraphStructure<NodeData, EdgeData>(
  props: GraphStructureProps & {
    readonly viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
  }
): GraphStructure<NodeData, EdgeData> {
  const groups = useStable(props.groups, sameGroups)
  const [collapsedGroupIds, toggleGroup] = useCollapsed(
    props.collapsedGroupIds,
    props.defaultCollapsedGroupIds,
    props.onCollapsedGroupsChange
  )
  const [collapsedNodes, toggleNode] = useCollapsed(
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
  return { viewGroups, viewFilters, collapsedNodeIds, toggleGroup, toggleNode }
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
  const { toggleGroup, toggleNode, collapsedNodeIds } = structure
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
