// Analysis functions against graphology on the same graph. The results are
// compared as well, so that a fast wrong answer shows up.
import { createGraph } from '../graphs.mjs'
import { measure } from '../timing.mjs'
import { analytics, createStore } from './library.mjs'

const LIMITS = {
  maxNodes: 1e6,
  maxEdges: 1e7,
  maxWork: 1e12,
  maxEdgeVisits: 1e12
}

const ours = {
  components: (graph) =>
    analytics.createWeaklyConnectedComponents(graph).length,
  pagerank: (graph) =>
    scores(
      analytics.pageRank(graph, { ...LIMITS, tolerance: 1e-6 }).scores,
      'score'
    ),
  betweenness: (graph) =>
    // Exact values, but only for up to 1,024 nodes.
    scores(
      analytics.analyzeUnweightedCentrality(graph, {
        direction: 'both',
        maxNodes: 1024,
        maxEdges: 10_000,
        maxWork: 10_000_000
      }).scores,
      'betweenness'
    ),
  communities: (graph) =>
    analytics.optimizeModularity(graph, { projection: 'undirected', ...LIMITS })
      .modularity,
  'shortest-path': (graph) =>
    analytics.shortestPath(graph, '0', String(graph.nodes.length - 1), {
      direction: 'both'
    })?.length ?? null
}

async function theirs(graph) {
  const { default: Graph } = await import('graphology')
  const data = new Graph({ type: 'directed', multi: false })
  for (const { id } of graph.nodes) data.addNode(id)
  for (const { source, target } of graph.edges) data.addEdge(source, target)
  const undirected = new Graph({ type: 'undirected', multi: false })
  for (const { id } of graph.nodes) undirected.addNode(id)
  for (const { source, target } of graph.edges)
    undirected.mergeEdge(source, target)
  const components = await import('graphology-components')
  const { default: pagerank } =
    await import('graphology-metrics/centrality/pagerank.js')
  const { default: betweenness } =
    await import('graphology-metrics/centrality/betweenness.js')
  const { default: louvain } = await import('graphology-communities-louvain')
  const paths = await import('graphology-shortest-path')
  return {
    components: () => components.countConnectedComponents(data),
    pagerank: () => pagerank(data, { getEdgeWeight: null, tolerance: 1e-6 }),
    betweenness: () =>
      betweenness(undirected, { getEdgeWeight: null, normalized: false }),
    communities: () =>
      louvain.detailed(undirected, { getEdgeWeight: null }).modularity,
    'shortest-path': () =>
      paths.bidirectional(undirected, '0', String(graph.nodes.length - 1))
        ?.length ?? null
  }
}

const scores = (list, field) =>
  Object.fromEntries(list.map((entry) => [entry.nodeId, entry[field]]))

export async function run({ metric, graph: name, runs, budgetMs }) {
  const graph = createGraph(name)
  const snapshot = createStore(graph).snapshot()
  const reference = await theirs(graph)
  // A short function gets several times faster while the engine compiles it.
  // With one run to warm up, two equal versions differed by up to 60 %.
  const isShort = metric !== 'betweenness' && graph.edges.length < 100_000
  const warmup = isShort ? 20 : 1
  const options = { runs, warmup, budgetMs: budgetMs / 2 }
  const own = await measure(() => ours[metric](snapshot), options)
  const other = await measure(() => reference[metric](), options)
  return {
    ms: own.timing,
    referenceMs: other.timing,
    ...compare(own.result, other.result)
  }
}

function compare(own, other) {
  if (typeof own !== 'object' || own === null)
    return { value: own, referenceValue: other }
  // Both may scale their scores differently, so the largest one becomes 1.
  const norm = (scores) => {
    const largest = Math.max(...Object.values(scores))
    return (id) => (scores[id] ?? NaN) / largest
  }
  const a = norm(own)
  const b = norm(other)
  let difference = 0
  for (const id in other)
    difference = Math.max(difference, Math.abs(a(id) - b(id)))
  return { largestRelativeDifference: difference }
}
