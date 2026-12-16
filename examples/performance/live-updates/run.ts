import assert from 'node:assert/strict'
import { createGraphStore, snapshotToRawGraph } from '@graphspotlight/core'

import {
  LiveUpdateBuffer,
  type LinkData,
  type StationData,
  type SnapshotRequest,
  type LiveSnapshot
} from './buffer.js'
import { createLiveFixture, liveFixtureProfile } from './fixture.js'

const fixture = createLiveFixture()
const store = createGraphStore<StationData, LinkData>()
let now = 0
const capacity = 40
const eventsPerStep = 12
const buffer = new LiveUpdateBuffer(store, {
  capacity,
  eventsPerStep,
  maxSnapshotAttempts: 3,
  snapshotTimeoutMs: 96,
  retryDelayMs: 16,
  now: () => now
})

const bootstrap = buffer.step()
assert.equal(bootstrap.type, 'request-snapshot')
assert.ok(buffer.acceptSnapshot(bootstrap.request, fixture.snapshot()))

let response:
  | { request: SnapshotRequest; snapshot: LiveSnapshot; deliverAt: number }
  | undefined
let batches = 0
let maxRecoveryMs = 0
const snapshotDelayMs = 32
const activeTicks = 19

for (let tick = 0; tick < activeTicks + 20; tick++) {
  now += liveFixtureProfile.tickMs
  if (tick < activeTicks)
    for (const event of fixture.nextTick()) buffer.receive(event)

  if (response && now >= response.deliverAt) {
    buffer.acceptSnapshot(response.request, response.snapshot)
    response = undefined
  }
  const step = buffer.step()
  if (step.type === 'request-snapshot')
    response = {
      request: step.request,
      snapshot: fixture.snapshot(),
      deliverAt: now + snapshotDelayMs
    }
  if (step.type === 'batch') batches++
  const status = buffer.status()
  if (status.lastRecovery)
    maxRecoveryMs = Math.max(maxRecoveryMs, status.lastRecovery.durationMs)
  if (tick >= activeTicks && status.phase === 'current') break
}

const expected = fixture.snapshot()
const status = buffer.status()
assert.equal(status.phase, 'current', JSON.stringify(status))
assert.equal(status.appliedThrough, expected.cursor)
assert.ok(status.overflows > 0 && status.coalescedEvents > 0)

const expectedStore = createGraphStore(expected.graph)
const canonical = (graph: ReturnType<typeof snapshotToRawGraph>) => {
  const byId = (
    left: { id?: string | number },
    right: { id?: string | number }
  ) => String(left.id).localeCompare(String(right.id))
  return { nodes: graph.nodes.sort(byId), edges: graph.edges?.sort(byId) }
}
assert.deepEqual(
  canonical(snapshotToRawGraph(store.snapshot())),
  canonical(snapshotToRawGraph(expectedStore.snapshot()))
)
console.log(
  JSON.stringify(
    {
      fixture: liveFixtureProfile,
      activeTicks,
      snapshotDelayMs,
      eventsPerStep,
      batches,
      maxSimulatedRecoveryMs: maxRecoveryMs,
      matchesSource: true,
      ...status
    },
    null,
    2
  )
)
