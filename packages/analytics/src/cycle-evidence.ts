import type { GraphEdge, GraphId, GraphSnapshot } from '@graphspotlight/core'
import type { TraversalPath } from './neighborhood.js'

export interface DependencyCycleEvidenceOptions {
  /** Maximum representative routes per cyclic component. Defaults to 3. */
  readonly maxRoutesPerComponent?: number
  /** Global budget for candidate edges and inspected return-path arcs. Defaults to 200000. */
  readonly maxEdgeVisits?: number
}

export type DependencyCycleRoute = TraversalPath & {
  /** Zero-based index into `DependencyAnalysis.cyclicComponents`. */
  readonly componentIndex: number
}

export interface DependencyCycleEvidence {
  readonly routes: readonly DependencyCycleRoute[]
  readonly edgeVisits: number
  /** The work budget stopped the search before another visit. */
  readonly workLimitReached: boolean
  /** At least one component reached its route cap with candidate edges left. */
  readonly componentLimitReached: boolean
}

type Arc = {
  readonly from: string
  readonly to: string
  readonly edge: GraphEdge
}

function returnPath(
  seed: Arc,
  outgoing: ReadonlyMap<string, readonly Arc[]>,
  visit: () => boolean
): Arc[] | undefined {
  if (seed.from === seed.to) return [seed]
  const parents = new Map<string, Arc | null>([[seed.to, null]])
  const queue = [seed.to]
  for (let index = 0; index < queue.length; index++) {
    for (const arc of outgoing.get(queue[index])!) {
      if (!visit()) return undefined
      if (arc.edge === seed.edge || parents.has(arc.to)) continue
      if (arc.to === seed.from) {
        const path = [arc]
        for (
          let step = parents.get(arc.from);
          step;
          step = parents.get(step.from)
        )
          path.push(step)
        path.push(seed)
        return path.reverse()
      }
      parents.set(arc.to, arc)
      queue.push(arc.to)
    }
  }
  return undefined
}

function cycleRoute(
  path: readonly Arc[],
  componentIndex: number,
  ids: ReadonlyMap<string, GraphId>
): DependencyCycleRoute {
  let start = 0
  for (let index = 1; index < path.length; index++)
    if (path[index].from < path[start].from) start = index
  const ordered = [...path.slice(start), ...path.slice(0, start)]
  const reverse =
    ordered.every(({ edge }) => !edge.directed) &&
    ordered[ordered.length - 1].edge.key < ordered[0].edge.key
  const arcs = reverse ? ordered.reverse() : ordered
  const nodeIds = arcs.map((arc) => ids.get(reverse ? arc.to : arc.from)!)
  nodeIds.push(nodeIds[0])
  return Object.freeze({
    componentIndex,
    nodeIds: Object.freeze(nodeIds),
    edgeIds: Object.freeze(arcs.map((arc) => arc.edge.id))
  })
}

/** Find bounded witnesses for the existing dependency components. */
export function collectDependencyCycleEvidence(
  graph: GraphSnapshot,
  cyclicComponents: readonly (readonly GraphId[])[],
  {
    maxRoutesPerComponent = 3,
    maxEdgeVisits = 200_000
  }: DependencyCycleEvidenceOptions
): DependencyCycleEvidence {
  for (const [name, limit] of Object.entries({
    maxRoutesPerComponent,
    maxEdgeVisits
  })) {
    if (!Number.isSafeInteger(limit) || limit < 1)
      throw new RangeError(`${name} must be a positive safe integer.`)
  }

  const componentOf = new Map<string, number>()
  const ids = new Map<string, GraphId>()
  const outgoing = new Map<string, Arc[]>()
  const candidates = cyclicComponents.map((nodeIds, componentIndex) => {
    for (const id of nodeIds) {
      const key = String(id)
      componentOf.set(key, componentIndex)
      ids.set(key, id)
      outgoing.set(key, [])
    }
    return [] as Arc[]
  })
  if (candidates.length)
    for (const edge of graph.edges) {
      const from = edge.sourceKey
      const to = edge.targetKey
      const component = componentOf.get(from)
      if (component === undefined || component !== componentOf.get(to)) continue
      const arc = { from, to, edge }
      candidates[component].push(arc)
      outgoing.get(from)!.push(arc)
      if (!edge.directed && from !== to)
        outgoing.get(to)!.push({ from: to, to: from, edge })
    }

  const routes: DependencyCycleRoute[] = []
  const covered = new Set<GraphEdge>()
  let edgeVisits = 0
  let workLimitReached = false
  let componentLimitReached = false
  const visit = () => {
    if (edgeVisits === maxEdgeVisits) {
      workLimitReached = true
      return false
    }
    edgeVisits++
    return true
  }

  for (const [componentIndex, arcs] of candidates.entries()) {
    let count = 0
    for (const seed of arcs) {
      if (covered.has(seed.edge)) continue
      if (count === maxRoutesPerComponent) {
        componentLimitReached = true
        break
      }
      if (!visit()) break
      let path = returnPath(seed, outgoing, visit)
      if (!path && !workLimitReached && !seed.edge.directed)
        path = returnPath(
          { ...seed, from: seed.to, to: seed.from },
          outgoing,
          visit
        )
      if (workLimitReached) break
      if (!path) continue
      for (const arc of path) covered.add(arc.edge)
      routes.push(cycleRoute(path, componentIndex, ids))
      count++
    }
    if (workLimitReached) break
  }
  return Object.freeze({
    routes: Object.freeze(routes),
    edgeVisits,
    workLimitReached,
    componentLimitReached
  })
}
