import type { GraphSnapshot } from '@graphspotlight/core'
import {
  searchPattern,
  type FindPatternOptions,
  type FindPatternResult,
  type GraphPattern,
  type PatternMatch
} from './find-pattern.js'
import { readNeighbors } from './neighbors.js'
import { invalid, positiveInteger } from './paths-and-flows.js'
import { runInSlices, STEPS_IN_ONE_GO, type Work } from './slices.js'
import { prepareTopology, readTopology, type Topology } from './topology.js'

/** A shape that people can search for. Fits `GraphPatternFinder`. */
export interface PatternSearch<NodeData = unknown, EdgeData = unknown> {
  readonly id: string
  /** A short name in the plural, such as `Triangles`. */
  readonly label: string
  /** One sentence that says what the search finds. */
  readonly meaning: string
  /**
   * Searches in short slices, so that the page reacts to input in between. An
   * aborted `signal` rejects with its reason.
   */
  readonly run: (
    graph: GraphSnapshot<NodeData, EdgeData>,
    options?: FindPatternOptions & { readonly signal?: AbortSignal | undefined }
  ) => Promise<FindPatternResult>
}

/** Other words for a search, for example in another language. */
export interface PatternSearchTexts {
  readonly label?: string
  readonly meaning?: string
}

export interface OwnPatternSearchOptions extends PatternSearchTexts {
  readonly id: string
  readonly label: string
}

export interface StarSearchOptions extends PatternSearchTexts {
  /** Fewest nodes around the center. From 2, defaults to 3. */
  readonly minLeaves?: number
}

export interface ChainSearchOptions extends PatternSearchTexts {
  /** Fewest nodes in a row, with both ends. From 3, defaults to 4. */
  readonly minNodes?: number
}

export interface RingSearchOptions extends PatternSearchTexts {
  /** Fewest nodes in a ring, from 3. Defaults to 4, or to 3 with `directed`. */
  readonly minNodes?: number
  /** Most nodes in a ring, up to 12. Defaults to 6. Longer rings take longer. */
  readonly maxNodes?: number
  /** Only rings that lead all the way around in the direction of the edges. */
  readonly directed?: boolean
}

function createSearch<N, E>(
  id: string,
  { label, meaning }: Required<PatternSearchTexts>,
  search: (
    graph: GraphSnapshot<N, E>,
    options: FindPatternOptions
  ) => Work<FindPatternResult>
): PatternSearch<N, E> {
  return Object.freeze({
    id,
    label,
    meaning,
    run: async (
      graph: GraphSnapshot<N, E>,
      options: FindPatternOptions & {
        readonly signal?: AbortSignal | undefined
      } = {}
    ) => runInSlices(search(graph, options), options.signal)
  })
}

/** Offers a pattern of your own in `GraphPatternFinder`. */
export function createPatternSearch<N = unknown, E = unknown>(
  pattern: GraphPattern<N, E>,
  { id, label, meaning = '' }: OwnPatternSearchOptions
): PatternSearch<N, E> {
  return createSearch(id, { label, meaning }, (graph, options) =>
    searchPattern(graph, pattern, options)
  )
}

/** Three nodes that are all connected with each other. */
export function createTriangleSearch({
  label = 'Triangles',
  meaning = 'Three nodes that are all connected with each other.'
}: PatternSearchTexts = {}): PatternSearch {
  return createSearch('triangles', { label, meaning }, (graph, options) =>
    searchPattern(graph, createRing(3, false), options)
  )
}

/** A node with several others that are connected with nothing else. */
export function createStarSearch({
  minLeaves,
  label = 'Stars',
  meaning
}: StarSearchOptions = {}): PatternSearch {
  const least = atLeast(minLeaves, 2, 3, 'minLeaves')
  return createSearch(
    'stars',
    {
      label,
      meaning:
        meaning ??
        `A node with at least ${least} others that are connected with nothing else.`
    },
    (graph, options) => findShapes(graph, options, starsIn(least))
  )
}

/**
 * Nodes in a row without a branch, up to the first node with one. A row that
 * leads back to its first node is a ring instead.
 */
export function createChainSearch({
  minNodes,
  label = 'Chains',
  meaning
}: ChainSearchOptions = {}): PatternSearch {
  const least = atLeast(minNodes, 3, 4, 'minNodes')
  return createSearch(
    'chains',
    {
      label,
      meaning: meaning ?? `At least ${least} nodes in a row without a branch.`
    },
    (graph, options) => findShapes(graph, options, chainsIn(least))
  )
}

/**
 * Nodes that are connected in a circle, for example payments that come back to
 * the first account. A ring with a shortcut consists of smaller rings, and only
 * these count.
 */
export function createRingSearch({
  directed = false,
  minNodes,
  maxNodes,
  label = 'Rings',
  meaning
}: RingSearchOptions = {}): PatternSearch {
  const least = atLeast(minNodes, 3, directed ? 3 : 4, 'minNodes')
  const most = positiveInteger(maxNodes, Math.max(least, 6), 'maxNodes', 12)
  if (most < least) invalid('maxNodes', 'maxNodes is less than minNodes.')
  return createSearch(
    'rings',
    {
      label,
      meaning:
        meaning ??
        `${least === most ? least : `${least} to ${most}`} nodes in a circle${directed ? ', in the direction of the edges' : ''}.`
    },
    function* (graph, options) {
      const maxMatches = positiveInteger(
        options.maxMatches,
        1_000,
        'maxMatches'
      )
      const maxSteps = positiveInteger(options.maxSteps, 20_000_000, 'maxSteps')
      const matches: PatternMatch[] = []
      let steps = 0
      let status: FindPatternResult['status'] = 'complete'
      for (let size = least; size <= most && status === 'complete'; size += 1) {
        // One more than allowed tells that there are more.
        const found = yield* searchPattern(graph, createRing(size, directed), {
          maxMatches: maxMatches - matches.length + 1,
          maxSteps: Math.max(1, maxSteps - steps)
        })
        matches.push(...found.matches)
        steps += found.steps
        status = matches.length > maxMatches ? 'matches' : found.status
      }
      return Object.freeze({
        matches: Object.freeze(matches.slice(0, maxMatches)),
        status,
        steps
      })
    }
  )
}

function atLeast(
  value: number | undefined,
  least: number,
  fallback: number,
  field: string
): number {
  const result = positiveInteger(value, fallback, field)
  if (result < least) invalid(field, `${field} must be at least ${least}.`)
  return result
}

function createRing(size: number, directed: boolean): GraphPattern {
  const ids = Array.from({ length: size }, (_, index) => String(index))
  return {
    nodes: ids.map((id) => ({ id })),
    edges: ids.flatMap((source, index) => [
      { source, target: ids[(index + 1) % size], directed },
      ...ids
        .slice(index + 2, index === 0 ? -1 : undefined)
        .map((target) => ({ source, target, directed: false, absent: true }))
    ])
  }
}

type Neighbors = ReturnType<typeof readNeighbors>
/** Gives the nodes of each shape, and the pairs that its edges connect. */
type FindShapes = (
  neighbors: Neighbors,
  topology: Topology
) => Generator<{
  readonly nodes: readonly number[]
  readonly pairs: readonly (readonly [number, number])[]
} | null>

/** Shapes of any size, the largest first. Takes one look at each node. */
function* findShapes(
  graph: GraphSnapshot,
  options: FindPatternOptions,
  find: FindShapes
): Work<FindPatternResult> {
  const maxMatches = positiveInteger(options.maxMatches, 1_000, 'maxMatches')
  const maxSteps = positiveInteger(options.maxSteps, 20_000_000, 'maxSteps')
  yield* prepareTopology(graph)
  const topology = readTopology(graph)
  const neighbors = readNeighbors(graph, 'both')
  const found: { nodes: readonly number[]; edges: readonly number[] }[] = []
  let steps = 0
  let isCut = false
  for (const shape of find(neighbors, topology)) {
    steps += 1
    if (steps % STEPS_IN_ONE_GO === 0) yield
    if (shape)
      found.push({ nodes: shape.nodes, edges: edgesOf(topology, shape.pairs) })
    if (steps < maxSteps) continue
    isCut = steps < topology.size
    break
  }
  // Equal sizes keep the order of the data.
  found.sort((a, b) => b.nodes.length - a.nodes.length)
  return Object.freeze({
    matches: Object.freeze(
      found.slice(0, maxMatches).map(({ nodes, edges }) =>
        Object.freeze({
          nodeIds: Object.freeze(nodes.map((node) => graph.nodes[node].id)),
          edgeIds: Object.freeze(edges.map((edge) => graph.edges[edge].id))
        })
      )
    ),
    status: isCut
      ? 'steps'
      : found.length > maxMatches
        ? 'matches'
        : 'complete',
    steps
  })
}

/** All edges between the nodes of each pair, in the order of the data. */
function edgesOf(
  topology: Topology,
  pairs: readonly (readonly [number, number])[]
): readonly number[] {
  const { offsets, targets, edges } = topology.arcs('both')
  const found = new Set<number>()
  for (const [from, to] of pairs)
    for (let i = offsets[from]; i < offsets[from + 1]; i += 1)
      if (targets[i] === to) found.add(edges[i])
  return [...found].sort((a, b) => a - b)
}

const starsIn = (minLeaves: number): FindShapes =>
  function* ({ offsets, targets }) {
    const countOf = (node: number) => offsets[node + 1] - offsets[node]
    for (let center = 0; center + 1 < offsets.length; center += 1) {
      const leaves =
        countOf(center) < minLeaves
          ? []
          : Array.from(
              targets.subarray(offsets[center], offsets[center + 1])
            ).filter((node) => countOf(node) === 1)
      yield leaves.length < minLeaves
        ? null
        : {
            nodes: [center, ...leaves],
            // From the leaves, because the center can have many other edges.
            pairs: leaves.map((leaf) => [leaf, center] as const)
          }
    }
  }

const chainsIn = (minNodes: number): FindShapes =>
  function* ({ offsets, targets }, topology) {
    const isInside = (node: number) => offsets[node + 1] - offsets[node] === 2
    const seen = new Uint8Array(offsets.length - 1)
    /** Goes on from the last node until one has a branch or an end. */
    const follow = (chain: number[]) => {
      for (;;) {
        const [before, node] = chain.slice(-2)
        if (!isInside(node)) return
        seen[node] = 1
        const at = offsets[node]
        const next = targets[at] === before ? targets[at + 1] : targets[at]
        chain.push(next)
        // All around, back to the first two nodes.
        if (next === chain[0]) return
      }
    }
    for (let start = 0; start < seen.length; start += 1) {
      if (seen[start] === 1 || !isInside(start)) {
        yield null
        continue
      }
      seen[start] = 1
      const nodes = [targets[offsets[start]], start]
      follow(nodes)
      nodes.reverse()
      if (nodes[0] !== nodes[nodes.length - 1]) follow(nodes)
      // A way back to its first node is a ring.
      if (nodes[0] === nodes[nodes.length - 1] || nodes.length < minNodes) {
        yield null
        continue
      }
      const pairsIn = (chain: readonly number[]) =>
        chain.slice(1).map((node, index) =>
          // From the node inside, because an end can have many edges.
          isInside(node)
            ? ([node, chain[index]] as const)
            : ([chain[index], node] as const)
        )
      const pairs = pairsIn(nodes)
      // Most edges lead from the first node to the last.
      let forward = 0
      const places = new Map(nodes.map((node, place) => [node, place]))
      for (const edge of edgesOf(topology, pairs)) {
        const { sources, targets } = topology
        forward += places.get(targets[edge])! - places.get(sources[edge])!
      }
      if (forward < 0) nodes.reverse()
      yield { nodes, pairs }
    }
  }
