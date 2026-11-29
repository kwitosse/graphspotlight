import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createStableHierarchyLayout,
  captureHierarchyBaseline,
  DagConstraintError
} from '@graphspotlight/layouts'

const resolutions = [
  '@graphspotlight/core',
  '@graphspotlight/layouts',
  '@graphspotlight/engine'
].map((name) => {
  const resolved = realpathSync(fileURLToPath(import.meta.resolve(name)))
  assert.ok(resolved.startsWith(`${process.cwd()}/node_modules/`), resolved)
  assert.ok(!resolved.includes('/packages/'), resolved)
  return { name, resolved }
})
const edges = [
  { id: 'rz', source: 'root', target: 'z', directed: true },
  { id: 'rb', source: 'root', target: 'b', directed: true },
  { id: 'bl', source: 'b', target: 'leaf', directed: true }
]
const store = createGraphStore({
  nodes: ['root', 'z', 'b', 'leaf', 'other'].map((id) => ({ id })),
  edges
})
const source = store.snapshot()
const first = createStableHierarchyLayout({
  constraints: {
    layers: [
      { nodeId: 'z', layer: 1 },
      { nodeId: 'b', layer: 1 }
    ],
    order: [{ before: 'z', after: 'b' }]
  }
})
const firstResult = first.run(source)
const baseline = captureHierarchyBaseline(source, first.getDiagnostics())
assert.ok(Object.isFrozen(baseline.nodes[0]))
const sourceJson = JSON.stringify(source)
const oldPositions = new Map(
  firstResult.positions.map((n) => [n.id, n.position])
)
const siblingEngine = createGraphEngine({
  graph: {
    nodes: ['root', 'z', 'b', 'leaf', 'other', 'a'].map((id) => ({
      id,
      ...(oldPositions.has(id) ? { position: oldPositions.get(id) } : {})
    })),
    edges: [...edges, { id: 'ra', source: 'root', target: 'a', directed: true }]
  }
})
let row, appliedNodeCount
try {
  siblingEngine.updateNodeMeasurements(
    siblingEngine.snapshot().nodes.map((n, i) => ({
      id: n.id,
      width: 45 + i * 19,
      height: 23 + i * 11
    }))
  )
  const geometry = siblingEngine.createLayoutGeometry({
    padding: { left: 3, right: 9, top: 5, bottom: 13 }
  })
  siblingEngine.setLayoutGeometry(geometry)
  const viewport = siblingEngine.getViewport()
  const next = createStableHierarchyLayout({
    baseline,
    rankPolicy: 'exact',
    direction: 'LR'
  })
  const application = await siblingEngine.startLayout(next, {
    fitToView: false
  }).finished
  appliedNodeCount = application.appliedNodeCount
  assert.equal(appliedNodeCount, 6)
  assert.deepEqual(siblingEngine.getViewport(), viewport)
  row = next.getDiagnostics().ranks.find((r) => r.layer === 1).nodeKeys
  assert.deepEqual(row, ['z', 'b', 'a'])
  const ranks = new Map(
    next
      .getDiagnostics()
      .ranks.flatMap((r) => r.nodeKeys.map((key) => [key, r.layer]))
  )
  for (const old of baseline.nodes) assert.equal(ranks.get(old.key), old.layer)
  assert.equal(
    application.result.provenance.styleRevision,
    geometry.provenance.styleRevision
  )
} finally {
  siblingEngine.destroy()
}
const conflictEngine = createGraphEngine({
  graph: {
    nodes: ['root', 'z', 'b', 'leaf', 'other', 'stage'].map((id) => ({
      id,
      ...(oldPositions.has(id) ? { position: oldPositions.get(id) } : {})
    })),
    edges: [
      edges[0],
      edges[2],
      { id: 'rs', source: 'root', target: 'stage', directed: true },
      { id: 'sb', source: 'stage', target: 'b', directed: true }
    ]
  }
})
let conflictKind
try {
  const before = JSON.stringify(conflictEngine.snapshot())
  const viewport = conflictEngine.getViewport()
  await assert.rejects(
    conflictEngine.startLayout(
      createStableHierarchyLayout({ baseline, rankPolicy: 'exact' }),
      { fitToView: false }
    ).finished,
    (error) => {
      assert.ok(error instanceof DagConstraintError)
      assert.equal(error.kind, 'conflict')
      conflictKind = error.kind
      return true
    }
  )
  assert.equal(JSON.stringify(conflictEngine.snapshot()), before)
  assert.deepEqual(conflictEngine.getViewport(), viewport)
} finally {
  conflictEngine.destroy()
}
assert.equal(JSON.stringify(source), sourceJson)
process.stdout.write(
  JSON.stringify({
    status: 'passed',
    resolutions,
    appliedNodeCount,
    row,
    conflictKind,
    conflictSnapshotUnchanged: true,
    baselineSourceUnchanged: true,
    cameraUnchanged: true,
    measuredInsertion: true
  }) + '\n'
)
