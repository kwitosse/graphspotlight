#!/usr/bin/env node
// Headless micro-benchmarks for Graphora hot paths (core, layouts, analytics,
// engine helpers). Runs against the built `packages/*/dist` output, so run
// `pnpm build` first. Every case is deterministic (seeded fixtures) and
// reports the median of several timed repetitions after warm-up.
//
// Usage:
//   node scripts/library-hot-path-benchmark.mjs [--filter text] [--runs 7]
//        [--scale 1] [--json out.json]

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { join, relative } from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

import { createGraphStore } from '../packages/core/dist/index.js'
import * as layouts from '../packages/layouts/dist/index.js'
import { createLayoutWorkerInput } from '../packages/layouts/dist/worker-protocol.js'
import * as analytics from '../packages/analytics/dist/index.js'
import { createGraphEngine } from '../packages/engine/dist/index.js'
import { createSpatialScene } from '../packages/renderer/dist/spatial-scene.js'
import {
  resolveRenderLabelLayouts,
  estimateLabelTextMetrics
} from '../packages/renderer/dist/label-rendering.js'

const args = parseArguments(process.argv.slice(2))
const warmupRuns = 2
const reportEnvironment = args.json === undefined ? undefined : environment()

function parseArguments(argv) {
  const result = { filter: undefined, runs: 7, scale: 1, json: undefined }
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index]
    const value = argv[index + 1]
    if (key === '--filter') result.filter = value
    else if (key === '--runs') result.runs = Number(value)
    else if (key === '--scale') result.scale = Number(value)
    else if (key === '--json') result.json = value
    else continue
    index += 1
  }
  if (!Number.isSafeInteger(result.runs) || result.runs < 1)
    throw new RangeError('--runs must be a positive integer.')
  if (!Number.isFinite(result.scale) || result.scale <= 0)
    throw new RangeError('--scale must be positive and finite.')
  return result
}

function environment() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const executableFiles = (directory) =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) return executableFiles(path)
      return /\.(?:js|mjs|cjs|json)$/.test(entry.name) ? [path] : []
    })
  const artifactFiles = ['analytics', 'core', 'engine', 'layouts', 'renderer']
    .flatMap((name) => {
      const directory = join(root, 'packages', name)
      return [
        join(directory, 'package.json'),
        ...executableFiles(join(directory, 'dist'))
      ]
    })
    .sort()
  const hash = (data) => createHash('sha256').update(data).digest('hex')
  const artifacts = Object.fromEntries(
    artifactFiles.map((path) => [
      relative(root, path),
      hash(readFileSync(path))
    ])
  )
  return {
    sourceRevision: git('rev-parse', 'HEAD'),
    sourceDirty: git('status', '--porcelain').length > 0,
    benchmarkSha256: hash(readFileSync(fileURLToPath(import.meta.url))),
    dependencyLockSha256: hash(readFileSync(join(root, 'pnpm-lock.yaml'))),
    artifactsSha256: hash(JSON.stringify(artifacts)),
    artifacts,
    os: os.platform(),
    release: os.release(),
    architecture: os.arch(),
    cpu: os.cpus()[0]?.model ?? 'unknown'
  }
}

function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Sparse random graph: a spanning random tree plus extra random edges. */
function randomGraph(nodeCount, density, seed) {
  const random = mulberry32(seed)
  const nodes = []
  const edges = []
  for (let index = 0; index < nodeCount; index += 1) {
    nodes.push({
      id: `n${index}`,
      position: { x: random() * 1000, y: random() * 1000 },
      data: { weight: 1 + Math.floor(random() * 9) }
    })
  }
  let edgeIndex = 0
  for (let index = 1; index < nodeCount; index += 1) {
    const parent = Math.floor(random() * index)
    edges.push({
      id: `e${edgeIndex++}`,
      source: `n${parent}`,
      target: `n${index}`,
      data: { weight: 1 + random() * 5 }
    })
  }
  const extra = Math.max(0, Math.round(nodeCount * density) - edges.length)
  for (let count = 0; count < extra; count += 1) {
    const a = Math.floor(random() * nodeCount)
    const b = Math.floor(random() * nodeCount)
    if (a === b) continue
    // Keep it acyclic (low -> high) so DAG layouts accept it.
    const source = Math.min(a, b)
    const target = Math.max(a, b)
    edges.push({
      id: `e${edgeIndex++}`,
      source: `n${source}`,
      target: `n${target}`,
      data: { weight: 1 + random() * 5 }
    })
  }
  return { nodes, edges }
}

function randomTree(nodeCount, seed) {
  const random = mulberry32(seed)
  const nodes = [{ id: 't0' }]
  const edges = []
  for (let index = 1; index < nodeCount; index += 1) {
    nodes.push({ id: `t${index}` })
    const parent = Math.floor(random() * Math.min(index, 1 + index / 3))
    edges.push({ id: `te${index}`, source: `t${parent}`, target: `t${index}` })
  }
  return { nodes, edges }
}

const scale = args.scale
const n = (value) => Math.max(10, Math.round(value * scale))

const fixtures = new Map()
function fixture(name, build) {
  if (!fixtures.has(name)) fixtures.set(name, build())
  return fixtures.get(name)
}
const graphRecords = (nodeCount, density, seed) =>
  fixture(`graph:${nodeCount}:${density}:${seed}`, () =>
    randomGraph(nodeCount, density, seed)
  )
const graphSnapshot = (nodeCount, density, seed) =>
  fixture(`snapshot:${nodeCount}:${density}:${seed}`, () =>
    createGraphStore(graphRecords(nodeCount, density, seed)).snapshot()
  )
const treeSnapshot = (nodeCount, seed) =>
  fixture(`tree:${nodeCount}:${seed}`, () =>
    createGraphStore(randomTree(nodeCount, seed)).snapshot()
  )

const weight = (edge) => edge.data?.weight ?? 1

/** Engine with a recording renderer and a manual frame scheduler. */
function renderingEngine(records) {
  const callbacks = new Map()
  let handle = 0
  const snapshots = []
  const engine = createGraphEngine({
    graph: records,
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => snapshots.push(snapshot),
      pick: () => null
    },
    renderScheduler: {
      schedule(callback) {
        handle += 1
        callbacks.set(handle, callback)
        return handle
      },
      cancel(id) {
        callbacks.delete(id)
      }
    },
    resizeObserverFactory: null
  })
  const flush = () => {
    const pending = [...callbacks.values()]
    callbacks.clear()
    for (const callback of pending) callback(performance.now())
  }
  engine.mount({
    nodeType: 1,
    clientWidth: 1280,
    clientHeight: 800,
    getBoundingClientRect: () => ({ width: 1280, height: 800 })
  })
  flush()
  return { engine, flush, snapshots }
}

function workerGeometryFixture() {
  return fixture('worker-geometry', () => {
    const snapshot = graphSnapshot(n(5000), 2, 12)
    const padding = { top: 3, right: 3, bottom: 3, left: 3 }
    const geometry = layouts.freezeLayoutGeometrySnapshot({
      units: 'world',
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 1,
        metricsRevision: 1
      },
      nodes: snapshot.nodes.map(({ id, key }) => ({
        id,
        key,
        size: { width: 48, height: 32 },
        padding
      })),
      labels: snapshot.nodes.map(({ id, key }) => ({
        id: `label:${key}`,
        ownerType: 'node',
        ownerId: id,
        ownerKey: key,
        size: { width: 40, height: 15 },
        padding
      }))
    })
    return { snapshot, geometry }
  })
}

const cases = [
  {
    name: 'core/createGraphStore 5k',
    run: () => createGraphStore(graphRecords(n(5000), 2, 1)).snapshot()
  },
  {
    name: 'core/addNode+addEdge 2k',
    run: () => {
      const records = graphRecords(n(2000), 2, 2)
      const store = createGraphStore({ nodes: [] })
      for (const node of records.nodes) store.addNode(node)
      for (const edge of records.edges) store.addEdge(edge)
      return store.snapshot()
    }
  },
  {
    name: 'engine/create+viewSnapshot 5k',
    run: () => {
      const engine = createGraphEngine({ graph: graphRecords(n(5000), 2, 11) })
      const view = engine.viewSnapshot()
      engine.destroy()
      return view
    }
  },
  {
    name: 'engine/addNode+viewSnapshot x200 on 5k',
    run: () => {
      const engine = createGraphEngine({ graph: graphRecords(n(5000), 2, 11) })
      for (let index = 0; index < 200; index += 1) {
        engine.store.addNode({
          id: `extra${index}`,
          position: { x: index, y: 0 }
        })
        engine.store.addEdge({
          id: `extra-e${index}`,
          source: 'n0',
          target: `extra${index}`
        })
        engine.viewSnapshot()
      }
      engine.destroy()
    }
  },
  {
    name: 'engine/updateNodePosition x500 on 5k',
    run: () => {
      const engine = createGraphEngine({ graph: graphRecords(n(5000), 2, 11) })
      for (let index = 0; index < 500; index += 1)
        engine.updateNodePosition('n1', { x: index, y: index })
      engine.destroy()
    }
  },
  {
    name: 'engine/removeNode x200 on 5k',
    run: () => {
      const engine = createGraphEngine({ graph: graphRecords(n(5000), 2, 11) })
      for (let index = 0; index < 200; index += 1)
        engine.store.removeNode(`n${n(5000) - 1 - index}`)
      engine.destroy()
    }
  },
  {
    name: 'render/frame after drag x50 on 5k',
    run: () => {
      const { engine, flush } = renderingEngine(graphRecords(n(5000), 2, 12))
      for (let index = 0; index < 50; index += 1) {
        engine.updateNodePosition('n1', { x: index, y: index })
        flush()
      }
      engine.destroy()
    }
  },
  {
    name: 'render/highlight 400 x20 on 5k',
    run: () => {
      const { engine, flush } = renderingEngine(graphRecords(n(5000), 2, 12))
      const ids = engine.store
        .getNodes()
        .slice(0, 400)
        .map((node) => node.id)
      for (let index = 0; index < 20; index += 1) {
        engine.setInteractionState({
          highlightedNodeIds: index % 2 === 0 ? ids : ids.slice(0, 10)
        })
        flush()
      }
      engine.destroy()
    }
  },
  {
    name: 'render/createSpatialScene 5k',
    run: () => {
      const snapshot = fixture('render-snapshot', () => {
        const { engine, snapshots } = renderingEngine(
          graphRecords(n(5000), 2, 12)
        )
        engine.destroy()
        return snapshots.at(-1)
      })
      const scene = createSpatialScene(snapshot)
      return scene.nodes && scene.edges
    }
  },
  {
    name: 'render/automatic label layout with highlighted nodes 5k',
    run: () => {
      const { snapshot, geometries } = fixture('automatic-labels', () => {
        const input = graphRecords(n(5000), 2, 12)
        const { engine, flush, snapshots } = renderingEngine({
          nodes: input.nodes.map((node, index) => ({
            ...node,
            label: `Service ${index}`
          })),
          edges: input.edges
        })
        engine.setInteractionState({
          selectedNodeIds: input.nodes
            .filter((_, index) => index % 25 === 0)
            .map((node) => node.id),
          highlightedNodeIds: input.nodes
            .filter((_, index) => index % 11 === 0)
            .map((node) => node.id)
        })
        flush()
        const snapshot = snapshots.at(-1)
        const { geometries } = createSpatialScene(snapshot)
        engine.destroy()
        return { snapshot, geometries }
      })
      return resolveRenderLabelLayouts(
        snapshot,
        estimateLabelTextMetrics,
        { mode: 'automatic' },
        geometries
      ).labels
    }
  },
  {
    name: 'layouts/worker geometry DTO compile 5k',
    run: () => {
      const { snapshot, geometry } = workerGeometryFixture()
      return createLayoutWorkerInput(snapshot, { geometry })
    }
  },
  {
    name: 'layouts/worker geometry DTO structured clone 5k',
    run: () => {
      const input = fixture('prepared-worker-dto', () => {
        const { snapshot, geometry } = workerGeometryFixture()
        return createLayoutWorkerInput(snapshot, { geometry })
      })
      return globalThis.structuredClone(input)
    }
  },
  {
    name: 'layouts/force 1k',
    run: () =>
      layouts
        .createForceLayout({ iterations: 150 })
        .run(graphSnapshot(n(1000), 1.5, 3))
  },
  {
    name: 'layouts/hierarchical 300',
    run: () =>
      layouts.createHierarchicalLayout().run(graphSnapshot(n(300), 1.3, 4))
  },
  {
    name: 'layouts/constrained-dag 300',
    run: () =>
      layouts.createConstrainedDagLayout().run(graphSnapshot(n(300), 1.3, 5))
  },
  {
    name: 'layouts/tree 5k',
    run: () => layouts.createTreeLayout().run(treeSnapshot(n(5000), 6))
  },
  {
    name: 'layouts/radial 5k',
    run: () => layouts.createRadialLayout().run(treeSnapshot(n(5000), 7))
  },
  {
    name: 'layouts/circular 5k',
    run: () => layouts.createCircularLayout().run(graphSnapshot(n(5000), 2, 8))
  },
  {
    name: 'layouts/grid 5k',
    run: () => layouts.createGridLayout().run(graphSnapshot(n(5000), 2, 8))
  },
  {
    name: 'layouts/applyNoOverlap 2k',
    run: () => {
      const snapshot = graphSnapshot(n(2000), 1.5, 9)
      const candidate = fixture(`grid-candidate:${snapshot.nodes.length}`, () =>
        layouts.createCircularLayout({ radius: 400 }).run(snapshot)
      )
      return layouts.applyNoOverlap(candidate, { minimumDistance: 20 })
    }
  },
  {
    name: 'analytics/index+degree+wcc 20k',
    run: () => {
      const snapshot = graphSnapshot(n(20000), 2, 10)
      analytics.createGraphAnalysisIndex(snapshot)
      analytics.createDegreeMetrics(snapshot)
      return analytics.createWeaklyConnectedComponents(snapshot)
    }
  },
  {
    name: 'analytics/shortestPath+bfs 20k',
    run: () => {
      const snapshot = graphSnapshot(n(20000), 2, 10)
      const last = snapshot.nodes[snapshot.nodes.length - 1].id
      analytics.breadthFirstTraversal(snapshot, 'n0', { direction: 'both' })
      return analytics.shortestPath(snapshot, 'n0', last, { direction: 'both' })
    }
  },
  {
    name: 'analytics/pageRank 20k',
    run: () =>
      analytics.pageRank(graphSnapshot(n(20000), 2, 10), {
        weight,
        maxIterations: 50
      })
  },
  {
    name: 'analytics/detectCommunities 20k',
    run: () =>
      analytics.detectCommunities(graphSnapshot(n(20000), 2, 10), {
        projection: 'undirected',
        weight,
        seed: 7
      })
  },
  {
    name: 'analytics/analyzeDependencies 20k',
    run: () => analytics.analyzeDependencies(graphSnapshot(n(20000), 2, 10))
  },
  {
    name: 'analytics/undirectedConnectivity 20k',
    run: () =>
      analytics.analyzeUndirectedConnectivity(graphSnapshot(n(20000), 2, 10), {
        projection: 'undirected'
      })
  },
  {
    name: 'analytics/weightedShortestPath 20k',
    run: () => {
      const snapshot = graphSnapshot(n(20000), 2, 10)
      const last = snapshot.nodes[snapshot.nodes.length - 1].id
      return analytics.weightedShortestPath(snapshot, 'n0', last, { weight })
    }
  },
  {
    name: 'analytics/minimumSpanningForest 20k',
    run: () =>
      analytics.minimumSpanningForest(graphSnapshot(n(20000), 2, 10), {
        projection: 'undirected',
        weight,
        maxNodes: 100_000,
        maxEdges: 100_000
      })
  },
  {
    name: 'analytics/traverseNeighborhood 20k',
    run: () =>
      analytics.traverseNeighborhood(graphSnapshot(n(20000), 2, 10), 'n0', {
        direction: 'both',
        maxDepth: 6,
        maxNodes: 1_000_000
      })
  }
]

const selected = cases.filter(
  (entry) => args.filter === undefined || entry.name.includes(args.filter)
)

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const results = []
if (!selected.length) {
  process.stderr.write(`No benchmark matches "${args.filter}".\n`)
  process.exitCode = 1
}
for (const entry of selected) {
  const samplesMs = []
  let completedWarmups = 0
  try {
    // Warm-up also builds fixtures, so it is never timed.
    for (; completedWarmups < warmupRuns; completedWarmups += 1) entry.run()
    for (let run = 0; run < args.runs; run += 1) {
      const start = performance.now()
      entry.run()
      samplesMs.push(performance.now() - start)
    }
  } catch (caught) {
    const error = caught instanceof Error ? caught.message : String(caught)
    const warmup = completedWarmups < warmupRuns
    const stage = warmup ? 'warmup' : 'timed'
    const repetition = (warmup ? completedWarmups : samplesMs.length) + 1
    results.push({
      name: entry.name,
      completedWarmups,
      samplesMs,
      failure: { stage, repetition, error }
    })
    process.stderr.write(
      `${entry.name.padEnd(42)} ERROR ${stage} ${repetition}: ${error}\n`
    )
    process.exitCode = 1
    continue
  }
  const value = median(samplesMs)
  const minMs = Math.min(...samplesMs)
  results.push({
    name: entry.name,
    completedWarmups,
    samplesMs,
    medianMs: value,
    minMs,
    maxMs: Math.max(...samplesMs)
  })
  process.stdout.write(
    `${entry.name.padEnd(42)} ${value.toFixed(2).padStart(10)} ms  (min ${minMs.toFixed(2)})\n`
  )
}

if (args.json !== undefined)
  writeFileSync(
    args.json,
    `${JSON.stringify(
      {
        node: process.version,
        scale,
        warmupRuns,
        runs: args.runs,
        filter: args.filter ?? null,
        medianDefinition: 'upper middle sample after ascending sort',
        environment: reportEnvironment,
        results
      },
      null,
      2
    )}\n`
  )
