import assert from 'node:assert/strict'
import { log } from 'node:console'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import {
  createGraphStore,
  snapshotToRawGraph,
  GraphError
} from '@graphspotlight/core'
import {
  importIndividually,
  importAtomically
} from './typed/migrate-atomic-batch.js'

assert.ok(
  realpathSync(
    fileURLToPath(import.meta.resolve('@graphspotlight/core'))
  ).startsWith(`${process.cwd()}/node_modules/`)
)
const seed = { nodes: [{ id: 'gateway' }] }
const chunk = {
  nodes: [{ id: 'orders' }, { id: 'payments' }],
  edges: [{ id: 'calls', source: 'gateway', target: 'orders' }]
}
const unchangedInput = JSON.stringify(chunk)
const legacy = createGraphStore(seed)
const atomic = createGraphStore(seed)
const legacyEvents = []
const atomicEvents = []
const offLegacy = legacy.on('graph:changed', (event) =>
  legacyEvents.push(event)
)
const offAtomic = atomic.on('graph:changed', (event) =>
  atomicEvents.push(event)
)
const beforeVersion = atomic.getVersion()
importIndividually(legacy, chunk)
importAtomically(atomic, chunk)
assert.deepEqual(
  snapshotToRawGraph(atomic.snapshot()),
  snapshotToRawGraph(legacy.snapshot())
)
assert.equal(legacyEvents.length, 3)
assert.equal(atomicEvents.length, 1)
assert.equal(atomic.getVersion(), beforeVersion + 1)
assert.equal(JSON.stringify(chunk), unchangedInput)
const committed = atomic.snapshot()
function assertUnchanged() {
  const actual = atomic.snapshot()
  assert.deepEqual(actual, committed)
  assert.equal(actual.nodes, committed.nodes)
  assert.equal(actual.edges, committed.edges)
  assert.equal(actual.version, committed.version)
}
importAtomically(atomic, { nodes: [], edges: [] })
assertUnchanged()
assert.equal(atomicEvents.length, 1)
const invalid = {
  nodes: [{ id: 'partial' }],
  edges: [{ id: 'broken', source: 'partial', target: 'missing' }]
}
assert.throws(() => importAtomically(atomic, invalid), GraphError)
assertUnchanged()
assert.equal(atomicEvents.length, 1)
assert.equal(atomic.getNode('partial'), undefined)
assert.throws(() => importIndividually(legacy, invalid), GraphError)
assert.ok(legacy.getNode('partial'))
assert.equal(legacyEvents.length, 4)
assert.throws(
  () => importAtomically(atomic, { nodes: [{ id: 'orders' }], edges: [] }),
  GraphError
)
assertUnchanged()
assert.equal(atomicEvents.length, 1)
offLegacy()
offAtomic()
log(
  JSON.stringify({
    status: 'passed',
    equivalentSuccessfulGraph: true,
    legacySuccessEvents: 3,
    atomicSuccessEvents: 1,
    invalidAtomicInputRetainsSnapshot: true,
    invalidLegacyInputCommitsPartialNode: true,
    emptyBatchRetainsSnapshot: true,
    duplicateNodeRejected: true,
    inputUnchanged: true
  })
)
