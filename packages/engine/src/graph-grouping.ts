import type {
  GraphId,
  GraphNode,
  Point,
  RawGraphInput
} from '@graphspotlight/core'
import type {
  CustomGraphLayout,
  LayoutEdgeRoute
} from '@graphspotlight/layouts'
import type { ViewportState } from '@graphspotlight/renderer'

import { runGraphLayout } from './binding-props.js'
import { moveGraphCamera } from './engine-camera.js'
import { currentLayoutArtifacts } from './engine-layout-artifacts.js'
import type { EngineState } from './engine-state.js'
import type { GraphEngine } from './graph-engine.js'
import type { GraphStyleValue } from './graph-style-picker.js'
import { addOwnGroups, groupByFields, isSameGrouping } from './grouping-tree.js'
import { haveSameKeys, isSameList } from './group-index.js'
import {
  isSameGroup,
  type GraphViewGroup,
  type GraphViewGrouping
} from './grouped-view.js'
import { fieldId } from './menu-row.js'
import { updateGraphPresentation } from './presentation-update.js'
import { createGraphStructure, getGraphLayers } from './structure.js'
import { getViewParts, setViewPart } from './view-parts.js'

/**
 * Something in your data by which people can group nodes. The fields of a
 * `GraphStylePicker` fit as well. Those for edges are left out.
 */
export interface GraphGroupField<NodeData = unknown> {
  /** Name in the menus, such as `Team`. */
  readonly label: string
  /** Names the field in the choice. Defaults to the label. */
  readonly id?: string
  /**
   * The value of a node. Nodes with the same value form a group. A node without
   * a value stays outside. For numbers, return a range such as `0 to 99`.
   */
  readonly nodeValue?: (node: GraphNode<NodeData>) => GraphStyleValue
  /** Name of the group for a value. */
  readonly formatValue?: (value: string | number | null) => string
}

/** A group that a person made from a selection. */
export interface GraphOwnGroup {
  readonly id: string
  readonly label: string
  readonly nodeIds: readonly GraphId[]
}

/** What a person chose, as plain JSON. */
export interface GraphGroupingChoice {
  /** IDs of the fields, the outer groups first. */
  readonly groupBy: readonly string[]
  /** Groups that were made from a selection, the oldest first. */
  readonly ownGroups: readonly GraphOwnGroup[]
  /** Other groups that were taken apart. */
  readonly ungrouped: readonly string[]
  /** New names of other groups by their ID. */
  readonly names: Readonly<Record<string, string>>
}

/** Turns the groups of the app into those to show. */
export type GroupPick = (
  own: readonly GraphViewGroup[] | undefined
) => readonly GraphViewGroup[] | undefined

/** What the engine needs from the groups that a person chose. */
export interface GraphGroupingControl<NodeData = unknown, EdgeData = unknown> {
  /** Layouts that these groups cause move the nodes instead of replacing them. */
  readonly glides: boolean | undefined
  /** New groups are in place. Undefined when they do not come from here. */
  shown(): boolean | undefined
  /** The groups for data that is about to arrive. */
  forGraph(
    graph: RawGraphInput<NodeData, EdgeData>
  ): GraphViewGrouping | undefined
  readonly choice: GraphGroupingChoice
  setFields(
    fields: readonly GraphGroupField<NodeData>[],
    onError?: (error: unknown) => void
  ): void
  fieldName(id: string): string
  set(next: Partial<GraphGroupingChoice>): void
  /** Makes a group. Returns its ID. */
  add(nodeIds: readonly GraphId[], label: (count: number) => string): string
  rename(groupId: string, label: string): void
  ungroup(groupId: string): void
  /** Opens or closes all groups. */
  setAllClosed(closed: boolean): void
  /** Returns how to stop listening. */
  onChange(listener: () => void): () => void
}

export const NO_GROUPING: GraphGroupingChoice = Object.freeze({
  groupBy: Object.freeze([]),
  ownGroups: Object.freeze([]),
  ungrouped: Object.freeze([]),
  names: Object.freeze({})
})

/** On the first group, so that a saved view brings the choice back. */
const MARK = 'graphora:grouping'
/** Pictures to return to. */
const MAX_PICTURES = 6

interface Picture {
  readonly places: ReadonlyMap<string, Point>
  readonly routes: readonly LayoutEdgeRoute[] | null
  readonly camera: ViewportState
  readonly lastFit: unknown
}

export const isUngrouped = (choice: GraphGroupingChoice): boolean =>
  isSameGrouping(choice, NO_GROUPING)

const markOf = (groups: readonly GraphViewGroup[] | undefined): string => {
  const mark = groups?.[0]?.attributes?.[MARK]
  return typeof mark === 'string' ? mark : ''
}

/** Checks a choice that can come from anywhere. */
export function readChoice(input: unknown): GraphGroupingChoice {
  const isTexts = (value: unknown): value is readonly string[] =>
    Array.isArray(value) && value.every((entry) => typeof entry === 'string')
  const { groupBy, ownGroups, ungrouped, names } = {
    ...NO_GROUPING,
    ...(input as Partial<GraphGroupingChoice>)
  }
  if (
    !isTexts(groupBy) ||
    !isTexts(ungrouped) ||
    typeof names !== 'object' ||
    names === null ||
    !isTexts(Object.values(names)) ||
    !Array.isArray(ownGroups) ||
    !ownGroups.every(
      (group: Partial<GraphOwnGroup> | null) =>
        typeof group?.id === 'string' &&
        group.id.trim() !== '' &&
        typeof group.label === 'string' &&
        Array.isArray(group.nodeIds) &&
        group.nodeIds.every(
          (id) => typeof id === 'string' || Number.isFinite(id)
        )
    ) ||
    new Set(ownGroups.map(({ id }) => id)).size < ownGroups.length
  )
    throw new TypeError(
      'This is not a grouping. Pass what getGrouping or onGroupingChange returned.'
    )
  return { groupBy: [...new Set(groupBy)], ownGroups, ungrouped, names }
}

/** The groups that people choose in this graph. All controls share them. */
export function groupingOf<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initial: Partial<GraphGroupingChoice> = {}
): GraphGroupingControl<NodeData, EdgeData> {
  const state = engine['state']
  return (state.grouping ??= createGrouping(engine, readChoice(initial)))
}

function createGrouping<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initial: GraphGroupingChoice
): GraphGroupingControl<NodeData, EdgeData> {
  type Field = GraphGroupField<NodeData>
  const state = engine['state']
  let choice = initial
  let fields: readonly Field[] = []
  let report = (error: unknown): void => {
    throw error
  }
  const listeners = new Set<() => void>()
  /** The groups from fields, and the function that shows them. */
  let byField: readonly GraphViewGroup[] = []
  let readFrom: readonly GraphNode<NodeData>[] = []
  let shownFor = NO_GROUPING
  /** The mark on the groups that were asked for, and on those in place. */
  let wanted = ''
  let applied = ''
  /** A saved view brought its groups and its places. */
  let restored = false
  let glides: boolean | undefined
  const pictures = new Map<string, Picture>()

  const chosenField = (id: string) =>
    fields.find((field) => fieldId(field) === id)
  const config = () => engine.getViewConfiguration().grouping
  const isBusy = () => engine.getDiagnostics().runtime.activeLayouts > 0
  const isPlaced = () => {
    const { nodes } = engine.viewSnapshot()
    return nodes.length > 0 && nodes.every(({ position }) => position !== null)
  }

  function groupsFor(
    nodes: readonly GraphNode<NodeData>[]
  ): readonly GraphViewGroup[] {
    const chosen = choice.groupBy.flatMap((id) => chosenField(id) ?? [])
    return groupByFields(
      nodes,
      chosen.filter(({ nodeValue }) => nodeValue)
    )
  }

  function createPick(): GroupPick {
    const { nodes } = engine.snapshot()
    const known = new Map(nodes.map(({ key, id }) => [key, id]))
    const current = choice
    const base = byField
    const usesFields = current.groupBy.length > 0
    const attributes = { [MARK]: JSON.stringify(current) }
    return (own) => {
      const groups = addOwnGroups(
        usesFields ? base : (own ?? []),
        current,
        known
      )
      const [first, ...rest] = groups
      wanted = first ? attributes[MARK]! : ''
      if (!first) return own || usesFields ? [] : undefined
      return [
        { ...first, attributes: { ...first.attributes, ...attributes } },
        ...rest
      ]
    }
  }

  /** Shows the choice with the current data. */
  function refresh(): void {
    if (state.destroyed) return
    const { nodes } = engine.snapshot()
    let next: readonly GraphViewGroup[]
    try {
      next = groupsFor(nodes)
    } catch (error) {
      return report(error)
    }
    const isSameData =
      isSameList(next, byField, isSameGroup) &&
      // Nodes of an own group can arrive later.
      (choice.ownGroups.length === 0 || haveSameKeys(nodes, readFrom))
    readFrom = nodes
    if (isSameData && shownFor === choice) return
    // Old places do not fit nodes that changed their group.
    if (!isSameData && shownFor === choice)
      for (const mark of [...pictures.keys()])
        if (mark !== '') pictures.delete(mark)
    byField = next
    shownFor = choice
    show(isUngrouped(choice) ? null : memoize(createPick()))
  }

  function show(pick: GroupPick | null): void {
    if (!pick) wanted = ''
    if (!state.pickGroups) {
      if (!pick) return
      groupWithoutHost(engine, (error) => report(error))
    }
    state.pickGroups?.(pick)
  }

  function keepPicture(): void {
    if (isBusy() || !isPlaced() || config()?.collapsedGroupIds?.length) return
    pictures.delete(applied)
    pictures.set(applied, {
      places: new Map(
        engine
          .snapshot()
          .nodes.flatMap(({ key, position }) =>
            position ? [[key, position] as const] : []
          )
      ),
      routes: currentLayoutArtifacts(state).edgeRoutes,
      camera: engine.getViewport(),
      lastFit: state.lastFit
    })
    if (pictures.size > MAX_PICTURES)
      pictures.delete(pictures.keys().next().value!)
  }

  /** Brings nodes, routes and camera back to where they were. */
  function returnTo({ places, routes, camera, lastFit }: Picture): void {
    if (state.destroyed) return
    const isFitted = state.lastFit !== lastFit && state.lastFit?.ofLayout
    const layout: CustomGraphLayout<NodeData, EdgeData> = {
      name: 'earlier-picture',
      capabilities: { edgeRoutes: true, nodeGeometry: 'optional' },
      run: ({ nodes, edges }, context) => {
        const shown = new Set(edges.map(({ key }) => key))
        return Promise.resolve({
          positions: nodes.map(({ id, key }) => ({
            id,
            key,
            position: places.get(key)!
          })),
          bounds: null,
          ...(context?.geometry && {
            provenance: context.geometry.provenance
          }),
          ...(routes && {
            edgeRoutes: {
              mode: 'replace' as const,
              items: routes.filter(({ key }) => shown.has(key))
            }
          })
        })
      }
    }
    const { finished } = engine.startLayout(layout, {
      animate: true,
      fitToView: false
    })
    finished.then(
      () => {
        // The camera only goes back when the groups had moved it.
        if (!isFitted || state.destroyed) return
        const { center, zoom } = camera
        const viewport = moveGraphCamera(engine, { center, zoom })
        state.onLayoutFit?.(viewport)
      },
      // Whatever ended it has other plans for the nodes.
      () => undefined
    )
  }

  function change(next: GraphGroupingChoice): void {
    if (state.destroyed || isSameGrouping(choice, next)) return
    if (wanted === applied) keepPicture()
    choice = next
    refresh()
    for (const listener of [...listeners]) listener()
  }

  /** A saved view put its own groups into the engine. */
  function adopt(): void {
    const grouping = config()
    const mark = markOf(grouping?.groups)
    if (mark === applied || mark === wanted) return
    let next = NO_GROUPING
    try {
      if (mark) next = readChoice(JSON.parse(mark))
    } catch {
      // Somebody else uses the same attribute.
      return
    }
    choice = next
    applied = mark
    restored = true
    pictures.clear()
    getViewParts(engine)
      .get('groups')
      ?.write([...(grouping?.collapsedGroupIds ?? [])])
    refresh()
    for (const listener of [...listeners]) listener()
  }

  engine.onAnyLifecycle(({ type }) => {
    if (type === 'render:after') adopt()
    else if (type === 'layout:completed') glides = undefined
  })
  engine.on('graph:changed', ({ reason }) => {
    if (reason !== 'position:update' && !isUngrouped(choice)) refresh()
  })
  setViewPart(engine, 'grouping', {
    read: () => choice,
    write: (next: GraphGroupingChoice) => change(next)
  })

  return {
    get glides() {
      return glides
    },
    get choice() {
      return choice
    },
    shown() {
      const mark = markOf(config()?.groups)
      if (restored) {
        restored = false
        return false
      }
      if (mark === applied || mark !== wanted) return undefined
      applied = mark
      // Nothing moves before the first picture.
      glides = !isBusy() && isPlaced() ? true : undefined
      const picture = pictures.get(mark)
      if (
        !picture ||
        !engine.viewSnapshot().nodes.every(({ key }) => picture.places.has(key))
      )
        return true
      // The host may start a layout in the same step.
      queueMicrotask(() => returnTo(picture))
      return false
    },
    forGraph({ nodes }) {
      if (choice.groupBy.length === 0 || !wanted) return undefined
      try {
        const coming = nodes.map(
          (node) => ({ ...node, key: String(node.id) }) as GraphNode<NodeData>
        )
        const groups = addOwnGroups(
          groupsFor(coming),
          choice,
          new Map(coming.map(({ key, id }) => [key, id]))
        )
        const ids = new Set(groups.map(({ id }) => id))
        const closed = config()?.collapsedGroupIds ?? []
        return {
          groups,
          collapsedGroupIds: closed.filter((id) => ids.has(id))
        }
      } catch {
        // It is reported once the data is here.
        return undefined
      }
    },
    setFields(next, onError) {
      fields = next
      if (onError) report = onError
      refresh()
    },
    fieldName(id) {
      return chosenField(id)?.label ?? id
    },
    set(next) {
      const isNewField =
        next.groupBy && String(next.groupBy) !== String(choice.groupBy)
      change(
        readChoice({
          ...choice,
          // They belong to the old groups.
          ...(isNewField && { ungrouped: [] }),
          ...next
        })
      )
    },
    add(nodeIds, label) {
      const taken = new Set([
        ...choice.ownGroups.map(({ id }) => id),
        ...(config()?.groups ?? []).map(({ id }) => id)
      ])
      let count = 1
      while (taken.has(`own-${count}`)) count++
      const id = `own-${count}`
      change({
        ...choice,
        ownGroups: [
          ...choice.ownGroups,
          { id, label: label(count), nodeIds: [...nodeIds] }
        ]
      })
      return id
    },
    rename(groupId, label) {
      const isOwn = choice.ownGroups.some(({ id }) => id === groupId)
      change({
        ...choice,
        ...(isOwn
          ? {
              ownGroups: choice.ownGroups.map((group) =>
                group.id === groupId ? { ...group, label } : group
              )
            }
          : { names: { ...choice.names, [groupId]: label } })
      })
    },
    ungroup(groupId) {
      const names = Object.fromEntries(
        Object.entries(choice.names).filter(([id]) => id !== groupId)
      )
      const isOwn = choice.ownGroups.some(({ id }) => id === groupId)
      change({
        ...choice,
        names,
        ...(isOwn
          ? {
              ownGroups: choice.ownGroups.filter(({ id }) => id !== groupId)
            }
          : { ungrouped: [...choice.ungrouped, groupId] })
      })
    },
    setAllClosed(closed) {
      getViewParts(engine)
        .get('groups')
        ?.write(closed ? (config()?.groups ?? []).map(({ id }) => id) : [])
    },
    onChange(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    }
  }
}

/** Equal groups of the app give the same groups, however often a host asks. */
function memoize(pick: GroupPick): GroupPick {
  let from: readonly GraphViewGroup[] | undefined
  let groups: readonly GraphViewGroup[] | undefined
  let isKnown = false
  return (own) => {
    if (!isKnown || own !== from) {
      groups = pick(own)
      from = own
      isKnown = true
    }
    return groups
  }
}

/** Without a component, the control draws boxes and runs layouts itself. */
export function groupWithoutHost<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  onError: (error: unknown) => void
): void {
  const state: EngineState<NodeData, EdgeData> = engine['state']
  const own = engine.getViewConfiguration().grouping
  let applied = own
  const structure = createGraphStructure<NodeData, EdgeData>({
    onChange: sync,
    onCollapsedGroupsChange: () => undefined,
    onCollapsedNodesChange: () => undefined,
    onError
  })
  const read = () =>
    structure.update({
      groups: own?.groups,
      defaultCollapsedGroupIds: own?.collapsedGroupIds,
      // An app with groups draws them already.
      groupBackground: !own,
      collapseControls: !own
    }).viewGroups
  function sync(): void {
    if (state.destroyed) return
    const next = read()
    const { needsLayout, errors } = updateGraphPresentation(
      engine,
      { viewGroups: applied },
      { viewGroups: next }
    )
    applied = next
    errors.forEach(onError)
    if (needsLayout)
      runGraphLayout(engine, undefined, undefined).catch((error: unknown) => {
        if (!isAbort(error)) onError(error)
      })
  }
  read()
  structure.mount(engine, getGraphLayers(state.renderer ?? {}))
}

const isAbort = (error: unknown) =>
  (error as { name?: unknown } | null)?.name === 'AbortError'
