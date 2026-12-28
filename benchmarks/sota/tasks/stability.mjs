// Small changes one after another: how far do unchanged nodes move, and how
// much worse than a fresh layout does the picture get?
import { createGraph, createRandom } from '../graphs.mjs'
import { measureMovement, measureQuality } from '../quality.mjs'
import { summarize } from '../timing.mjs'
import {
  createStore,
  layouts,
  positionsOf,
  routesOf,
  runLayout
} from './library.mjs'

/** `next` lays out changed data with the picture before in hand. */
const methods = {
  /** What the framework components do when data changes. */
  automatic: {
    fresh: () => layouts.createInitialLayout(),
    // With the places of removed nodes, as the engine does it. Without them,
    // the layout does not see that something is gone, and moves less.
    next: (positions, added, before) =>
      layouts.createInitialLayout({ previousPositions: before })
  },
  hierarchical: {
    fresh: () => layouts.createHierarchicalLayout(),
    next: () => layouts.createHierarchicalLayout()
  },
  'hierarchical-keep-order': {
    fresh: () => layouts.createHierarchicalLayout({ keepOrder: true }),
    next: () => layouts.createHierarchicalLayout({ keepOrder: true }),
    context: (snapshot, positions) => ({
      previousPositions: snapshot.nodes
        .filter(({ id }) => positions.has(id))
        .map(({ id, key }) => ({ id, key, position: positions.get(id) }))
    })
  },
  incremental: {
    fresh: () => layouts.createInitialLayout(),
    next: (positions, added) =>
      layouts.createIncrementalLayout({ movableNodeKeys: added }),
    startsFromPositions: true
  }
}

/** Removes and adds about half a percent of the nodes each. */
function change(graph, random, step) {
  const count = Math.max(1, Math.round(graph.nodes.length * 0.005))
  const removed = new Set()
  while (removed.size < count)
    removed.add(graph.nodes[Math.floor(random() * graph.nodes.length)].id)
  const nodes = graph.nodes.filter(({ id }) => !removed.has(id))
  const edges = graph.edges.filter(
    ({ source, target }) => !removed.has(source) && !removed.has(target)
  )
  const added = []
  for (let index = 0; index < count; index++) {
    const id = `new-${step}-${index}`
    const near = nodes[Math.floor(random() * nodes.length)]
    nodes.push({ id })
    edges.push({ source: near.id, target: id })
    added.push(id)
  }
  return { graph: { ...graph, nodes, edges }, added }
}

export async function run({
  method: name,
  graph: graphName,
  steps,
  seed = 5,
  tidy = false
}) {
  const method = methods[name]
  const random = createRandom(seed)
  let graph = createGraph(graphName)
  const layOut = async (layout, data, positions, context) => {
    const snapshot = createStore(data, positions).snapshot()
    const before = performance.now()
    const result = await runLayout(
      layout,
      data,
      snapshot,
      context?.(snapshot) ?? {}
    )
    return {
      ms: performance.now() - before,
      positions: positionsOf(result),
      routes: routesOf(result)
    }
  }
  let current = (await layOut(method.fresh(), graph)).positions
  const start = current
  const moves = []
  const times = []
  const resting = []
  const samples = []
  let last
  for (let step = 0; step < steps; step++) {
    const changed = change(graph, random, step)
    graph = changed.graph
    const known = new Map(
      graph.nodes.flatMap(({ id }) =>
        current.has(id) ? [[id, current.get(id)]] : []
      )
    )
    last = await layOut(
      method.next(known, changed.added, current),
      graph,
      method.startsFromPositions ? known : undefined,
      method.context && ((snapshot) => method.context(snapshot, known))
    )
    times.push(last.ms)
    const positions = new Map([...known, ...last.positions])
    const edgeLength = meanLength(graph, positions)
    moves.push(measureMovement(known, positions, edgeLength))
    let still = 0
    for (const [id, { x, y }] of known) {
      const now = positions.get(id)
      if (now.x === x && now.y === y) still++
    }
    resting.push(still / known.size)
    current = positions
    // One picture alone says little, because fresh ones differ a lot too.
    if (step % 10 === 9) {
      const fresh = await layOut(method.fresh(), graph)
      samples.push([
        measureQuality(graph, current, last.routes),
        measureQuality(graph, fresh.positions, fresh.routes)
      ])
    }
  }
  const quality = measureQuality(graph, current, last.routes)
  const fresh = await layOut(method.fresh(), graph)
  const freshQuality = measureQuality(graph, fresh.positions, fresh.routes)
  const mean = (field) =>
    moves.reduce((sum, move) => sum + move[field], 0) / moves.length
  /** The geometric mean over all samples. */
  const against = (field, extra = 0) =>
    Math.exp(
      samples.reduce(
        (sum, [now, fresh]) =>
          sum + Math.log((now[field] + extra) / (fresh[field] + extra)),
        0
      ) / samples.length
    )
  /** Runs `createTidyLayout` as often as it finds something better. */
  async function tidyUp() {
    const layout = layouts.createTidyLayout(method.next())
    let positions = current
    let { routes } = last
    const moves = []
    const times = []
    for (;;) {
      const next = await layOut(layout, graph, undefined, (snapshot) =>
        method.context(snapshot, positions)
      )
      times.push(next.ms)
      const { crossingsBefore, crossingsAfter } = layout.report
      if (crossingsAfter >= crossingsBefore) break
      const edgeLength = meanLength(graph, next.positions)
      moves.push(measureMovement(positions, next.positions, edgeLength))
      positions = next.positions
      routes = next.routes
    }
    const quality = measureQuality(graph, positions, routes)
    return {
      steps: moves.length,
      /** Of one step, in edge lengths. */
      meanMove:
        moves.reduce((sum, { meanMove }) => sum + meanMove, 0) /
        Math.max(1, moves.length),
      largestMeanMove: Math.max(0, ...moves.map(({ meanMove }) => meanMove)),
      quality,
      crossingsAgainstFresh:
        (quality.crossings + 1) / (freshQuality.crossings + 1),
      stressAgainstFresh: quality.stress / freshQuality.stress,
      ms: {
        total: times.reduce((sum, ms) => sum + ms, 0),
        /** The step that finds nothing more. */
        last: times.at(-1)
      }
    }
  }
  const { median, p95 } = summarize(times)
  return {
    steps,
    meanMove: mean('meanMove'),
    p95Move: mean('p95Move'),
    maxMove: Math.max(...moves.map(({ maxMove }) => maxMove)),
    totalDrift: measureMovement(start, current, meanLength(graph, current))
      .meanMove,
    /** Share of unchanged nodes that did not move at all. */
    restingShare: resting.reduce((sum, share) => sum + share, 0) / steps,
    /** Averages over the whole sequence, 1 is as good as a fresh layout. */
    onAverage: {
      crossings: against('crossings', 1),
      throughNodes: against('throughNodes', 1),
      edgeLength: against('edgeLength'),
      stress: against('stress')
    },
    ms: { median, p95 },
    quality,
    freshQuality,
    stressAgainstFresh: quality.stress / freshQuality.stress,
    crossingsAgainstFresh:
      (quality.crossings + 1) / (freshQuality.crossings + 1),
    ...(tidy && { tidied: await tidyUp() })
  }
}

function meanLength(graph, positions) {
  let sum = 0
  for (const { source, target } of graph.edges) {
    const a = positions.get(source)
    const b = positions.get(target)
    sum += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return sum / graph.edges.length
}
