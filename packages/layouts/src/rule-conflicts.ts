import type { GraphId } from '@graphspotlight/core'

import type { HierarchicalLayoutOptions } from './hierarchical.js'
import type { LayoutNodePosition } from './types.js'

/** A rule that a picture of the hierarchical layout could not keep. */
export interface LayoutRuleConflict {
  readonly rule: 'mainPath' | 'nodeOrder'
  /** The nodes beside the main path, or two nodes in the wrong order. */
  readonly nodeIds: readonly GraphId[]
  /** Says in English what happened, for a log or a developer. */
  readonly message: string
}

type Place = LayoutNodePosition & {
  readonly along: number
  readonly across: number
}

/** Smaller differences come from rounding. */
const TOLERANCE = 0.5

/**
 * Compares a picture of the hierarchical layout with its rules. Two of them can
 * fail without an error, because they depend on the data: `mainPath` when two of
 * its nodes share a layer, and `mainPath` or `nodeOrder` when they would tear an
 * open group apart. The rules for layers always hold.
 *
 * With `maxLayersPerRow`, a main path over several rows counts as a conflict.
 * With that option or `groupDirections`, `nodeOrder` is not checked, because
 * positions alone do not tell which nodes share a layer.
 */
export function findLayoutRuleConflicts(
  options: Pick<
    HierarchicalLayoutOptions,
    | 'direction'
    | 'mainPath'
    | 'nodeOrder'
    | 'maxLayersPerRow'
    | 'groupDirections'
  >,
  positions: readonly LayoutNodePosition[]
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
