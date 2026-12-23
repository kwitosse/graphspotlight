import assert from 'node:assert/strict'
import process from 'node:process'
import { log } from 'node:console'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const names = process.argv[2]
  ? [process.argv[2]]
  : JSON.parse(process.env.GRAPHORA_CONSUMER_PACKAGES)

// Every invocation is a fresh Node process, before any Graphora import.
let initializingVueHost = false
let vueDocumentReads = 0
let windowReads = 0
if (process.env.GRAPHORA_WINDOW_PROBE)
  Object.defineProperty(globalThis, 'window', {
    get() {
      windowReads++
      if (process.env.GRAPHORA_WINDOW_PROBE === 'throw')
        throw new Error('Adversarial window getter')
      return undefined
    }
  })
for (const name of [
  'document',
  'navigator',
  'Image',
  'Worker',
  'requestAnimationFrame',
  'OffscreenCanvas'
]) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get() {
      if (initializingVueHost && name === 'document') {
        vueDocumentReads++
        return undefined
      }
      throw new Error(`Unexpected browser access: ${name}`)
    }
  })
  assert.throws(() => globalThis[name], /Unexpected browser access/)
}
if (names.includes('@graphspotlight/vue')) {
  // The app-provided Vue host probes typeof document on import. Give it
  // ordinary DOM-free Node semantics before turning the strict guard back
  // on for every Graphora import, including the Vue adapter itself.
  initializingVueHost = true
  try {
    await import('vue')
  } finally {
    initializingVueHost = false
  }
  assert.throws(() => globalThis.document, /Unexpected browser access/)
}
const resolutions = []
for (const name of names) {
  const resolved = realpathSync(fileURLToPath(import.meta.resolve(name)))
  assert.ok(resolved.startsWith(`${process.cwd()}/node_modules/`), resolved)
  assert.ok(!resolved.includes('/packages/'), resolved)
  await import(name)
  resolutions.push({ name, resolved })
}
if (process.argv[2]) {
  log(
    JSON.stringify({
      resolutions,
      mode: 'fresh-guarded-import',
      windowReads,
      ...(vueDocumentReads
        ? { vueHostDocumentFeatureProbes: vueDocumentReads }
        : {})
    })
  )
  process.exit(0)
}
const { createGraphStore } = await import('@graphspotlight/core')
const { shortestPath } = await import('@graphspotlight/analytics')
const {
  createForceLayout,
  IncrementalLayout,
  createLocalInsertionLayout,
  createStableIncrementalLayout,
  diagnoseLayout
} = await import('@graphspotlight/layouts')
const store = createGraphStore({
  nodes: [{ id: 'a', position: { x: 10, y: 20 } }, { id: 'b' }, { id: 'c' }],
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { id: 'bc', source: 'b', target: 'c' }
  ]
})
const snapshot = store.snapshot()
const original = JSON.stringify(snapshot)
assert.deepEqual(shortestPath(snapshot, 'a', 'c'), ['a', 'b', 'c'])
const force = createForceLayout({ seed: 82, iterations: 12 })
const first = force.run(snapshot)
assert.deepEqual(first, force.run(snapshot))
assert.equal(first.positions.length, 3)
assert.ok(
  first.positions.every(
    ({ position }) => Number.isFinite(position.x) && Number.isFinite(position.y)
  )
)
const incremental = new IncrementalLayout({
  fixedNodeKeys: ['a'],
  iterations: 8
})
try {
  const result = await incremental.run(snapshot)
  assert.ok(!result.positions.some(({ id }) => id === 'a'))
  assert.equal(result.positions.length, 2)
  store.updateNodePositions(result.positions)
  assert.deepEqual(
    store.snapshot().nodes.find(({ id }) => id === 'a').position,
    {
      x: 10,
      y: 20
    }
  )
} finally {
  incremental.dispose()
}
assert.equal(JSON.stringify(snapshot), original)
const stableSnapshot = store.snapshot()
const stableOriginal = JSON.stringify(stableSnapshot)
const stableAnchor = { ...store.getNode('a').position }
const stableControlled = { ...store.getNode('c').position }
const stableBaseline = { ...store.getNode('b').position }
let stableIncremental
const stable = createStableIncrementalLayout({
  movableNodeKeys: ['a', 'b', 'c'],
  fixedNodeKeys: ['a'],
  controlledNodeKeys: ['c'],
  stabilityStrength: 0,
  linkDistance: 300,
  maxDisplacement: 3,
  allowedAxes: 'x',
  iterations: 16
})
try {
  const result = await stable.run(stableSnapshot)
  assert.deepEqual(
    result.positions.map(({ id }) => id),
    ['b']
  )
  const point = result.positions[0].position
  assert.equal(Object.is(point.y, stableBaseline.y), true)
  const moved = Math.hypot(
    point.x - stableBaseline.x,
    point.y - stableBaseline.y
  )
  assert.ok(
    moved > 0 && moved <= 3,
    'Stable profile must relax within the declared hard bound'
  )
  assert.ok(Object.isFrozen(result))
  assert.ok(Object.isFrozen(result.positions))
  assert.ok(Object.isFrozen(result.positions[0]))
  assert.ok(Object.isFrozen(result.bounds))
  assert.ok(Object.isFrozen(point))
  assert.throws(() => {
    point.x = 999
  }, TypeError)
  assert.equal(JSON.stringify(stableSnapshot), stableOriginal)
  assert.equal(JSON.stringify(store.snapshot()), stableOriginal)
  store.updateNodePositions(result.positions)
  assert.deepEqual(store.getNode('a').position, stableAnchor)
  assert.deepEqual(store.getNode('c').position, stableControlled)
  assert.equal(stable.getReport().status, 'completed')
  assert.equal(stable.getReport().displacement.checked, 1)
  assert.equal(stable.getReport().displacement.violations, 1)
  assert.ok(stable.getReport().displacement.max <= 3)
  stableIncremental = {
    status: stable.getReport().status,
    maxDisplacement: stable.getReport().displacement.max,
    allowedAxes: 'x',
    preservedY: Object.is(point.y, stableBaseline.y),
    fixedAndControlledUnchanged: true,
    immutableResultAndSource: true
  }
} finally {
  stable.dispose()
}
const insertion = createLocalInsertionLayout({
  addedNodeKeys: ['b', 'c'],
  iterations: 1
})
try {
  const result = await insertion.run(snapshot, {
    geometry: {
      units: 'world',
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: snapshot.nodes.map(({ id, key }) => ({
        id,
        key,
        size: { width: 20, height: 20 },
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      })),
      labels: []
    }
  })
  assert.equal(insertion.getReport().status, 'inserted')
  assert.deepEqual(result.positions.map(({ key }) => key).sort(), ['b', 'c'])
  assert.ok(
    result.positions.every(
      ({ position }) =>
        Number.isFinite(position.x) && Number.isFinite(position.y)
    )
  )
  assert.equal(JSON.stringify(snapshot), original)
} finally {
  insertion.dispose()
}
const diagnosticPositions = [
  { id: 'fixed-api', key: 'fixed-api', position: { x: 0, y: 0 } },
  { id: 'new-service', key: 'new-service', position: { x: 5, y: 0 } }
]
const diagnosticProvenance = {
  graphVersion: 0,
  styleRevision: 0,
  metricsRevision: 0
}
const diagnosticInput = {
  positions: diagnosticPositions,
  baseline: diagnosticPositions,
  hardPinKeys: diagnosticPositions.map(({ key }) => key),
  expectedProvenance: diagnosticProvenance,
  geometry: {
    units: 'world',
    provenance: diagnosticProvenance,
    nodes: diagnosticPositions.map(({ id, key }) => ({
      id,
      key,
      size: { width: 10, height: 10 },
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    })),
    labels: []
  }
}
const diagnosticOriginal = JSON.stringify(diagnosticInput)
const diagnosticReport = diagnoseLayout(diagnosticInput)
assert.equal(diagnosticReport.pins.status, 'satisfied')
assert.equal(diagnosticReport.overlaps.status, 'conflicting')
assert.equal(diagnosticReport.overlaps.area, 50)
assert.equal(diagnosticReport.edgeBody.status, 'unsupported')
assert.equal(
  diagnoseLayout(diagnosticInput, { maxChecks: 0 }).overlaps.status,
  'unknown'
)
assert.equal(JSON.stringify(diagnosticInput), diagnosticOriginal)
const { runCustomLayoutConsumer } = await import('./layout-author-consumer.mjs')
const customLayoutAuthoring = await runCustomLayoutConsumer()
const React = await import('react')
const { renderToString } = await import('react-dom/server')
const { Graph } = await import('@graphspotlight/react')
const forbidden = () => {
  throw new Error('SSR must not mount the graph runtime')
}
const html = renderToString(
  React.createElement(Graph, {
    graph: { nodes: [{ id: 'a' }] },
    ariaLabel: 'Server host',
    rendererFactory: forbidden,
    layout: { name: 'forbidden', run: forbidden }
  })
)
assert.match(html, /role="group"/)
assert.match(html, /aria-label="Server host"/)
assert.ok(!html.includes('<canvas'))
log(
  JSON.stringify({
    resolutions,
    windowReads,
    customLayoutAuthoring,
    stableIncremental,
    checks: [
      'guarded-root-imports',
      'analytics-path',
      'seeded-force',
      'fixed-incremental',
      'stable-incremental-hard-bound-axes-pins-immutable',
      'measured-local-insertion',
      'bounded-layout-diagnostics',
      'immutable-snapshot',
      'installed-custom-layout-authoring',
      'react-server-container'
    ],
    html
  })
)
