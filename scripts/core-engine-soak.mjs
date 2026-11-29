import assert from 'node:assert/strict'
import process from 'node:process'
import { Session } from 'node:inspector'
import { PerformanceObserver, performance } from 'node:perf_hooks'
import { setImmediate, setTimeout } from 'node:timers/promises'
import { writeHeapSnapshot } from 'node:v8'

const root = process.env.GRAPHORA_SOAK_PACKAGES
const core = await import(
  root
    ? import.meta.resolve('@graphspotlight/core')
    : '../packages/core/dist/index.js'
)
const sdk = await import(
  root
    ? import.meta.resolve('@graphspotlight/engine')
    : '../packages/engine/dist/index.js'
)
const { reconcileGraph } = core
const { createGraphEngine, installGraphExtension } = sdk
assert.equal(typeof globalThis.gc, 'function', 'Run with --expose-gc')

const warmup = 5
const measured = 30
const updates = 40
const size = 240
const mode = process.argv[2] ?? 'latency'
assert.ok(['latency', 'allocation', 'retainers'].includes(mode))
const logs = (value) => process.stdout.write(JSON.stringify(value) + '\n')
const session = new Session()
session.connect()
const post = (method, params = {}) =>
  new Promise((resolve, reject) =>
    session.post(method, params, (error, result) =>
      error ? reject(error) : resolve(result)
    )
  )
const pauses = []
const observer = new PerformanceObserver((list) => {
  pauses.push(
    ...list
      .getEntries()
      .map(({ startTime, duration }) => ({ startTime, duration }))
  )
})
observer.observe({ entryTypes: ['gc'] })
const heldHandles = []
const heldEngines = []
const probes = []
const controls = []
let activeResources = 0
let graphEvents = 0

class ExtensionPayload {
  values = Array.from({ length: 4096 }, (_, index) => index)
}

function grouping(base, collapsed) {
  return {
    groups: [
      {
        id: 'group',
        nodeIds: Array.from({ length: size / 2 }, (_, i) => base + i)
      }
    ],
    collapsedGroupIds: collapsed ? ['group'] : []
  }
}

function raw(base, iteration) {
  return {
    nodes: Array.from({ length: size }, (_, index) => ({
      id: base + index,
      label: (index + iteration) % 7 ? 'visible' : 'hidden',
      position: { x: index, y: index % 11 }
    })),
    edges: Array.from({ length: size - 1 }, (_, index) => ({
      id: 'edge-' + (base + index),
      source: base + index,
      target: base + index + 1
    }))
  }
}

function lifecycle(round, collect) {
  const base = round * 10000
  const engine = createGraphEngine({
    graph: raw(base, 0),
    viewGroups: grouping(base, true)
  })
  const source = engine.snapshot()
  const view = engine.viewSnapshot()
  const initialLabel = source.nodes[1].label
  const viewCount = view.nodes.length
  const extension = {
    id: 'subscribe',
    category: 'plugin',
    payload: new ExtensionPayload(),
    activate({ engine, onCleanup }) {
      activeResources++
      onCleanup(
        engine.on('graph:changed', () => {
          graphEvents += Number(this.payload.values[1] === 1)
        })
      )
      onCleanup(() => activeResources--)
    }
  }
  const operations = {
    batch: [],
    reconcile: [],
    filter: [],
    group: [],
    delete: [],
    extension: [],
    destroy: []
  }
  let peakHeapUsed = 0
  const time = (operation, run) => {
    const start = performance.now()
    const outcome = run()
    operations[operation].push(performance.now() - start)
    return outcome
  }
  const handle = installGraphExtension(engine, extension, { enabled: false })
  assert.equal(
    engine.setViewFilters([
      {
        id: 'active',
        kind: 'node-filter',
        predicate: (node) => node.label !== 'hidden'
      }
    ]).ok,
    true
  )
  for (let index = 0; index < updates; index++) {
    const version = engine.snapshot().version
    time('extension', () => handle.enable())
    time('batch', () =>
      engine.store.applyBatch([
        { type: 'add-node', node: { id: 'temporary' } },
        { type: 'update-node-label', id: base + 1, label: 'edited' }
      ])
    )
    const input = raw(base, index)
    time('reconcile', () =>
      reconcileGraph(engine.store, input, { mode: 'upsert' })
    )
    assert.equal(
      time('filter', () =>
        engine.setViewFilterEnabled('active', index % 2 === 0)
      ).ok,
      true
    )
    assert.equal(
      time('group', () => engine.setViewGroups(grouping(base, index % 2 === 0)))
        .ok,
      true
    )
    time('delete', () => engine.store.removeNode('temporary'))
    time('extension', () => handle.disable())
    assert.equal(engine.snapshot().version, version + 3)
    assert.equal(activeResources, 0)
    peakHeapUsed = Math.max(peakHeapUsed, process.memoryUsage().heapUsed)
  }
  time('extension', () => handle.dispose())
  time('destroy', () => engine.destroy())
  time('destroy', () => engine.destroy())
  assert.equal(source.nodes[1].label, initialLabel)
  assert.equal(view.nodes.length, viewCount)
  assert.equal(engine.snapshot().nodes.length, size)
  assert.deepEqual(engine.getDiagnostics().extensions, {
    installed: 0,
    enabled: 0
  })
  assert.equal(engine.getDiagnostics().runtime.activeLayouts, 0)
  assert.equal(activeResources, 0)
  if (collect) {
    // Distinct caller roots: a disposed handle alone and a destroyed engine alone.
    const retainedEngine = createGraphEngine({
      graph: raw(base, 0),
      viewGroups: grouping(base, true)
    })
    retainedEngine.destroy()
    heldHandles.push(handle)
    heldEngines.push(retainedEngine)
    probes.push({
      extension: new WeakRef(extension.payload),
      handleEngine: new WeakRef(engine)
    })
    if (controls.length === 0) controls.push(source, view)
  }
  return { operations, peakHeapUsed }
}

async function collect() {
  await setImmediate()
  globalThis.gc()
  await setImmediate()
  globalThis.gc()
  await setImmediate()
}

logs({
  node: process.version,
  v8: process.versions.v8,
  mode,
  warmup,
  measured,
  updates,
  size,
  minimumRoundMs: 1000
})
for (let round = 0; round < warmup + measured; round++) {
  const warm = round < warmup
  const start = performance.now()
  if (!warm && mode === 'allocation')
    await post('HeapProfiler.startSampling', {
      samplingInterval: 16384,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true
    })
  const result = lifecycle(round, !warm)
  let sampledBytes
  if (!warm && mode === 'allocation') {
    const { profile } = await post('HeapProfiler.stopSampling')
    sampledBytes = profile.samples.reduce((sum, sample) => sum + sample.size, 0)
  }
  const workEnd = performance.now()
  await setTimeout(Math.max(0, 1000 - (workEnd - start)))
  await collect()
  const memory = process.memoryUsage()
  const live = {
    extensions: probes.filter((p) => p.extension.deref()).length,
    enginesViaHandles: probes.filter((p) => p.handleEngine.deref()).length,
    callerHeldEngines: heldEngines.length,
    callerHeldSnapshots: controls.length,
    destroyedGrouping: heldEngines.filter(
      (engine) => engine.viewRuntime.grouping !== undefined
    ).length,
    destroyedMembershipEntries: heldEngines.reduce(
      (sum, engine) => sum + engine.syntheticInteractionMembership.size,
      0
    ),
    activeResources
  }
  logs({
    round,
    warm,
    workMs: workEnd - start,
    ...result,
    sampledBytes,
    memory,
    live,
    graphEvents,
    gc: pauses.splice(0)
  })
}
if (mode === 'retainers') {
  await collect()
  logs({ heapSnapshot: writeHeapSnapshot(process.argv[3]) })
}
observer.disconnect()
session.disconnect()
