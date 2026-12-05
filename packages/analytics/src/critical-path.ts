import {
  GraphError,
  type GraphId,
  type GraphNode,
  type GraphSnapshot
} from '@graphspotlight/core'

/** Supply an activity duration for each snapshot node. */
export interface CriticalPathOptions<NodeData = unknown> {
  /** A finite, nonnegative duration. The same unit applies to every activity. */
  readonly duration: (node: GraphNode<NodeData>) => number
}

/** All start and finish times are offsets from project time zero. */
export interface CriticalPathNodeTiming {
  readonly nodeId: GraphId
  readonly duration: number
  readonly earliestStart: number
  readonly earliestFinish: number
  readonly latestStart: number
  readonly latestFinish: number
  /** Total float against the shared project finish. Zero identifies a critical activity. */
  readonly slack: number
}

/** A complete schedule, or cycle diagnostics without partial timings. */
export type CriticalPathResult = {
  readonly graphVersion: number
} & (
  | {
      readonly status: 'complete'
      readonly totalDuration: number
      /** Includes every node in snapshot order. */
      readonly timings: readonly CriticalPathNodeTiming[]
      /** All zero-slack activities in snapshot order. */
      readonly criticalNodeIds: readonly GraphId[]
      /** All tight dependencies on critical paths, in snapshot edge order. */
      readonly criticalEdgeIds: readonly GraphId[]
    }
  | {
      readonly status: 'cyclic'
      /** Cycle members and descendants blocked by cycles, in snapshot order. */
      readonly blockedNodeIds: readonly GraphId[]
    }
)

/**
 * Schedules activity-on-node DAGs with directed finish-to-start dependencies.
 * Every component uses time zero and the same project finish. All equal
 * critical paths are represented by their nodes and dependency IDs.
 *
 * This snapshot-only computation takes O(V + E) time and space. It throws
 * GraphError for invalid durations, invalid edges, or non-finite time sums.
 */
export function analyzeCriticalPath<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  options: CriticalPathOptions<NodeData>
): CriticalPathResult {
  const { nodes, edges, version: graphVersion } = graph
  const duration = options?.duration
  if (typeof duration !== 'function')
    throw new GraphError([
      {
        code: 'INVALID_GRAPH',
        itemType: 'graph',
        field: 'duration',
        message: 'A node duration function is required.'
      }
    ])

  const durations = nodes.map((node) => {
    const value = duration(node)
    if (!Number.isFinite(value) || value < 0)
      throw new GraphError([
        {
          code: 'INVALID_NODE',
          itemType: 'node',
          itemId: node.id,
          field: 'duration',
          message: 'Activity duration must be finite and nonnegative.'
        }
      ])
    return Math.max(0, value)
  })

  const byKey = new Map(nodes.map(({ key }, index) => [key, index]))
  const successors: number[][] = nodes.map(() => [])
  const indegree = nodes.map(() => 0)
  const dependencies = edges.map((edge) => {
    if (!edge.directed)
      throw new GraphError([
        {
          code: 'INVALID_EDGE',
          itemType: 'edge',
          itemId: edge.id,
          field: 'directed',
          message: 'A critical path dependency must be directed.'
        }
      ])
    const source = byKey.get(edge.sourceKey)
    const target = byKey.get(edge.targetKey)
    if (source === undefined || target === undefined) {
      const field = source === undefined ? 'source' : 'target'
      throw new GraphError([
        {
          code:
            field === 'source' ? 'MISSING_EDGE_SOURCE' : 'MISSING_EDGE_TARGET',
          itemType: 'edge',
          itemId: edge.id,
          field,
          message: 'Both dependency endpoints must be in the analyzed snapshot.'
        }
      ])
    }
    successors[source].push(target)
    indegree[target] += 1
    return { id: edge.id, source, target }
  })

  const order: number[] = []
  for (let index = 0; index < nodes.length; index += 1)
    if (indegree[index] === 0) order.push(index)
  for (let cursor = 0; cursor < order.length; cursor += 1) {
    for (const target of successors[order[cursor]]) {
      indegree[target] -= 1
      if (indegree[target] === 0) order.push(target)
    }
  }
  if (order.length !== nodes.length)
    return Object.freeze({
      graphVersion,
      status: 'cyclic',
      blockedNodeIds: Object.freeze(
        nodes.filter((_, index) => indegree[index] > 0).map(({ id }) => id)
      )
    })

  const earliestStarts = new Float64Array(nodes.length)
  const earliestFinishes = new Float64Array(nodes.length)
  const slacks = new Float64Array(nodes.length)
  let totalDuration = 0
  for (const index of order) {
    const finish = earliestStarts[index] + durations[index]
    if (!Number.isFinite(finish))
      throw new GraphError([
        {
          code: 'INVALID_GRAPH',
          itemType: 'node',
          itemId: nodes[index].id,
          field: 'earliestFinish',
          message: 'Schedule times exceed the finite number range.'
        }
      ])
    earliestFinishes[index] = finish
    totalDuration = Math.max(totalDuration, finish)
    for (const target of successors[index])
      earliestStarts[target] = Math.max(earliestStarts[target], finish)
  }

  // A successor can absorb its own slack plus the gap before it starts.
  // Starting from forward-pass gaps keeps exact ties tight on both passes.
  for (let cursor = order.length - 1; cursor >= 0; cursor -= 1) {
    const index = order[cursor]
    const finish = earliestFinishes[index]
    let slack = totalDuration - finish
    for (const target of successors[index])
      slack = Math.min(slack, earliestStarts[target] - finish + slacks[target])
    slacks[index] = slack
  }

  const timings = nodes.map(({ id }, index): CriticalPathNodeTiming => {
    const earliestStart = earliestStarts[index]
    const earliestFinish = earliestFinishes[index]
    const slack = slacks[index]
    return Object.freeze({
      nodeId: id,
      duration: durations[index],
      earliestStart,
      earliestFinish,
      latestStart: Math.min(totalDuration, earliestStart + slack),
      latestFinish: Math.min(totalDuration, earliestFinish + slack),
      slack
    })
  })
  return Object.freeze({
    graphVersion,
    status: 'complete',
    totalDuration,
    timings: Object.freeze(timings),
    criticalNodeIds: Object.freeze(
      timings.filter(({ slack }) => slack === 0).map(({ nodeId }) => nodeId)
    ),
    criticalEdgeIds: Object.freeze(
      dependencies
        .filter(
          ({ source, target }) =>
            slacks[target] === 0 &&
            earliestFinishes[source] === earliestStarts[target]
        )
        .map(({ id }) => id)
    )
  })
}
