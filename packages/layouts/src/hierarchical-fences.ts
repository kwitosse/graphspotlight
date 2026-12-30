import type { Branch, GroupOwners } from './hierarchical-group-layers.js'
import type { GroupBranch } from './hierarchical-groups.js'
import {
  createNode,
  type LayerEdge,
  type LayerGroups,
  type LayerNode,
  type LayerWay
} from './hierarchical-layer-nodes.js'

/** A rank between two groups leaves room for the edges between them. */
const APART = 2

/** More nodes and edges for the ranks, which keep open groups apart. */
export interface Fences {
  readonly nodes: readonly LayerNode[]
  readonly edges: readonly LayerEdge[]
  /** Whether any group can move past others. In one circle, none can. */
  readonly canClear: boolean
  /**
   * Adds edges, so that the next ranks lead no edge through a group that it
   * passes now. Returns whether there are new ones.
   */
  readonly clear: (passes: readonly Pass[], owners: GroupOwners) => boolean
}

/** A long edge and a group that it runs through, which holds neither end. */
type Pass = readonly [edge: LayerEdge, group: GroupBranch]

/** What the ranks of a group are about: a node or a whole group in it. */
type Unit = LayerNode | GroupBranch

/**
 * Lets a group end before anything begins that its edges lead to. Then no edge
 * has to pass a group beside its own. Groups that lead to each other in a
 * circle share their ranks.
 */
export function createFences(
  nodes: readonly LayerNode[],
  edges: readonly LayerEdge[],
  { tree, nodeKey }: LayerGroups
): Fences {
  const fences = { nodes: [] as LayerNode[], edges: [] as LayerEdge[] }
  const byKey = new Map(nodes.map((node) => [nodeKey(node.key), node]))
  const parents = new Map<Unit, GroupBranch>()
  const sides = new Map<Unit, readonly [LayerNode, LayerNode]>()
  /** Groups in which every edge that leaves a unit is known in `next`. */
  const isOpen = new Set<GroupBranch>()
  const connect = (source: LayerNode, target: LayerNode, minlen: number) =>
    fences.edges.push({
      v: source.key,
      w: target.key,
      source,
      target,
      weight: 0,
      minlen
    })
  const enter = (branch: GroupBranch): void => {
    const own = [0, 1].map(() =>
      createNode(`_g${fences.nodes.push(null!)}`, 0)
    ) as [LayerNode, LayerNode]
    fences.nodes.splice(-2, 2, ...own)
    sides.set(branch, own)
    for (const unit of [
      ...branch.nodeKeys.map((key) => byKey.get(key)!),
      ...branch.groups
    ]) {
      parents.set(unit, branch)
      if ('nodeKeys' in unit) enter(unit)
      else sides.set(unit, [unit, unit])
      const [first, last] = sides.get(unit)!
      connect(own[0], first, 0)
      connect(last, own[1], 0)
    }
  }
  enter(tree)
  const chainOf = (unit: Unit): Unit[] => {
    const chain: Unit[] = []
    for (let at: Unit | undefined = unit; at; at = parents.get(at))
      chain.push(at)
    return chain.reverse()
  }
  /** The units that hold one of both each, in the innermost group around them. */
  const apart = (a: Unit, b: Unit): readonly [Unit, Unit] => {
    const [from, to] = [chainOf(a), chainOf(b)]
    let depth = 0
    while (from[depth] === to[depth]) depth += 1
    return [from[depth], to[depth]]
  }
  /** The units that edges lead to, inside every group. */
  const next = new Map<Unit, Set<Unit>>()
  const follow = (from: Unit, to: Unit): void => {
    const known = next.get(from)
    if (known) known.add(to)
    else next.set(from, new Set([to]))
  }
  for (const { source, target } of edges) follow(...apart(source, target))
  let canClear = false
  const visit = (branch: GroupBranch): void => {
    isOpen.add(branch)
    const units: Unit[] = [
      ...branch.nodeKeys.map((key) => byKey.get(key)!),
      ...branch.groups
    ]
    const circles = findCircles(units, (unit) => next.get(unit) ?? [])
    const sizes = new Map<number, number>()
    for (const circle of circles.values())
      sizes.set(circle, (sizes.get(circle) ?? 0) + 1)
    if (branch.groups.length > 0 && sizes.size > 1) canClear = true
    for (const unit of units) {
      for (const other of next.get(unit) ?? [])
        if (circles.get(unit) !== circles.get(other))
          connect(sides.get(unit)![1], sides.get(other)![0], APART)
      // An edge could leave a group in a circle and come back to it.
      if ('nodeKeys' in unit && sizes.get(circles.get(unit)!) === 1) visit(unit)
    }
  }
  visit(tree)

  const leadsTo = (from: Unit, to: Unit): boolean => {
    const seen = new Set([from])
    for (const unit of seen) {
      if (unit === to) return true
      for (const other of next.get(unit) ?? []) seen.add(other)
    }
    return false
  }
  return {
    ...fences,
    canClear,
    clear(passes, owners) {
      const ranks = new Map<Unit, Branch>(
        owners.branches.map((branch) => [branch.group, branch])
      )
      const firstOf = (unit: Unit) =>
        'nodeKeys' in unit ? ranks.get(unit)!.first : unit.rank
      const lastOf = (unit: Unit) =>
        'nodeKeys' in unit ? ranks.get(unit)!.last : unit.rank
      let isNew = false
      for (const [{ source, target }, group] of passes) {
        // Either the group begins after the start of the edge, or it ends
        // before the target. The one that moves things less comes first.
        const [start, after] = apart(source, group)
        const [before, end] = apart(group, target)
        const choices = [
          { from: start, to: after },
          { from: before, to: end }
        ]
          .map((choice) => ({
            ...choice,
            missing: APART + lastOf(choice.from) - firstOf(choice.to)
          }))
          .filter(({ missing }) => missing > 0)
          .sort((a, b) => a.missing - b.missing)
        const choice = choices.find(
          ({ from, to }) => isOpen.has(parents.get(from)!) && !leadsTo(to, from)
        )
        if (!choice || next.get(choice.from)?.has(choice.to)) continue
        follow(choice.from, choice.to)
        connect(sides.get(choice.from)![1], sides.get(choice.to)![0], APART)
        isNew = true
      }
      return isNew
    }
  }
}

/** Finds the edges that run through foreign groups in this order. */
export function findPasses(
  nodes: readonly LayerNode[],
  ways: readonly LayerWay[],
  { branches, owner }: GroupOwners
): Pass[] {
  /** The least order in each group. All of its nodes follow each other. */
  const low = new Map(branches.map((branch) => [branch, Infinity]))
  const ownerOf = new Map<LayerNode, Branch>()
  const aroundOf = (node: LayerNode): Branch[] => {
    const around: Branch[] = []
    for (let at = ownerOf.get(node); at; at = at.parent) around.push(at)
    return around
  }
  for (const [index, node] of nodes.entries()) {
    ownerOf.set(node, owner[index])
    for (const branch of aroundOf(node))
      low.set(branch, Math.min(low.get(branch)!, node.order))
  }
  const found: Pass[] = []
  for (const { edge, places } of ways) {
    const { source, target } = edge
    const path = [source, ...places, target]
    const own = new Set([source, target].flatMap(aroundOf))
    for (const branch of branches) {
      if (own.has(branch)) continue
      const from = Math.max(source.rank, branch.first) - source.rank
      const to = Math.min(target.rank, branch.last) - source.rank
      const start = low.get(branch)!
      for (let at = from; at < to; at += 1)
        if (path[at].order < start !== path[at + 1].order < start) {
          found.push([edge, branch.group])
          break
        }
    }
  }
  return found
}

/** The same number for all that lead to each other (Tarjan). */
function findCircles<Unit>(
  units: readonly Unit[],
  next: (unit: Unit) => Iterable<Unit>
): Map<Unit, number> {
  const circles = new Map<Unit, number>()
  const seen = new Map<Unit, number>()
  const lowest = new Map<Unit, number>()
  const open: Unit[] = []
  for (const first of units) {
    if (seen.has(first)) continue
    const path: { unit: Unit; rest: Iterator<Unit> }[] = []
    const start = (unit: Unit): void => {
      seen.set(unit, seen.size)
      lowest.set(unit, seen.get(unit)!)
      open.push(unit)
      path.push({ unit, rest: next(unit)[Symbol.iterator]() })
    }
    start(first)
    while (path.length > 0) {
      const { unit, rest } = path[path.length - 1]
      const step = rest.next()
      if (!step.done) {
        if (!seen.has(step.value)) start(step.value)
        else if (!circles.has(step.value))
          lowest.set(unit, Math.min(lowest.get(unit)!, seen.get(step.value)!))
        continue
      }
      path.pop()
      const parent = path[path.length - 1]?.unit
      if (parent !== undefined)
        lowest.set(parent, Math.min(lowest.get(parent)!, lowest.get(unit)!))
      if (lowest.get(unit) !== seen.get(unit)) continue
      const circle = seen.get(unit)!
      let member: Unit
      do {
        member = open.pop()!
        circles.set(member, circle)
      } while (member !== unit)
    }
  }
  return circles
}
