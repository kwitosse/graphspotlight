import { createOverviewGroupsInSlices } from '@graphspotlight/analytics/internal'
import type { GraphId } from '@graphspotlight/core'
import { GROUP_COLORS, OTHER_COLOR } from '@graphspotlight/core/internal'
import { renderColorScheme } from '@graphspotlight/renderer/internal'

import type { EngineState } from './engine-state.js'
import type { GraphViewGroup } from './grouped-view.js'
import { dropOldOverview, OVERVIEW_MARK, showsOverview } from './overview.js'
import { getViewParts } from './view-parts.js'

/** Fewer groups tell nothing about the graph. */
const MIN_GROUPS = 3

/**
 * Finds the groups of the graph and shows them closed. They take in what
 * arrives later, and go when the app loads another graph.
 */
export async function showOverview<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  signal: AbortSignal | undefined
): Promise<boolean> {
  const { engine, overview } = state
  // The effects of a React component may still be running.
  await Promise.resolve()
  // Nothing would draw the buttons that open a group.
  if (!state.pickGroups) return false
  const { groups, defaultCollapsedGroupIds } =
    await createOverviewGroupsInSlices(engine.snapshot(), {
      ...(typeof overview === 'object' && overview),
      signal
    })
  const outer = groups.filter(({ parentId }) => parentId === undefined)
  if (
    state.destroyed ||
    state.overview === false ||
    outer.length < MIN_GROUPS
  ) {
    dropOldOverview(state)
    return false
  }
  state.stopOverview?.()

  // First, or every group would be open for a moment.
  getViewParts(engine).get('groups')?.write(defaultCollapsedGroupIds)
  let members: readonly GraphViewGroup[] = groups
  const show = () => {
    const shown = paint(members, renderColorScheme(state.theme))
    state.pickGroups?.(() => shown)
  }
  show()

  // A host can show them a moment later.
  let wasShown = false
  let theme = state.theme
  const stops = [
    engine.onAnyLifecycle(({ type }) => {
      if (type !== 'render:after') return
      if (showsOverview(state)) wasShown = true
      else if (wasShown) return state.stopOverview?.()
      if (theme === state.theme) return
      theme = state.theme
      show()
    }),
    engine.on('graph:changed', ({ reason }) => {
      if (reason === 'position:update') return
      const next = withNewNodes(members, engine.snapshot())
      state.overviewIsOld = !next
      if (next === members) return
      if (next) {
        members = next
        return show()
      }
      // The layout of the new graph finds its groups. None may be coming.
      setTimeout(() => {
        if (engine.getDiagnostics().runtime.activeLayouts === 0)
          dropOldOverview(state)
      })
    })
  ]
  state.overviewIsLate = () =>
    countMembers(members) !==
    countMembers(engine.getViewConfiguration().grouping?.groups ?? [])
  state.overviewFor = (graph) => {
    const coming = showsOverview(state) && withNewNodes(members, graph)
    return coming
      ? {
          groups: coming,
          collapsedGroupIds:
            engine.getViewConfiguration().grouping?.collapsedGroupIds ?? []
        }
      : undefined
  }
  state.stopOverview = () => {
    for (const stop of stops) stop()
    state.overviewIsOld = false
    state.stopOverview = null
    state.overviewFor = null
    state.overviewIsLate = null
  }
  return true
}

const countMembers = (groups: readonly GraphViewGroup[]): number =>
  groups.reduce((sum, { nodeIds = [] }) => sum + nodeIds.length, 0)

/** The largest groups get a color, which everything inside them shares. */
function paint(
  groups: readonly GraphViewGroup[],
  scheme: 'light' | 'dark'
): readonly GraphViewGroup[] {
  const colors = new Map<string, string>()
  let next = 0
  return groups.map((group, index) => {
    const isOther = group.id.endsWith('null]')
    const color =
      (group.parentId !== undefined && colors.get(group.parentId)) ||
      (isOther ? undefined : GROUP_COLORS[scheme][next++]) ||
      OTHER_COLOR[scheme]
    colors.set(group.id, color)
    return {
      ...group,
      style: { color },
      ...(index === 0 && { attributes: { [OVERVIEW_MARK]: true } })
    }
  })
}

/**
 * Puts new nodes into the group with most of their neighbors, so that the
 * others stay as people know them. Returns undefined for another graph, or for
 * one that lost most of its nodes.
 */
function withNewNodes(
  groups: readonly GraphViewGroup[],
  {
    nodes,
    edges = []
  }: {
    readonly nodes: readonly { readonly id: GraphId }[]
    readonly edges?: readonly {
      readonly source: GraphId
      readonly target: GraphId
    }[]
  }
): readonly GraphViewGroup[] | undefined {
  const groupOf = new Map<string, number>()
  groups.forEach(({ nodeIds = [] }, index) => {
    for (const id of nodeIds) groupOf.set(String(id), index)
  })
  const arrived = new Map<string, GraphId>()
  for (const { id } of nodes)
    if (!groupOf.has(String(id))) arrived.set(String(id), id)
  const stayed = nodes.length - arrived.size
  if (stayed < Math.max(nodes.length, groupOf.size) / 2) return undefined
  if (arrived.size === 0) return groups

  const neighbors = new Map<string, string[]>()
  const connect = (from: string, to: string) => {
    if (!arrived.has(from)) return
    const known = neighbors.get(from)
    if (known) known.push(to)
    else neighbors.set(from, [to])
  }
  for (const { source, target } of edges) {
    connect(String(source), String(target))
    connect(String(target), String(source))
  }
  const added = new Map<number, GraphId[]>()
  // A node can arrive together with its only neighbor, which then comes first.
  for (
    let round = [...arrived.keys()], placed = true;
    placed && round.length > 0;
  ) {
    placed = false
    const rest: string[] = []
    for (const key of round) {
      const counts = new Map<number, number>()
      for (const neighbor of neighbors.get(key) ?? []) {
        const group = groupOf.get(neighbor)
        if (group !== undefined) counts.set(group, (counts.get(group) ?? 0) + 1)
      }
      if (counts.size === 0) {
        rest.push(key)
        continue
      }
      const [best] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))
      groupOf.set(key, best)
      added.set(best, [...(added.get(best) ?? []), arrived.get(key)!])
      placed = true
    }
    round = rest
  }
  return added.size === 0
    ? groups
    : groups.map((group, index) =>
        added.has(index)
          ? {
              ...group,
              nodeIds: [...(group.nodeIds ?? []), ...added.get(index)!]
            }
          : group
      )
}
