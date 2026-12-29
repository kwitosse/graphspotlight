import type { GraphEdge, GraphId, GraphSnapshot } from '@graphspotlight/core'
import {
  estimateBetweennessInTurns,
  estimateEdgeBetweennessInTurns
} from './betweenness-estimate.js'
import { createWeaklyConnectedComponents } from './breadth-first.js'
import { analyzeKCoreInTurns } from './k-core.js'
import { optimizeModularityInTurns } from './modularity.js'
import { readNeighbors } from './neighbors.js'
import { pageRankInTurns } from './ranking.js'
import { runInSlices, STEPS_IN_ONE_GO, type Work } from './slices.js'
import { prepareTopology, type Arcs } from './topology.js'

/** What an analysis found, for people and not for further code. */
export interface AnalysisAnswer {
  /** A number for each node. */
  readonly nodeValues?: readonly (readonly [GraphId, number])[]
  /** A number for each edge. */
  readonly edgeValues?: readonly (readonly [GraphId, number])[]
  /** Nodes that belong together, the largest group first. */
  readonly nodeGroups?: readonly {
    readonly name: string
    readonly nodeIds: readonly GraphId[]
  }[]
  /** One sentence that says what the numbers or groups mean. */
  readonly meaning: string
  /** `partial` means that the analysis gave up before it was done. */
  readonly certainty: 'exact' | 'estimated' | 'partial'
  /** How many nodes an estimate looked at, when these were not all. */
  readonly sampled?: number
  readonly formatValue?: (value: number) => string
}

/** A question about a graph. Fits `GraphAnalysis` of every framework. */
export interface AnalysisQuestion<EdgeData = unknown> {
  readonly id: string
  /** A short name for the numbers or groups, such as `Connectors`. */
  readonly label: string
  /** The question in plain words. */
  readonly question: string
  /**
   * Answers in short slices, so that the page reacts to input in between. An
   * aborted `signal` rejects with its reason.
   */
  readonly run: (
    graph: GraphSnapshot<unknown, EdgeData>,
    options?: { readonly signal?: AbortSignal }
  ) => Promise<AnalysisAnswer>
}

/** Other words for a question, for example in another language. */
export interface AnalysisQuestionTexts {
  readonly label?: string
  readonly question?: string
  readonly meaning?: string
}

export interface WeightedQuestionOptions<
  EdgeData = unknown
> extends AnalysisQuestionTexts {
  /** Strength of an edge, finite and nonnegative. Defaults to 1. */
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
}

export interface SampledQuestionOptions extends AnalysisQuestionTexts {
  /**
   * Nodes to search from. More give a better estimate and take longer. The
   * answer is exact when this reaches the number of nodes. Defaults to all in
   * graphs of up to 2,000 nodes, and to 256 in larger ones.
   */
  readonly samples?: number
}

export interface GroupQuestionOptions extends Omit<
  AnalysisQuestionTexts,
  'meaning'
> {
  /** Gets the number of groups with more than one node. */
  readonly meaning?: (groups: number) => string
  /** Gets the node with the most neighbors. Defaults to `Around …`. */
  readonly groupName?: (node: string) => string
}

export interface WeightedGroupQuestionOptions<EdgeData = unknown>
  extends
    GroupQuestionOptions,
    Pick<WeightedQuestionOptions<EdgeData>, 'weight'> {}

/** People can stop a run, so it only has to end some day. */
const MAX_EDGE_VISITS = 2e9
/** An exact answer for so many nodes takes well under a second. */
const EXACT_UP_TO = 2_000
const samplesFor = (graph: GraphSnapshot, samples: number | undefined) =>
  samples ?? (graph.nodes.length <= EXACT_UP_TO ? EXACT_UP_TO : 256)

const formatShare = (value: number) =>
  value.toLocaleString(undefined, {
    style: 'percent',
    maximumSignificantDigits: 2
  })

function ask<EdgeData>(
  id: string,
  texts: { readonly label?: string; readonly question?: string },
  label: string,
  question: string,
  answer: (graph: GraphSnapshot<unknown, EdgeData>) => Work<AnalysisAnswer>
): AnalysisQuestion<EdgeData> {
  return Object.freeze({
    id,
    label: texts.label ?? label,
    question: texts.question ?? question,
    run: async (
      graph: GraphSnapshot<unknown, EdgeData>,
      { signal }: { readonly signal?: AbortSignal } = {}
    ) => runInSlices(answer(graph), signal)
  })
}

/** Which nodes have the most connections? Counts neighbors. Exact. */
export function createConnectionsQuestion(
  options: AnalysisQuestionTexts = {}
): AnalysisQuestion {
  return ask(
    'connections',
    options,
    'Connections',
    'Which nodes have the most connections?',
    function* (graph) {
      yield* prepareTopology(graph)
      const { offsets } = readNeighbors(graph, 'both')
      return {
        nodeValues: graph.nodes.map(({ id }, node) => [
          id,
          offsets[node + 1] - offsets[node]
        ]),
        meaning:
          options.meaning ??
          'The number says how many other nodes a node is connected to.',
        certainty: 'exact'
      }
    }
  )
}

/**
 * Which nodes connect the others? The share of the shortest routes through a
 * node, estimated in larger graphs. Ignores the direction of edges.
 */
export function createConnectorsQuestion(
  options: SampledQuestionOptions = {}
): AnalysisQuestion {
  return ask(
    'connectors',
    options,
    'Connectors',
    'Which nodes connect the others?',
    function* (graph) {
      const result = yield* estimateBetweennessInTurns(graph, {
        direction: 'both',
        samples: samplesFor(graph, options.samples),
        maxEdgeVisits: MAX_EDGE_VISITS
      })
      return {
        nodeValues: result.scores.map(({ nodeId, betweenness }) => [
          nodeId,
          betweenness
        ]),
        meaning:
          options.meaning ??
          'The number says how many of all shortest routes lead through a node.',
        ...howSure(result),
        formatValue: formatShare
      }
    }
  )
}

/**
 * Which edges link the groups? The share of the shortest routes along an edge,
 * estimated in larger graphs. Ignores the direction of edges.
 */
export function createLinksQuestion(
  options: SampledQuestionOptions = {}
): AnalysisQuestion {
  return ask(
    'links',
    options,
    'Links',
    'Which edges link the groups?',
    function* (graph) {
      const result = yield* estimateEdgeBetweennessInTurns(graph, {
        direction: 'both',
        samples: samplesFor(graph, options.samples),
        maxEdgeVisits: MAX_EDGE_VISITS
      })
      return {
        edgeValues: result.scores.map(({ edgeId, betweenness }) => [
          edgeId,
          betweenness
        ]),
        meaning:
          options.meaning ??
          'The number says how many of all shortest routes use an edge.',
        ...howSure(result),
        formatValue: formatShare
      }
    }
  )
}

const howSure = ({
  exact,
  status,
  samples
}: {
  readonly exact: boolean
  readonly status: 'complete' | 'edges'
  readonly samples: number
}): Pick<AnalysisAnswer, 'certainty' | 'sampled'> =>
  exact
    ? { certainty: 'exact' }
    : {
        certainty: status === 'complete' ? 'estimated' : 'partial',
        sampled: samples
      }

/**
 * Which nodes are the most influential? Uses PageRank: a node counts more when
 * nodes that count much point to it.
 */
export function createInfluenceQuestion<EdgeData = unknown>(
  options: WeightedQuestionOptions<EdgeData> = {}
): AnalysisQuestion<EdgeData> {
  return ask<EdgeData>(
    'influence',
    options,
    'Influence',
    'Which nodes are the most influential?',
    function* (graph) {
      const result = yield* pageRankInTurns(graph, {
        weight: options.weight,
        // Far below what a color or a rounded number can show.
        tolerance: 1e-7,
        maxEdgeVisits: MAX_EDGE_VISITS
      })
      return {
        nodeValues: result.scores.map(({ nodeId, score }) => [nodeId, score]),
        meaning:
          options.meaning ??
          'A node gets a larger share when nodes with a large share point to it.',
        certainty: result.converged ? 'exact' : 'partial',
        formatValue: formatShare
      }
    }
  )
}

/**
 * Where is the graph most tightly knit? The core number of each node. Exact, for
 * up to 100,000 nodes and 500,000 edges.
 */
export function createCoreQuestion(
  options: AnalysisQuestionTexts = {}
): AnalysisQuestion {
  return ask(
    'core',
    options,
    'Dense core',
    'Where is the graph most tightly knit?',
    function* (graph) {
      const { nodes } = yield* analyzeKCoreInTurns(graph, {
        projection: 'undirected',
        maxNodes: 100_000,
        maxEdges: 500_000
      })
      return {
        nodeValues: nodes.map(({ nodeId, core }) => [nodeId, core]),
        meaning:
          options.meaning ??
          'A node with 3 is in a part where every node has at least 3 neighbors.',
        certainty: 'exact'
      }
    }
  )
}

/**
 * Which nodes must not fail? Counts the nodes that lose their connection to the
 * rest without this node. Exact. Ignores the direction of edges.
 */
export function createWeakPointsQuestion(
  options: AnalysisQuestionTexts = {}
): AnalysisQuestion {
  return ask(
    'weak-points',
    options,
    'Weak points',
    'Which nodes must not fail?',
    function* (graph) {
      yield* prepareTopology(graph)
      const cutOff = yield* countCutOff(readNeighbors(graph, 'both'))
      return {
        nodeValues: graph.nodes.map(({ id }, node) => [id, cutOff[node]]),
        meaning:
          options.meaning ??
          'The number says how many other nodes lose the rest of the graph without this node.',
        certainty: 'exact'
      }
    }
  )
}

/**
 * Which nodes belong together? Finds groups with many edges inside and few
 * between them. Other groupings can be just as good, so it is an estimate.
 */
export function createGroupsQuestion<EdgeData = unknown>(
  options: WeightedGroupQuestionOptions<EdgeData> = {}
): AnalysisQuestion<EdgeData> {
  return ask<EdgeData>(
    'groups',
    options,
    'Groups',
    'Which nodes belong together?',
    function* (graph) {
      const { communities, status } = yield* optimizeModularityInTurns(graph, {
        projection: 'undirected',
        weight: options.weight
      })
      return {
        ...nameGroups(
          graph,
          communities.map(({ nodeIds }) => nodeIds),
          options,
          () =>
            'Nodes of a group have many edges between them and few to the others.'
        ),
        certainty: status === 'converged' ? 'estimated' : 'partial'
      }
    }
  )
}

/** Is everything connected? Finds the separate parts of a graph. Exact. */
export function createPartsQuestion(
  options: GroupQuestionOptions = {}
): AnalysisQuestion {
  return ask(
    'parts',
    options,
    'Parts',
    'Is everything connected?',
    function* (graph) {
      yield* prepareTopology(graph)
      const parts = [...createWeaklyConnectedComponents(graph)].sort(
        (a, b) => b.length - a.length
      )
      yield
      return {
        ...nameGroups(graph, parts, options, () =>
          parts.length === 1
            ? 'Yes, every node is connected to all others in some way.'
            : `No, there are ${parts.length} parts without a connection between them.`
        ),
        certainty: 'exact'
      }
    }
  )
}

/** Names each group after its node with the most neighbors. */
function nameGroups(
  graph: GraphSnapshot,
  groups: readonly (readonly GraphId[])[],
  { groupName, meaning }: GroupQuestionOptions,
  defaultMeaning: () => string
): Pick<AnalysisAnswer, 'nodeGroups' | 'meaning'> {
  const { offsets } = readNeighbors(graph, 'both')
  const places = new Map(graph.nodes.map(({ id }, index) => [id, index]))
  const names = new Map<string, number>()
  const nodeGroups = groups.map((nodeIds) => {
    let hub = places.get(nodeIds[0])!
    for (const id of nodeIds) {
      const node = places.get(id)!
      if (offsets[node + 1] - offsets[node] > offsets[hub + 1] - offsets[hub])
        hub = node
    }
    const { id, label } = graph.nodes[hub]
    const node = label || String(id)
    const name =
      nodeIds.length === 1 ? node : (groupName?.(node) ?? `Around ${node}`)
    const copy = (names.get(name) ?? 0) + 1
    names.set(name, copy)
    return { name: copy === 1 ? name : `${name} (${copy})`, nodeIds }
  })
  return {
    nodeGroups,
    meaning:
      meaning?.(groups.filter(({ length }) => length > 1).length) ??
      defaultMeaning()
  }
}

/**
 * For each node, how many others are no longer connected to the largest part
 * that is left of their component when the node goes away. Zero for most.
 */
function* countCutOff({
  offsets,
  targets
}: Omit<Arcs, 'edges'>): Work<Int32Array> {
  const size = offsets.length - 1
  const result = new Int32Array(size)
  // One depth-first search for each component, with its own stack.
  const found = new Int32Array(size).fill(-1)
  const lowest = new Int32Array(size)
  const below = new Int32Array(size).fill(1)
  const parent = new Int32Array(size).fill(-1)
  const next = offsets.slice(0, size)
  /** Nodes in the parts that break off below a node, and in the largest one. */
  const apart = new Int32Array(size)
  const largest = new Int32Array(size)
  const order: number[] = []
  let steps = 0
  let count = 0
  for (let root = 0; root < size; root += 1) {
    if (found[root] !== -1) continue
    order.length = 0
    found[root] = lowest[root] = count++
    for (let node = root; node !== -1;) {
      if (++steps % STEPS_IN_ONE_GO === 0) yield
      if (next[node] < offsets[node + 1]) {
        const target = targets[next[node]++]
        if (found[target] === -1) {
          parent[target] = node
          found[target] = lowest[target] = count++
          node = target
        } else if (target !== parent[node])
          lowest[node] = Math.min(lowest[node], found[target])
        continue
      }
      order.push(node)
      const up = parent[node]
      if (up !== -1) {
        below[up] += below[node]
        lowest[up] = Math.min(lowest[up], lowest[node])
        if (lowest[node] >= found[up]) {
          apart[up] += below[node]
          largest[up] = Math.max(largest[up], below[node])
        }
      }
      node = up
    }
    for (const node of order) {
      if (apart[node] === 0) continue
      const above = below[root] - 1 - apart[node]
      result[node] = apart[node] + above - Math.max(largest[node], above)
    }
  }
  return result
}
