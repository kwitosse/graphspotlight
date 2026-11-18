import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'
import process from 'node:process'

const [
  baselineDirectory,
  candidateDirectory = process.cwd(),
  ...workloadsToRun
] = process.argv.slice(2)
if (!baselineDirectory) {
  throw new Error(
    'Usage: node scripts/performance-hillclimb.mjs <built baseline workspace> [built candidate workspace] [workload names...]'
  )
}

async function load(directory) {
  const loadPackage = (name, entry = 'index') =>
    import(
      pathToFileURL(resolve(directory, 'packages', name, 'dist', `${entry}.js`))
        .href
    )
  return {
    ...(await loadPackage('core')),
    ...(await loadPackage('analytics')),
    ...(await loadPackage('renderer')),
    ...(await loadPackage('renderer', 'edge-geometry')),
    ...(await loadPackage('renderer', 'spatial-scene')),
    ...(await loadPackage('layouts', 'routing-grid'))
  }
}

function fixture(size, density, hubs, holdout) {
  const specialIds = ['', '1', 'a', 'b:c', 'a:b', 'c', '雪']
  const id = (index) =>
    (holdout ? specialIds[index] : undefined) ??
    (index % 2 === 0 ? index : String(index))
  const nodes = Array.from({ length: size }, (_, index) => ({
    id: id(index),
    position: { x: index % 100, y: Math.floor(index / 100) }
  }))
  const edges = Array.from({ length: size * density }, (_, index) => {
    const source = index % size
    const layer = Math.floor(index / size)
    const target =
      hubs && layer > 0 && source % 3 === 0
        ? layer
        : (source + layer * 17 + 1) % size
    return {
      id: `edge-${index}`,
      source: id(source),
      target: id(target),
      directed: index % 5 !== 0
    }
  })
  if (holdout) {
    for (const [source, target] of [
      ['a', 'b:c'],
      ['a:b', 'c'],
      ['b:c', 'a'],
      ['', ''],
      ['雪', '雪']
    ])
      edges.push({
        id: `holdout-${edges.length}`,
        source,
        target,
        directed: false
      })
  }
  return { nodes, edges }
}

function workloads(api, raw) {
  const store = api.createGraphStore(raw)
  const graph = store.snapshot()
  const first = raw.nodes[0].id
  const middle = raw.nodes[Math.floor(raw.nodes.length / 2)].id
  const wide = store.nodes()
  const theme = api.DEFAULT_RENDER_THEME
  const nodes = graph.nodes.map((node) => ({
    ...node,
    radius: 8,
    size: { width: 16, height: 16 },
    style: theme.node
  }))
  const nodeByKey = new Map(nodes.map((node) => [node.key, node]))
  const renderSnapshot = {
    nodes,
    edges: graph.edges.map((edge) => ({
      ...edge,
      sourceId: edge.source,
      targetId: edge.target,
      sourcePoint: nodeByKey.get(edge.sourceKey).position,
      targetPoint: nodeByKey.get(edge.targetKey).position,
      style: theme.edge
    })),
    viewport: api.createViewport({ width: 1280, height: 800 }),
    labels: [],
    theme,
    interaction: api.DEFAULT_INTERACTION_RENDER_STATE
  }
  const labelSnapshot = {
    ...renderSnapshot,
    labels: nodes
      .filter((node) => node.index % 4 === 0)
      .map((node) => ({
        id: node.id,
        ownerType: 'node',
        ownerId: node.id,
        ownerKey: node.key,
        text: `Node ${node.id}`,
        position: node.position,
        style: theme.label
      }))
  }
  const noEdgeGeometries = new Map()
  const measure = (text) => ({ width: text.length * 7 })
  const obstacles = graph.nodes.slice(0, raw.nodes.length / 20).map((node) => {
    const { x, y } = node.position
    return {
      key: node.key,
      center: node.position,
      left: x - 0.3,
      right: x + 0.3,
      top: y - 0.3,
      bottom: y + 0.3
    }
  })
  const single = store.getNode(middle)
  const updates = graph.nodes.map(({ id, position }) => ({
    id,
    position: { x: position.x + 1, y: position.y - 1 }
  }))
  const batch = graph.nodes
    .slice(0, Math.ceil(graph.nodes.length / 12))
    .map(({ id, position }) => ({
      type: 'update-node-attributes',
      id,
      attributes: { selected: position.x % 2 === 0 }
    }))
  const rewires = graph.edges.slice(0, 16).map(({ id, source, target }) => ({
    type: 'update-edge-endpoints',
    id,
    source: target,
    target: source
  }))
  return {
    'bulk attributes': () => {
      store.applyBatch(batch)
      return store.snapshot()
    },
    'bulk edge rewiring': () => {
      store.applyBatch(rewires)
      return store.snapshot()
    },
    'drag position': () => {
      store.updateNodePosition(single.id, single.position)
      return store.snapshot()
    },
    'apply layout positions': () => {
      store.updateNodePositions(updates)
      return store.snapshot()
    },
    normalize: () => api.createGraphStore(raw).snapshot(),
    collection: () => {
      const nodes = store.nodes([middle, '1', first])
      return [
        nodes.ids(),
        nodes.has(middle),
        nodes.neighbors().ids(),
        nodes.outgoingEdges().ids(),
        nodes.incomingEdges().ids(),
        nodes.incidentEdges().ids()
      ]
    },
    'wide collection': () => wide.neighbors().ids(),
    'degree metrics': () => api.createDegreeMetrics(graph),
    traversal: () => [
      api.breadthFirstTraversal(graph, middle, { direction: 'out' }),
      api.shortestPath(graph, middle, first, { direction: 'in' }),
      api.createWeaklyConnectedComponents(graph)
    ],
    'edge geometry': () => api.resolveEdgeGeometries(renderSnapshot),
    'spatial scene': () => api.createSpatialScene(renderSnapshot),
    'default labels': () =>
      api.resolveRenderLabelLayouts(
        labelSnapshot,
        measure,
        {},
        noEdgeGeometries
      ),
    'empty labels': () =>
      api.resolveRenderLabelLayouts(
        renderSnapshot,
        measure,
        {},
        noEdgeGeometries
      ),
    'route obstacle checks': () => {
      const budget = { checks: 0, maxChecks: Infinity }
      const results = []
      for (let index = 0; index < 32; index++) {
        const x = index * 3
        const y = index / 4
        results.push(
          api.clearSegment({ x, y: -1 }, { x, y }, obstacles, budget, [
            String(x)
          ]),
          api.clearSegment({ x: -1, y }, { x, y }, obstacles, budget)
        )
      }
      return { results, checks: budget.checks }
    }
  }
}

function elapsed(run, iterations) {
  const start = performance.now()
  for (let i = 0; i < iterations; i++) run()
  return (performance.now() - start) / iterations
}

function median(values) {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

const [baseline, candidate] = await Promise.all([
  load(baselineDirectory),
  load(candidateDirectory)
])

const fixtures = [
  [1000, 2, false],
  [5000, 3, false],
  [10000, 4, true]
]
const holdout = process.env.GRAPHORA_HILLCLIMB_HOLDOUT === '1'
for (const [size, density, hubs] of holdout ? [[12000, 2, true]] : fixtures) {
  const raw = fixture(size, density, hubs, holdout)
  const before = workloads(baseline, raw)
  const after = workloads(candidate, raw)
  for (const workload of workloadsToRun) {
    if (!Object.hasOwn(before, workload))
      throw new Error(`Unknown workload: ${workload}`)
  }
  for (const [workload, run] of Object.entries(before)) {
    if (workloadsToRun.length > 0 && !workloadsToRun.includes(workload))
      continue
    const compare = after[workload]
    const actual = compare()
    const expected = run()
    if (workload === 'spatial scene') {
      // Ignore lazy index getters and compare the scene's draw and culling data.
      for (const key of [
        'geometries',
        'edgeMarkers',
        'nodeBounds',
        'edgeBounds'
      ]) {
        assert.deepEqual(actual[key], expected[key], key)
      }
    } else if (workload === 'edge geometry') {
      assert.deepEqual([...actual], [...expected], workload)
    } else {
      assert.deepEqual(actual, expected, workload)
    }
    elapsed(run, 8)
    elapsed(compare, 8)
    const iterations = Math.min(
      1500,
      Math.max(1, Math.ceil(30 / elapsed(run, 3)))
    )
    elapsed(compare, 3)
    const pairs = []
    for (let sample = 0; sample < 11; sample++) {
      if (sample % 2 === 0) {
        pairs.push([elapsed(run, iterations), elapsed(compare, iterations)])
      } else {
        const candidateMs = elapsed(compare, iterations)
        pairs.push([elapsed(run, iterations), candidateMs])
      }
    }
    process.stdout.write(
      `${JSON.stringify({
        nodes: size,
        edges: raw.edges.length,
        hubs,
        holdout,
        workload,
        iterations,
        baselineMs: median(pairs.map(([ms]) => ms)),
        candidateMs: median(pairs.map(([, ms]) => ms)),
        improvementPercent: median(pairs.map(([a, b]) => ((a - b) / a) * 100)),
        pairs
      })}\n`
    )
  }
}
