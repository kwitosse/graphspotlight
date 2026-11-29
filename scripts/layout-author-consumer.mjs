import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createAccessorLaneLayout,
  createMeasuredLaneLayout,
  createAsyncMeasuredLaneLayout
} from './author-build/custom-layouts.js'

// Copied into the existing isolated tarball consumer, never run via source aliases.
const options = {
  lane: (node) => node.data.environment,
  order: (node) => node.data.rolloutOrder,
  fixedNodeKeys: ['ops'],
  rowGap: 20,
  laneGap: 50
}
function host(layout) {
  const engine = createGraphEngine({
    layout,
    graph: {
      nodes: [
        { id: 7, data: { environment: 'prod', rolloutOrder: 2 } },
        { id: '', data: { environment: 'prod', rolloutOrder: 1 } },
        {
          id: 'ops',
          data: { environment: 'stage', rolloutOrder: 0 },
          position: { x: -300, y: 500 }
        }
      ]
    }
  })
  engine.updateNodeMeasurements([
    { id: 7, width: 200, height: 40 },
    { id: '', width: 80, height: 100 },
    { id: 'ops', width: 20, height: 30 }
  ])
  engine.setLayoutGeometry(
    engine.createLayoutGeometry({
      padding: { top: 7, right: 5, bottom: 3, left: 11 }
    })
  )
  return engine
}
function assertAccepted(engine, application, source, viewport) {
  assert.equal(application.appliedNodeCount, 2)
  assert.deepEqual(
    application.result.positions.map((node) => node.id),
    ['', 7]
  )
  assert.deepEqual(application.bounds, {
    minX: -321,
    maxX: 216,
    minY: 0,
    maxY: 518,
    width: 537,
    height: 518
  })
  assert.deepEqual(engine.store.getNode('ops').position, { x: -300, y: 500 })
  assert.deepEqual(engine.store.getNode('').position, { x: 51, y: 57 })
  assert.deepEqual(engine.store.getNode(7).position, { x: 111, y: 157 })
  assert.deepEqual(engine.getViewport(), viewport)
  assert.equal(JSON.stringify(source.snapshot), source.json)
}

export async function runCustomLayoutConsumer() {
  let syncVersion,
    asyncVersion,
    yields = 0
  const sync = host(createMeasuredLaneLayout(options))
  try {
    const snapshot = sync.snapshot(),
      json = JSON.stringify(snapshot),
      viewport = sync.getViewport()
    const preset = createAccessorLaneLayout(options).run(snapshot)
    assert.deepEqual(
      preset.positions.map((node) => node.id),
      ['', 7]
    )
    assert.equal(JSON.stringify(sync.snapshot()), json)
    const application = await sync.runLayout()
    assertAccepted(sync, application, { snapshot, json }, viewport)
    syncVersion = application.appliedVersion
  } finally {
    sync.destroy()
  }

  const async = host(
    createAsyncMeasuredLaneLayout(options, async () => {
      yields++
      await setImmediate()
    })
  )
  try {
    const snapshot = async.snapshot(),
      json = JSON.stringify(snapshot),
      viewport = async.getViewport()
    const pending = async.runLayout()
    assert.equal(
      yields,
      1,
      'Positive control: a real application yield must be pending.'
    )
    assert.equal(JSON.stringify(async.snapshot()), json)
    const application = await pending
    assertAccepted(async, application, { snapshot, json }, viewport)
    asyncVersion = application.appliedVersion
  } finally {
    async.destroy()
  }

  // Explicit app-owned pin invalidation; this does not create a generic Engine pin policy.
  const pins = new globalThis.AbortController()
  let release,
    called = 0
  const held = new Promise((resolve) => {
    release = resolve
  })
  const author = createAsyncMeasuredLaneLayout(options, () => {
    called++
    return held
  })
  const cancelled = host({
    ...author,
    run(snapshot, context) {
      assert.ok(context.signal)
      return author.run(snapshot, {
        ...context,
        signal: globalThis.AbortSignal.any([context.signal, pins.signal])
      })
    }
  })
  try {
    const before = JSON.stringify(cancelled.snapshot()),
      version = cancelled.snapshot().version
    const pending = cancelled.runLayout()
    const failed = assert.rejects(pending, /Custom layout run aborted/)
    assert.equal(called, 1)
    pins.abort()
    release()
    await failed
    assert.equal(JSON.stringify(cancelled.snapshot()), before)
    assert.equal(cancelled.snapshot().version, version)
  } finally {
    release()
    cancelled.destroy()
  }

  return {
    status: 'passed',
    syncVersion,
    asyncVersion,
    asyncYields: yields,
    checks: [
      'public-sync-preset',
      'measured-sync-layout',
      'measured-async-layout',
      'numeric-and-empty-owner-identity',
      'partial-patch-hard-pin',
      'complete-padded-bounds',
      'immutable-source-camera',
      'explicit-app-pin-abort'
    ],
    authorDependencies: [
      'public @graphspotlight/layouts runtime',
      'public @graphspotlight/core types'
    ],
    applicationHost:
      'one explicit engine per sequential workflow; no author-owned engine/store'
  }
}
