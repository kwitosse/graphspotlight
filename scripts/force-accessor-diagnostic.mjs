import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import console from 'node:console'
import { createGraphStore } from '../packages/core/dist/index.js'
import {
  createForceLayout,
  ForceAccessorError
} from '../packages/layouts/dist/index.js'
if (typeof ForceAccessorError !== 'function')
  throw new Error(
    'Build the accessor-capable layouts package before this diagnostic.'
  )

// A separate opt-in policy comparison; never modifies SOTA24 fixtures/budgets.
const graph = { nodes: [], edges: [] },
  perCommunity = 40
for (let community = 0; community < 3; community++) {
  for (let index = 0; index < perCommunity; index++) {
    const id = `${community}:${index}`
    graph.nodes.push({
      id,
      data: { community, radius: 8 },
      attributes: { 'graphora:style': { radius: 8 } }
    })
    for (const step of [1, 2])
      graph.edges.push({
        id: `${id}:ring:${step}`,
        source: id,
        target: `${community}:${(index + step) % perCommunity}`,
        data: { strength: 0.7 }
      })
    if (index > 0)
      graph.edges.push({
        id: `${id}:hub`,
        source: `${community}:0`,
        target: id,
        data: { strength: 0.7 }
      })
  }
  graph.edges.push({
    id: `cross:${community}`,
    source: `${community}:0`,
    target: `${(community + 1) % 3}:0`,
    data: { strength: 0.12 }
  })
}
const snapshot = createGraphStore(graph).snapshot()
function policy(counter) {
  return {
    nodeCharge: (_node, context) => {
      counter.calls++
      return -80 * (1 + context.degree)
    },
    nodeCollisionRadius: (node) => {
      counter.calls++
      return node.data.radius + 2
    },
    linkDistance: (_edge, context) => {
      counter.calls++
      return context.source.data.community === context.target.data.community
        ? 52
        : 180
    },
    linkStrength: (edge) => {
      counter.calls++
      return edge.data.strength
    }
  }
}
function metrics(result) {
  const positions = new Map(
      result.positions.map((node) => [node.key, node.position])
    ),
    nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const within = [],
    between = [],
    lengths = []
  for (const edge of snapshot.edges) {
    const source = positions.get(edge.sourceKey),
      target = positions.get(edge.targetKey)
    const length = Math.hypot(source.x - target.x, source.y - target.y)
    lengths.push(length)
    ;(nodes.get(edge.sourceKey).data.community ===
    nodes.get(edge.targetKey).data.community
      ? within
      : between
    ).push(length)
  }
  const mean = (list) =>
    list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length)
  const average = mean(lengths)
  let overlaps = 0
  for (let left = 0; left < snapshot.nodes.length; left++)
    for (let right = left + 1; right < snapshot.nodes.length; right++) {
      const a = snapshot.nodes[left],
        b = snapshot.nodes[right],
        x = positions.get(a.key),
        y = positions.get(b.key)
      if (Math.hypot(x.x - y.x, x.y - y.y) < a.data.radius + b.data.radius)
        overlaps++
    }
  return {
    withinMean: mean(within),
    betweenMean: mean(between),
    separationRatio: mean(between) / Math.max(1e-9, mean(within)),
    bodyOverlaps: overlaps,
    edgeLengthVariation:
      Math.sqrt(mean(lengths.map((value) => (value - average) ** 2))) /
      Math.max(1e-9, average)
  }
}
const samples = []
for (const seed of [1, 4, 11])
  for (let repeat = 0; repeat < 4; repeat++) {
    for (const mode of repeat % 2 === 0
      ? ['scalar', 'weighted']
      : ['weighted', 'scalar']) {
      const counter = { calls: 0 },
        accessors = mode === 'weighted' ? policy(counter) : undefined
      const start = performance.now()
      const layout = createForceLayout({
        seed,
        ...(accessors === undefined ? {} : { accessors })
      })
      const result = layout.run(snapshot)
      const durationMs = performance.now() - start
      if (
        mode === 'weighted' &&
        (layout.capabilities?.abortSignal !== true ||
          counter.calls !==
            2 * snapshot.nodes.length + 2 * snapshot.edges.length)
      )
        throw new Error(
          'Accessor runtime/callback coverage does not match the declared comparison.'
        )
      samples.push({
        seed,
        repeat,
        mode,
        durationMs,
        callbackCalls: counter.calls,
        ...metrics(result)
      })
    }
  }
const median = (list) => {
  const ordered = [...list].sort((a, b) => a - b),
    middle = Math.floor(ordered.length / 2)
  return ordered.length % 2
    ? ordered[middle]
    : (ordered[middle - 1] + ordered[middle]) / 2
}
const summaries = [1, 4, 11].map((seed) => {
  const get = (mode) =>
    samples.filter((row) => row.seed === seed && row.mode === mode)
  const summarize = (rows) => ({
    medianMs: median(rows.map((row) => row.durationMs)),
    withinMean: rows[0].withinMean,
    betweenMean: rows[0].betweenMean,
    separationRatio: rows[0].separationRatio,
    bodyOverlaps: rows[0].bodyOverlaps,
    edgeLengthVariation: rows[0].edgeLengthVariation
  })
  return {
    seed,
    scalar: summarize(get('scalar')),
    weighted: summarize(get('weighted'))
  }
})
const runtimeHashes = {}
for (const path of [
  '../packages/layouts/dist/force.js',
  '../packages/layouts/dist/force-accessors.js',
  '../packages/core/dist/graph-store.js',
  '../packages/core/dist/normalize.js',
  '../pnpm-lock.yaml'
])
  runtimeHashes[path] = createHash('sha256')
    .update(await readFile(new URL(path, import.meta.url)))
    .digest('hex')
const report = {
  recordedAt: new Date().toISOString(),
  node: process.version,
  v8: process.versions.v8,
  platform: process.platform,
  arch: process.arch,
  fixture: {
    nodes: snapshot.nodes.length,
    edges: snapshot.edges.length,
    sha256: createHash('sha256').update(JSON.stringify(graph)).digest('hex'),
    communities: 3,
    circleBodyRadius: 8
  },
  method: {
    seeds: [1, 4, 11],
    repeats: 4,
    iterations: 120,
    discardedWarmups: 0,
    ordering: 'AB/BA/AB/BA per seed',
    timed:
      'constructor + callback compilation + synchronous solver; excludes source normalization and quality metric calculation',
    workerTiming: false,
    quality:
      'Declared circular fill bodies only; labels, crossings and global optimality are not measured.',
    callbackCounter:
      'Weighted timings include an observational counter; values never depend on it.'
  },
  runtimeHashes,
  samples,
  summaries
}
const output = new URL(
  '../tests/diagnostics/force-accessors-runtime.json',
  import.meta.url
)
await mkdir(new URL('.', output), { recursive: true })
await writeFile(
  `${fileURLToPath(output)}.tmp`,
  `${JSON.stringify(report, null, 2)}\n`
)
await rename(`${fileURLToPath(output)}.tmp`, output)
console.log(
  JSON.stringify({ output: fileURLToPath(output), summaries }, null, 2)
)
