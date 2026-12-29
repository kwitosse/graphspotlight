import type { GraphId } from '@graphspotlight/core'

import type { HierarchicalLayoutOptions } from './hierarchical.js'
import { findCycles } from './hierarchical-previous.js'
import type { LayoutNodePosition } from './types.js'

/** A rule that a picture of the hierarchical layout could not keep. */
export interface LayoutRuleConflict {
  readonly rule: 'mainPath' | 'nodeOrder' | 'pinnedNodes'
  /**
   * The nodes beside the main path, two nodes in the wrong order, or two pinned
   * nodes that leave no way for the edges between them to lead forward.
   */
  readonly nodeIds: readonly GraphId[]
  /** Says in English what happened, for a log or a developer. */
  readonly message: string
}

/** The pinned nodes of a picture and the edges of its graph. */
export interface LayoutPins {
  readonly pinnedNodeIds: readonly GraphId[]
  readonly edges: readonly {
    readonly source: GraphId
    readonly target: GraphId
  }[]
}

type Place = LayoutNodePosition & {
  readonly along: number
  readonly across: number
}

/** The same as `DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING`. */
const DEFAULT_RANK_SPACING = 80
/** Smaller differences come from rounding. */
const TOLERANCE = 0.5

/**
 * Compares a picture of the hierarchical layout with its rules. Two of them can
 * fail without an error, because they depend on the data: `mainPath` when two of
 * its nodes share a layer, and `mainPath` or `nodeOrder` when they would tear an
 * open group apart. The rules for layers always hold.
 *
 * With `maxLayersPerRow`, a main path over several rows counts as a conflict.
 * With that option or `groupDirections`, `nodeOrder` and pinned nodes are not
 * checked, because positions alone do not tell which layer a node is in.
 *
 * Pinned nodes stay in place even when that contradicts the edges or the rules
 * for layers. Pass `pins` to find those pairs of pinned nodes as well. Edges of
 * a cycle and edges that a rule turns around do not count.
 */
export function findLayoutRuleConflicts(
  options: Pick<
    HierarchicalLayoutOptions,
    | 'direction'
    | 'mainPath'
    | 'nodeOrder'
    | 'maxLayersPerRow'
    | 'groupDirections'
    | 'firstLayer'
    | 'lastLayer'
    | 'sameLayer'
    | 'rankSpacing'
  >,
  positions: readonly LayoutNodePosition[],
  pins?: LayoutPins
): readonly LayoutRuleConflict[] {
  const horizontal = options.direction === 'LR' || options.direction === 'RL'
  const places = new Map(
    positions.map((node): [string, Place] => {
      const { x, y } = node.position
      return [
        String(node.id),
        { ...node, along: horizontal ? x : y, across: horizontal ? y : x }
      ]
    })
  )
  const known = (ids: readonly GraphId[]) =>
    ids.flatMap((id) => places.get(String(id)) ?? [])
  const conflicts: LayoutRuleConflict[] = []
  const report = (
    rule: LayoutRuleConflict['rule'],
    nodes: readonly Place[],
    message: string
  ) =>
    conflicts.push(
      Object.freeze({
        rule,
        nodeIds: Object.freeze(nodes.map(({ id }) => id)),
        message
      })
    )

  const path = known(options.mainPath ?? [])
  const beside = besideLine(path)
  if (beside.length > 0) {
    const shared = path.find((node) =>
      path.some((other) => other !== node && isSame(node.along, other.along))
    )
    report(
      'mainPath',
      beside,
      `The main path is not straight at ${names(beside)}.` +
        (shared
          ? ` ${names(path.filter(({ along }) => isSame(along, shared.along)))} share a layer.`
          : '')
    )
  }

  if (pins)
    for (const [first, second, message] of findPinConflicts(
      options,
      places,
      pins
    ))
      report('pinnedNodes', [first, second], message)

  if (options.maxLayersPerRow || options.groupDirections) return conflicts
  for (const list of options.nodeOrder ?? []) {
    const nodes = known(list)
    for (const [index, before] of nodes.entries())
      for (const after of nodes.slice(index + 1))
        if (
          isSame(before.along, after.along) &&
          before.across > after.across + TOLERANCE
        )
          report(
            'nodeOrder',
            [before, after],
            `${names([before])} comes after ${names([after])} in their layer.`
          )
  }
  return conflicts
}

const isSame = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE

const names = (nodes: readonly Place[]) =>
  nodes.map(({ id }) => JSON.stringify(id)).join(', ')

/** The nodes that are not on the line that most of them share. */
function besideLine(path: readonly Place[]): readonly Place[] {
  let fewest: readonly Place[] = path
  for (const { across } of path) {
    const others = path.filter((node) => !isSame(node.across, across))
    if (others.length < fewest.length) fewest = others
  }
  return fewest
}

type PinConflict = readonly [first: Place, second: Place, message: string]

function findPinConflicts(
  options: Parameters<typeof findLayoutRuleConflicts>[0],
  places: ReadonlyMap<string, Place>,
  { pinnedNodeIds, edges }: LayoutPins
): PinConflict[] {
  const {
    direction,
    groupDirections,
    maxLayersPerRow,
    sameLayer = []
  } = options
  const forward = direction === 'BT' || direction === 'RL' ? -1 : 1
  const pinned = new Set(
    pinnedNodeIds.map(String).filter((key) => places.has(key))
  )
  const conflicts = new Map<string, PinConflict>()
  if (pinned.size < 2 || groupDirections || maxLayersPerRow) return []
  const add = (first: string, second: string, message: string) => {
    const pair = JSON.stringify([first, second])
    if (!conflicts.has(pair))
      conflicts.set(pair, [places.get(first)!, places.get(second)!, message])
  }
  const nameOf = (key: string) => names([places.get(key)!])
  /** How much further along the second node is. */
  const step = (first: string, second: string) =>
    (places.get(second)!.along - places.get(first)!.along) * forward

  const first = new Set(options.firstLayer?.map(String))
  const last = new Set(options.lastLayer?.map(String))
  const layers = sameLayer.map((list) => new Set(list.map(String)))
  const links = edges
    .map(({ source, target }) => ({
      sourceKey: String(source),
      targetKey: String(target)
    }))
    .filter(
      ({ sourceKey, targetKey }) =>
        sourceKey !== targetKey &&
        places.has(sourceKey) &&
        places.has(targetKey)
    )
  const cycleOf = findCycles(
    [...places.keys()].map((key) => ({ key })),
    links
  )
  const before = new Map<string, string[]>()
  const after = new Map<string, string[]>()
  const list = (map: Map<string, string[]>, key: string, other: string) => {
    const known = map.get(key)
    if (known) known.push(other)
    else map.set(key, [other])
  }
  const forwardLinks = links.filter(
    ({ sourceKey, targetKey }) =>
      cycleOf.get(sourceKey) !== cycleOf.get(targetKey) &&
      !first.has(targetKey) &&
      !last.has(sourceKey) &&
      !layers.some((layer) => layer.has(sourceKey) && layer.has(targetKey))
  )
  for (const { sourceKey, targetKey } of forwardLinks) {
    list(before, targetKey, sourceKey)
    list(after, sourceKey, targetKey)
  }
  /** The closest pinned node on the way along the edges. */
  const closest = (start: string, next: ReadonlyMap<string, string[]>) => {
    const open = [start]
    const seen = new Set(open)
    for (const key of open) {
      if (pinned.has(key)) return key
      for (const other of next.get(key) ?? [])
        if (!seen.has(other)) {
          seen.add(other)
          open.push(other)
        }
    }
    return undefined
  }
  for (const { sourceKey, targetKey } of forwardLinks) {
    if (step(sourceKey, targetKey) > TOLERANCE) continue
    const from = closest(sourceKey, before)
    const to = closest(targetKey, after)
    if (from === undefined || to === undefined) continue
    add(
      from,
      to,
      step(from, to) > TOLERANCE
        ? `${nameOf(from)} and ${nameOf(to)} are pinned too close to each other for the layers between them.`
        : `${nameOf(to)} is not pinned after ${nameOf(from)}, although edges lead there.`
    )
  }

  // Nodes of one layer can be pinned a little apart.
  const apart = (options.rankSpacing ?? DEFAULT_RANK_SPACING) / 2
  const sorted = [...pinned].sort((a, b) => step(b, a))
  for (const layer of layers) {
    const own = sorted.filter((key) => layer.has(key))
    if (own.length > 1 && step(own[0], own[own.length - 1]) > apart)
      add(
        own[0],
        own[own.length - 1],
        `${nameOf(own[0])} and ${nameOf(own[own.length - 1])} are not pinned in the same layer.`
      )
  }
  for (const [rule, isFirst] of [
    [first, true],
    [last, false]
  ] as const) {
    const order = isFirst ? sorted : [...sorted].reverse()
    const outer = order.find((key) => !rule.has(key))
    const inner = order.filter((key) => rule.has(key)).pop()
    if (outer === undefined || inner === undefined) continue
    if (step(outer, inner) * (isFirst ? 1 : -1) > apart)
      add(
        inner,
        outer,
        `${nameOf(inner)} is not pinned in the ${isFirst ? 'first' : 'last'} layer, because ${nameOf(outer)} is pinned ${isFirst ? 'before' : 'after'} it.`
      )
  }
  return [...conflicts.values()]
}
