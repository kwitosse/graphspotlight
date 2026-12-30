import type { GraphId, Point } from '@graphspotlight/core'
import { setGroupPicker, setViewPart } from './view-parts.js'
import { moveGraphCamera } from './engine-camera.js'
import type {
  GraphLayer,
  GraphLayerHandle,
  ViewportState
} from '@graphspotlight/renderer'

import {
  createGroupControlLayer,
  createTreeControlLayer
} from './collapse-controls.js'
import type { GraphEngine } from './graph-engine.js'
import { createGroupBackgroundLayer, groupBoxAt } from './group-layer.js'
import { GROUP_PADDING, NESTED_GROUP_PADDING } from './group-boxes.js'
import {
  isSameGroup,
  type GraphViewGroup,
  type GraphViewGrouping
} from './grouped-view.js'
import type { GroupPick } from './graph-grouping.js'
import type { GraphPresentation } from './presentation-update.js'
import {
  createTreeCollapseFilter,
  type GraphTreeTraversal
} from './tree-collapse.js'
import type { GraphViewFilter } from './view.js'

/** The boxes behind open groups. */
export interface GraphGroupBackgroundOptions {
  /** Room around the members in graph units. Defaults to 28. */
  readonly padding?: number
  /** Extra room for every level of groups inside a group. Defaults to 24. */
  readonly nestedPadding?: number
  readonly fill?: string
  readonly stroke?: string
}

/** Groups and collapsible trees, as the framework bindings accept them. */
export interface GraphStructureOptions<NodeData = unknown, EdgeData = unknown> {
  readonly groups?: readonly GraphViewGroup[]
  /** Closed groups. When set, the app decides and changes are only proposed. */
  readonly collapsedGroupIds?: readonly string[]
  /** Groups that are closed at first. Read once. */
  readonly defaultCollapsedGroupIds?: readonly string[]
  /** `false` draws no boxes. */
  readonly groupBackground?: boolean | GraphGroupBackgroundOptions
  /** `true` means that edges point from parent to child. */
  readonly collapsible?: boolean | GraphTreeTraversal
  /** Closed nodes. When set, the app decides and changes are only proposed. */
  readonly collapsedNodeIds?: readonly GraphId[]
  /** Nodes that are closed at first. Read once. */
  readonly defaultCollapsedNodeIds?: readonly GraphId[]
  /** Buttons that open and close groups and branches. Defaults to true. */
  readonly collapseControls?: boolean
  /**
   * Whether `click` opens and closes what was clicked: the box of an open group,
   * the node of a closed group, or a node with children. Defaults to false.
   */
  readonly collapseOnClick?: boolean
  /**
   * Whether `takeCollapseChange` asks for a new layout after a branch was opened
   * or closed. Defaults to true.
   */
  readonly rearrangeOnCollapse?: boolean
  /** The app's own filters. They apply together with closed branches. */
  readonly viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
}

export interface GraphStructureHost {
  /** Closed items changed without the app. Call `update` again. */
  onChange(): void
  onCollapsedGroupsChange(groupIds: readonly string[]): void
  onCollapsedNodesChange(nodeIds: readonly GraphId[]): void
  onError(error: unknown): void
}

/** The part of a renderer that draws boxes and buttons. */
export interface GraphLayerRegistrar<NodeData = unknown, EdgeData = unknown> {
  addLayer(layer: GraphLayer<NodeData, EdgeData>): GraphLayerHandle
}

/** Where someone clicked. Without ids, it is the background or a group box. */
export interface GraphStructureClick {
  readonly nodeId?: GraphId
  /** Set when the node stands for a closed group. */
  readonly groupId?: string
  readonly worldPoint: Point
}

/** Branches were opened or closed since the last call. */
export interface GraphCollapseChange {
  /** True when the pressed node has a place that it should keep on screen. */
  readonly hasAnchor: boolean
  /**
   * Call it after the layout. Moves the camera so that the pressed node is
   * where it was on the screen. Returns null when nothing had to move, or when
   * the camera was moved during the layout.
   */
  restoreAnchor(): ViewportState | null
}

export interface GraphStructure<NodeData = unknown, EdgeData = unknown> {
  /**
   * Takes the current options. Equal values return the same references, so it
   * can run as often as the host likes.
   */
  update(
    options: GraphStructureOptions<NodeData, EdgeData>
  ): Pick<GraphPresentation<NodeData, EdgeData>, 'viewFilters' | 'viewGroups'>
  /**
   * Draws the boxes and buttons and keeps them in line with later updates.
   * Pass null when the renderer has no layers. Returns the cleanup.
   */
  mount(
    engine: GraphEngine<NodeData, EdgeData>,
    layers: GraphLayerRegistrar<NodeData, EdgeData> | null
  ): () => void
  /**
   * Returns the change of closed branches once, after the engine has the new
   * filters. The host then runs its layout again. Always undefined when
   * `rearrangeOnCollapse` is false.
   */
  takeCollapseChange(): GraphCollapseChange | undefined
  /** With `collapseOnClick`, opens or closes what was clicked. */
  click(click: GraphStructureClick): void
}

const NONE: readonly never[] = Object.freeze([])

/**
 * The renderer's layers, or null when it draws without them.
 *
 * @internal
 */
export function getGraphLayers<NodeData, EdgeData>(
  renderer: object
): GraphLayerRegistrar<NodeData, EdgeData> | null {
  return 'addLayer' in renderer && typeof renderer.addLayer === 'function'
    ? (renderer as GraphLayerRegistrar<NodeData, EdgeData>)
    : null
}

/**
 * The error for a feature that needs renderer layers when the renderer has none.
 *
 * @internal
 */
export function missingLayersError(feature: string): Error {
  return new Error(
    `${feature} needs the Canvas renderer. This renderer has no layers.`
  )
}

const sameItems = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((item, i) => item === b[i])

function sameGroups(
  a: readonly GraphViewGroup[],
  b: readonly GraphViewGroup[]
): boolean {
  return (
    a.length === b.length && a.every((group, i) => isSameGroup(group, b[i]!))
  )
}

/**
 * The group or the node with children that a click opens or closes.
 *
 * @internal
 */
export function clickedPart<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: Pick<GraphStructureOptions, 'collapsible' | 'groupBackground'> & {
    readonly hasGroups: boolean
  },
  { nodeId, groupId, worldPoint: { x, y } }: GraphStructureClick
): { readonly groupId: string } | { readonly nodeId: GraphId } | undefined {
  if (groupId !== undefined) return { groupId }
  const { collapsible, groupBackground, hasGroups } = options
  if (nodeId !== undefined) {
    if (!collapsible) return undefined
    const key = String(nodeId)
    const end = collapsible === 'incoming' ? 'target' : 'source'
    return engine.snapshot().edges.some((edge) => String(edge[end]) === key)
      ? { nodeId }
      : undefined
  }
  if (!hasGroups || groupBackground === false) return undefined
  const { padding, nestedPadding } =
    typeof groupBackground === 'object' ? groupBackground : {}
  const at = (y: number) => groupBoxAt(engine, { x, y }, padding, nestedPadding)
  // The name of a group sits on the top border and belongs to it as well.
  const group = at(y) ?? at(y + 8 / engine.getViewport().zoom)
  return group && { groupId: group.id }
}

/** Closed items that belong either to the app or to the graph. */
function createCollapsedIds<Id extends GraphId>(
  onChange: () => void,
  propose: (ids: readonly Id[]) => void
) {
  let ids: readonly Id[] | undefined
  let controlled = false
  const write = (next: readonly Id[]) => {
    if (!controlled) {
      ids = next
      onChange()
    }
    propose(next)
  }
  return {
    update(own: readonly Id[] | undefined, initial?: readonly Id[]) {
      controlled = own !== undefined
      const next = own ?? ids ?? initial ?? NONE
      // A copy notices when a framework's reactive array changes in place.
      if (ids === undefined || !sameItems(ids, next)) ids = [...next]
      return ids
    },
    toggle(id: Id) {
      const current = ids ?? NONE
      const rest = current.filter((item) => String(item) !== String(id))
      write(rest.length === current.length ? [...current, id] : rest)
    },
    read: (): readonly Id[] => ids ?? NONE,
    write
  }
}

/** The first node that was opened or closed. */
function changedNode(
  previous: readonly GraphId[],
  next: readonly GraphId[]
): GraphId | undefined {
  const before = new Set(previous.map(String))
  const after = new Set(next.map(String))
  return (
    next.find((id) => !before.has(String(id))) ??
    previous.find((id) => !after.has(String(id)))
  )
}

/**
 * Keeps track of closed groups and branches for a host such as a framework
 * binding. It turns options into view filters and groups, draws the boxes and
 * buttons, and reports what people open and close.
 */
export function createGraphStructure<NodeData = unknown, EdgeData = unknown>(
  host: GraphStructureHost
): GraphStructure<NodeData, EdgeData> {
  const closedGroups = createCollapsedIds<string>(
    () => host.onChange(),
    (ids) => host.onCollapsedGroupsChange(ids)
  )
  const closedNodes = createCollapsedIds<GraphId>(
    () => host.onChange(),
    (ids) => host.onCollapsedNodesChange(ids)
  )
  let options: GraphStructureOptions<NodeData, EdgeData> = {}
  let groups: readonly GraphViewGroup[] | undefined
  let pick: GroupPick | null = null
  let viewGroups: GraphViewGrouping | undefined
  let groupsFrom: readonly unknown[] = []
  let viewFilters: readonly GraphViewFilter<NodeData, EdgeData>[] | undefined
  let filtersFrom: readonly unknown[] = []
  /** Null when the graph is not collapsible. */
  let collapsedNodeIds: readonly GraphId[] | null = null
  let appliedNodeIds: readonly GraphId[] | null = null
  let mounted: {
    readonly engine: GraphEngine<NodeData, EdgeData>
    readonly layers: GraphLayerRegistrar<NodeData, EdgeData> | null
    reported: boolean
    settings: readonly unknown[]
    readonly handles: GraphLayerHandle[]
  } | null = null

  const traversal = (): GraphTreeTraversal =>
    options.collapsible === 'incoming' ? 'incoming' : 'outgoing'

  function removeLayers(): void {
    for (const handle of mounted?.handles.splice(0) ?? []) handle.dispose()
  }

  function syncLayers(): void {
    const { groupBackground, collapseControls = true } = options
    const hasGroups = groups !== undefined
    const drawsBoxes = hasGroups && groupBackground !== false
    const {
      padding = GROUP_PADDING,
      nestedPadding = NESTED_GROUP_PADDING,
      fill,
      stroke
    } = typeof groupBackground === 'object' ? groupBackground : {}
    // A reactive host only calls again for options that were read, so this comes
    // after them.
    if (mounted === null) return
    const { engine, layers, handles } = mounted
    const hasGroupButtons = hasGroups && collapseControls
    const hasTreeButtons = collapsedNodeIds !== null && collapseControls
    const direction = traversal()
    const settings = [
      drawsBoxes,
      hasGroupButtons,
      hasTreeButtons,
      padding,
      nestedPadding,
      fill,
      stroke,
      direction
    ]
    // Only new settings replace the layers. A button keeps the focus.
    if (sameItems(mounted.settings, settings)) return
    mounted.settings = settings
    removeLayers()
    if (!drawsBoxes && !hasGroupButtons && !hasTreeButtons) return
    if (layers === null) {
      if (!mounted.reported)
        host.onError(missingLayersError('Drawing groups and collapse buttons'))
      mounted.reported = true
      return
    }
    const snapshot = () => engine.viewSnapshot()
    try {
      if (drawsBoxes) {
        engine.setGroupBoxPadding({ padding, nestedPadding })
        handles.push(
          layers.addLayer(
            createGroupBackgroundLayer({
              snapshot,
              padding,
              nestedPadding,
              fill,
              stroke,
              labels: true
            })
          )
        )
      }
      if (hasGroupButtons)
        handles.push(
          layers.addLayer(
            createGroupControlLayer({
              snapshot,
              padding,
              nestedPadding,
              onToggle: closedGroups.toggle
            })
          )
        )
      if (hasTreeButtons)
        handles.push(
          layers.addLayer(
            createTreeControlLayer<NodeData, EdgeData>({
              snapshot: () => engine.snapshot(),
              collapsedNodeIds: () => collapsedNodeIds ?? NONE,
              onToggle: closedNodes.toggle,
              traversal: direction
            })
          )
        )
    } catch (error) {
      host.onError(error)
    }
  }

  return {
    update(next) {
      options = next
      const wanted = pick ? pick(next.groups) : next.groups
      if (wanted === undefined) groups = undefined
      else if (groups === undefined || !sameGroups(groups, wanted))
        groups = wanted.map((group) => ({
          ...group,
          ...(group.nodeIds && { nodeIds: [...group.nodeIds] })
        }))
      const closed = closedGroups.update(
        next.collapsedGroupIds,
        next.defaultCollapsedGroupIds
      )
      if (!sameItems(groupsFrom, [groups, closed])) {
        groupsFrom = [groups, closed]
        // A group that is gone can stay in the app's list of closed groups.
        const known = new Set(groups?.map(({ id }) => id))
        viewGroups = groups && {
          groups,
          collapsedGroupIds: closed.filter((id) => known.has(id))
        }
      }

      const closedIds = closedNodes.update(
        next.collapsedNodeIds,
        next.defaultCollapsedNodeIds
      )
      collapsedNodeIds = next.collapsible ? closedIds : null
      const from = [next.viewFilters, collapsedNodeIds, traversal()]
      if (!sameItems(filtersFrom, from)) {
        filtersFrom = from
        viewFilters =
          collapsedNodeIds === null
            ? next.viewFilters
            : [
                ...(next.viewFilters ?? NONE),
                createTreeCollapseFilter<NodeData, EdgeData>(collapsedNodeIds, {
                  traversal: traversal()
                })
              ]
      }
      syncLayers()
      return { viewFilters, viewGroups }
    },
    mount(engine, layers) {
      removeLayers()
      const current = {
        engine,
        layers,
        reported: false,
        settings: NONE,
        handles: []
      }
      mounted = current
      appliedNodeIds = collapsedNodeIds
      syncLayers()
      const removeParts = [
        setViewPart(engine, 'groups', closedGroups),
        setViewPart(engine, 'branches', closedNodes),
        setGroupPicker(engine, (next) => {
          pick = next
          host.onChange()
        }),
        // The next engine starts with the groups of the app.
        () => (pick = null)
      ]
      return () => {
        for (const remove of removeParts) remove()
        if (mounted !== current) return
        removeLayers()
        mounted = null
      }
    },
    click(click) {
      if (!options.collapseOnClick || mounted === null) return
      const { collapsible, groupBackground } = options
      const part = clickedPart(
        mounted.engine,
        { collapsible, groupBackground, hasGroups: groups !== undefined },
        click
      )
      if (part && 'groupId' in part) closedGroups.toggle(part.groupId)
      else if (part) closedNodes.toggle(part.nodeId)
    },
    takeCollapseChange() {
      const previous = appliedNodeIds
      appliedNodeIds = collapsedNodeIds
      const current = mounted
      if (
        current === null ||
        previous === collapsedNodeIds ||
        options.rearrangeOnCollapse === false
      )
        return undefined
      const { engine } = current
      const id = changedNode(previous ?? NONE, collapsedNodeIds ?? NONE)
      const place = () =>
        mounted === current && id !== undefined
          ? engine.viewSnapshot().nodes.find(({ key }) => key === String(id))
              ?.position
          : undefined
      const before = place()
      const camera = engine.getViewport()
      return {
        hasAnchor: Boolean(before),
        restoreAnchor() {
          const after = place()
          if (
            !before ||
            !after ||
            (after.x === before.x && after.y === before.y)
          )
            return null
          const { center, zoom } = engine.getViewport()
          // Something else moved the camera during the layout, for example an
          // app that fits after every layout. Moving it twice loses the node.
          if (
            zoom !== camera.zoom ||
            center.x !== camera.center.x ||
            center.y !== camera.center.y
          )
            return null
          return moveGraphCamera(engine, {
            center: {
              x: center.x + after.x - before.x,
              y: center.y + after.y - before.y
            }
          })
        }
      }
    }
  }
}
