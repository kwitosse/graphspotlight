import type { GraphId } from '@graphspotlight/core'

import type { GraphEngine } from './graph-engine.js'
import type { ChangesPart } from './graph-changes.js'
import type { GraphGroupingChoice } from './graph-grouping.js'
import type { FilterPart } from './graph-filter.js'
import { nodeName } from './graph-items.js'
import type { LegendPart } from './graph-legend.js'
import type { NeighborsPart } from './graph-expand.js'
import type { GraphNeighborhoodFocus } from './graph-neighborhood.js'
import type { AnalysisPart } from './graph-analysis.js'
import type { PathPart } from './graph-path-finder.js'
import type { PatternPart } from './graph-pattern-finder.js'
import type { GraphHiddenItems } from './hidden-items.js'
import type { OpenedView } from './graph-saved-views.js'
import { getViewParts } from './view-parts.js'
import { isSameValue, type ViewValues } from './view-values.js'

/**
 * What a person can change while exploring. `groups` are closed groups and
 * branches, `neighbors` are opened nodes of a `GraphExpand`, `grouping` is by
 * what they grouped the nodes, `layout` is the choice in a
 * `GraphLayoutPicker`, `filter` also covers a legend and a timeline,
 * `merged` are the lines of a `GraphMergedEdges` that show each edge, `focus`
 * is a neighborhood, `changes` is the choice of a version, `analysis` is the
 * question that a `GraphAnalysis` answers, `pattern` is what a
 * `GraphPatternFinder` searches for, and `view` is the view that someone opened
 * in `GraphSavedViews`.
 */
export type GraphHistoryPart =
  | 'groups'
  | 'neighbors'
  | 'merged'
  | 'grouping'
  | 'layout'
  | 'filter'
  | 'focus'
  | 'path'
  | 'pattern'
  | 'changes'
  | 'analysis'
  | 'view'
  | 'hidden'
  | 'selection'
  | 'camera'

/** What a person did in one step. */
export interface GraphHistoryChange {
  /** `start` is how the graph looked at first. */
  readonly part: GraphHistoryPart | 'start'
  /**
   * `on` opens, hides, selects or starts something. `off` closes it, shows it
   * again or ends it. `change` is everything else.
   */
  readonly action: 'on' | 'off' | 'change'
  /**
   * Names of the first groups, nodes, edges or values, at most 10. For a path,
   * its two ends. For `changes`, the version: `before`, `both` or `after`. For
   * an analysis, the question. For a pattern, its nodes or the shape. For a
   * layout or a saved view, its name. For the camera, nothing.
   */
  readonly names: readonly string[]
  /** How many groups, nodes, edges or values changed. */
  readonly count: number
}

const MAX_NAMES = 10

type Selection = Pick<
  ReturnType<GraphEngine['getInteractionState']>,
  'selectedNodeIds' | 'selectedEdgeIds'
>

/** Values of the parts by their name, without the camera. */
export type HistoryValues = ViewValues

/** Which part of a history the value of a control belongs to. */
export function partOf(name: string): GraphHistoryPart {
  // The second legend of a graph is called `legend 2`.
  const [kind] = name.split(' ')
  if (kind === 'branches') return 'groups'
  if (kind === 'legend' || kind === 'time') return 'filter'
  return kind as GraphHistoryPart
}

/** Whether a person only goes through what one search has found. */
export const isSameSearch = (name: string, a: unknown, b: unknown) =>
  name === 'path'
    ? isSameValue((a as PathPart).ends, (b as PathPart).ends)
    : name === 'pattern' &&
      isSameValue((a as PatternPart)?.query, (b as PatternPart)?.query)

/** Says what is new. `name` is the part that changed. */
export function describeChange<N, E>(
  engine: GraphEngine<N, E>,
  name: string,
  before: unknown,
  after: unknown
): GraphHistoryChange {
  const part = partOf(name)
  const kind = name.split(' ')[0]
  const node = (id: GraphId) => {
    const found =
      engine.store.getNode(id) ??
      engine.viewSnapshot().nodes.find(({ key }) => key === String(id))
    return found ? nodeName(found) : String(id)
  }
  const edge = (id: GraphId) => {
    const found = engine.store.getEdge(id)
    if (!found) return String(id)
    return (
      found.label ||
      `${node(found.source)} ${found.directed ? '→' : '—'} ${node(found.target)}`
    )
  }
  const list = <Id>(
    action: GraphHistoryChange['action'],
    ids: readonly Id[],
    toName: (id: Id) => string
  ): GraphHistoryChange => ({
    part,
    action,
    names: ids.slice(0, MAX_NAMES).map(toName),
    count: ids.length
  })
  /** Compares two lists. Something new counts more than what is gone. */
  const compare = (
    old: readonly string[],
    now: readonly string[],
    toName: (id: string) => string = String
  ): GraphHistoryChange => {
    const [was, is] = [new Set(old), new Set(now)]
    const added = now.filter((id) => !was.has(id))
    const removed = old.filter((id) => !is.has(id))
    const action =
      added.length > 0 && removed.length > 0
        ? 'change'
        : added.length > 0
          ? 'on'
          : removed.length > 0
            ? 'off'
            : 'change'
    return list(action, added.length > 0 ? added : removed, toName)
  }

  if (kind === 'groups') {
    const labels = new Map(
      engine
        .getViewConfiguration()
        .grouping?.groups.map(({ id, label }) => [id, label ?? id])
    )
    // A person sees an open group as something that is on.
    return compare(
      after as readonly string[],
      before as readonly string[],
      (id) => labels.get(id) ?? id
    )
  }
  if (kind === 'grouping') {
    const [old, now] = [before, after] as [
      GraphGroupingChoice,
      GraphGroupingChoice
    ]
    const ownIds = ({ ownGroups }: GraphGroupingChoice) =>
      ownGroups.map(({ id }) => `own ${id}`)
    const isRenamed =
      String([old.groupBy, ownIds(old), old.ungrouped]) ===
      String([now.groupBy, ownIds(now), now.ungrouped])
    if (isRenamed) {
      const label = [
        ...now.ownGroups.map(({ label }) => label),
        ...Object.values(now.names)
      ].filter(
        (label) =>
          !Object.values(old.names).includes(label) &&
          !old.ownGroups.some((group) => group.label === label)
      )
      return list('change', label.slice(0, 1), String)
    }
    // A group that is taken apart is something that was on.
    const toIds = (own: GraphGroupingChoice, other: GraphGroupingChoice) => [
      ...own.groupBy.map((id) => `field ${id}`),
      ...ownIds(own),
      ...other.ungrouped
        .filter((id) => !own.ungrouped.includes(id))
        .map((id) => `group ${id}`)
    ]
    return compare(toIds(old, now), toIds(now, old), (entry) => {
      const [kind] = entry.split(' ', 1)
      const id = entry.slice(kind!.length + 1)
      if (kind === 'field') return engine['state'].grouping?.fieldName(id) ?? id
      if (kind === 'own')
        return (
          [...now.ownGroups, ...old.ownGroups].find((group) => group.id === id)
            ?.label ?? id
        )
      return (
        now.names[id] ??
        old.names[id] ??
        engine
          .getViewConfiguration()
          .grouping?.groups.find((group) => group.id === id)?.label ??
        // The value at the end of an ID such as `Team=Shop`.
        decodeURIComponent(id.slice(id.lastIndexOf('=') + 1))
      )
    })
  }
  if (kind === 'branches')
    return compare(
      (after as readonly GraphId[]).map(String),
      (before as readonly GraphId[]).map(String),
      node
    )
  if (kind === 'neighbors') {
    const [old, now] = [before, after].map(
      (value) => new Map(value as NeighborsPart)
    )
    const opened = [...now!].filter(
      ([id, count]) => count > (old!.get(id) ?? -1)
    )
    // Closing a node also closes those that only it brought in.
    const closed = [...old!].filter(
      ([id, count]) => count > (now!.get(id) ?? -1)
    )
    const ids = (opened.length > 0 ? opened : closed).map(([id]) => id)
    return list(opened.length > 0 ? 'on' : 'off', ids, node)
  }
  if (kind === 'merged')
    return compare(
      before as readonly string[],
      after as readonly string[],
      (id) => {
        const [, , from, to, isDirected] = JSON.parse(id) as GraphId[]
        return `${node(from!)} ${isDirected ? '→' : '—'} ${node(to!)}`
      }
    )
  if (kind === 'filter' || kind === 'legend') {
    const toList = ({ hidden, ranges }: FilterPart | LegendPart) => [
      ...(Array.isArray(hidden)
        ? (hidden as readonly string[])
        : Object.entries(hidden).flatMap(([facet, values]) =>
            (values as readonly string[]).map((value) => `${facet}\0${value}`)
          )),
      ...Object.keys(ranges).map((id) => `${id}\0`)
    ]
    const [old, now] = [before, after].map((value) =>
      toList(value as FilterPart | LegendPart)
    )
    // The ranges of a legend have no names.
    return compare(old!, now!, (entry) =>
      kind === 'legend'
        ? (/^\d+\/(.*)\/\d+$/.exec(entry)?.[1] ?? '')
        : entry.split('\0')[1] || entry.split('\0')[0]!
    )
  }
  if (kind === 'time')
    return list(after === null ? 'off' : 'change', [], String)
  if (kind === 'focus') {
    const [old, now] = [before, after] as [
      GraphNeighborhoodFocus,
      GraphNeighborhoodFocus
    ]
    if (now.nodeId === null)
      return list('off', old.nodeId === null ? [] : [old.nodeId], node)
    return list(old.nodeId === now.nodeId ? 'change' : 'on', [now.nodeId], node)
  }
  if (kind === 'path') {
    const [old, now] = [before, after] as [PathPart, PathPart]
    const ends = (now.isOpen ? now : old).ends.filter((id) => id !== null)
    const isSameEnds = old.isOpen && isSameValue(old.ends, now.ends)
    return list(
      !now.isOpen ? 'off' : isSameEnds ? 'change' : 'on',
      ends as readonly GraphId[],
      node
    )
  }
  if (kind === 'pattern') {
    const [old, now] = [before, after] as [PatternPart, PatternPart]
    const { query } = (now ?? old)!
    return list(
      !now ? 'off' : isSameSearch(kind, old, now) ? 'change' : 'on',
      'shape' in query ? [query.label] : query.nodeIds,
      'shape' in query ? String : node
    )
  }
  if (kind === 'changes') {
    const [old, now] = [before, after] as [ChangesPart, ChangesPart]
    return list(
      'change',
      old.version === now.version ? [] : [now.version],
      String
    )
  }
  if (kind === 'analysis') {
    const now = after as AnalysisPart
    const { question } = now ?? (before as NonNullable<AnalysisPart>)
    return list(now ? 'on' : 'off', [question], String)
  }
  if (kind === 'layout') {
    const nameOf = getViewParts(engine).get(name)?.nameOf ?? String
    return list(after === null ? 'off' : 'on', [after], nameOf)
  }
  if (kind === 'view') {
    const opened = after as OpenedView | null
    return list(opened ? 'on' : 'off', opened ? [opened.name] : [], String)
  }
  if (kind === 'hidden') {
    const toList = ({ nodeIds, edgeIds }: GraphHiddenItems) => [
      ...nodeIds.map((id) => `n${id}`),
      ...edgeIds.map((id) => `e${id}`)
    ]
    return compare(
      toList(before as GraphHiddenItems),
      toList(after as GraphHiddenItems),
      (id) => (id.startsWith('n') ? node(id.slice(1)) : edge(id.slice(1)))
    )
  }
  const { selectedNodeIds, selectedEdgeIds } = after as Selection
  const items = [
    ...selectedNodeIds.map((id) => () => node(id)),
    ...selectedEdgeIds.map((id) => () => edge(id))
  ]
  return list(items.length > 0 ? 'on' : 'off', items, (name) => name())
}

/** The English name of a step. */
export function stepName({
  part,
  action,
  names,
  count
}: GraphHistoryChange): string {
  const [first = '', second = ''] = names
  const what = (many: string) => (count === 1 ? first : `${count} ${many}`)
  switch (part) {
    case 'start':
      return 'Start'
    case 'groups':
      return action === 'change'
        ? 'Changed groups'
        : `${action === 'on' ? 'Opened' : 'Closed'} ${what('groups')}`
    case 'neighbors':
      return `${action === 'on' ? 'Opened' : 'Closed'} neighbors of ${what('nodes')}`
    case 'merged':
      return `${action === 'off' ? 'Merged' : 'Showed'} the edges ${count === 1 ? first : `of ${count} lines`}`
    case 'grouping':
      return action === 'change'
        ? names.length === 0
          ? 'Changed the grouping'
          : count === 1
            ? `Named the group ${first}`
            : `Grouped: ${names.join(', ')}`
        : `${action === 'on' ? 'Grouped' : 'Ungrouped'}: ${names.join(', ')}`
    case 'layout':
      return `Layout: ${first}`
    case 'filter':
      if (action !== 'change' && first)
        return `Filter: ${what('values')} ${action === 'on' ? 'off' : 'on'}`
      return action === 'off' ? 'Reset the filter' : 'Changed the filter'
    case 'focus':
      return action === 'off' ? 'Left the focus' : `Focused on ${first}`
    case 'path':
      return action === 'off'
        ? 'Closed the path'
        : `Path from ${first} to ${second}${count > 2 ? ` and ${count - 2} more` : ''}`
    case 'pattern':
      return action === 'off'
        ? 'Closed the pattern search'
        : count > 1
          ? `Places like ${first} and ${count === 2 ? second : `${count - 1} more`}`
          : `Pattern: ${first}`
    case 'changes':
      return first ? `Version: ${first}` : 'Changed how unchanged items look'
    case 'analysis':
      return action === 'off' ? 'Closed the analysis' : first
    case 'view':
      return first ? `Opened the view ${first}` : 'Left the view'
    case 'hidden':
      return `${action === 'off' ? 'Showed' : 'Hid'} ${what('items')}`
    case 'selection':
      return action === 'off'
        ? 'Cleared the selection'
        : `Selected ${what('items')}`
    default:
      return 'Moved the view'
  }
}
