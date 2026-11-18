import assert from 'node:assert/strict'
import process from 'node:process'
import { log } from 'node:console'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Every invocation is a fresh Node process, before any Graphora import.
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
      throw new Error(`Unexpected browser access: ${name}`)
    }
  })
  assert.throws(() => globalThis[name], /Unexpected browser access/)
}
const names = process.argv[2]
  ? [process.argv[2]]
  : JSON.parse(process.env.GRAPHORA_CONSUMER_PACKAGES)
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
    JSON.stringify({ resolutions, mode: 'fresh-guarded-import', windowReads })
  )
  process.exit(0)
}
const { createGraphStore } = await import('@graphora/core')
const { shortestPath } = await import('@graphora/analytics')
const { createForceLayout, IncrementalLayout, createLocalInsertionLayout } =
  await import('@graphora/layouts')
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
const { runCustomLayoutConsumer } = await import('./layout-author-consumer.mjs')
const customLayoutAuthoring = await runCustomLayoutConsumer()
const React = await import('react')
const { renderToString } = await import('react-dom/server')
const { Graph } = await import('@graphora/react')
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
assert.match(html, /role="img"/)
assert.match(html, /aria-label="Server host"/)
assert.ok(!html.includes('<canvas'))
log(
  JSON.stringify({
    resolutions,
    windowReads,
    customLayoutAuthoring,
    checks: [
      'guarded-root-imports',
      'analytics-path',
      'seeded-force',
      'fixed-incremental',
      'measured-local-insertion',
      'immutable-snapshot',
      'installed-custom-layout-authoring',
      'react-server-container'
    ],
    html
  })
)
