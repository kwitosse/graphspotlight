import assert from 'node:assert/strict'
import console from 'node:console'
import { setImmediate } from 'node:timers/promises'
import { createGraphEngine } from '../packages/engine/dist/index.js'
import { createGraphInputController } from '../packages/interactions/dist/index.js'
import { createViewport } from '../packages/renderer/dist/index.js'

if (typeof globalThis.gc !== 'function')
  throw new Error(
    'Run once with node --expose-gc scripts/region-selection-retention-diagnostic.mjs'
  )

function prepare() {
  const renderer = {
    mount() {},
    unmount() {},
    resize() {},
    render() {},
    pick(point) {
      return { type: 'canvas', screenPoint: point, worldPoint: { x: 0, y: 0 } }
    }
  }
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({ width: 400, height: 300 }),
    graph: { nodes: [{ id: 'source', position: { x: 0, y: 0 } }] }
  })
  let proposal
  const controller = createGraphInputController(engine, renderer, {
    policy: { regionSelection: { activation: 'background' } },
    onSelectionChange(_selection, metadata) {
      proposal = metadata
    }
  })
  let owner = { engine, controller }
  controller.pointerDown({ pointerId: 1, point: { x: 50, y: 50 } })
  controller.pointerMove({ pointerId: 1, point: { x: 350, y: 250 } })
  controller.pointerUp({ pointerId: 1, point: { x: 350, y: 250 } })
  assert.equal(proposal?.isCurrent(), true)
  return {
    proposal,
    engine: new WeakRef(engine),
    store: new WeakRef(engine.store),
    snapshot: new WeakRef(engine.snapshot()),
    dispose() {
      const active = owner
      owner = null
      active.controller.dispose()
      active.engine.destroy()
    }
  }
}

async function collect() {
  for (let index = 0; index < 8; index++) {
    await setImmediate()
    globalThis.gc()
  }
  await setImmediate()
}

const probe = prepare()
await collect()
assert.notEqual(
  probe.engine.deref(),
  undefined,
  'Positive control: current proposal owns live engine validity.'
)
assert.equal(probe.proposal.isCurrent(), true)
probe.dispose()
assert.equal(probe.proposal.isCurrent(), false)
await collect()
assert.equal(
  probe.engine.deref(),
  undefined,
  'Retained terminal proposal must release engine.'
)
assert.equal(
  probe.store.deref(),
  undefined,
  'Retained terminal proposal must release source store.'
)
assert.equal(
  probe.snapshot.deref(),
  undefined,
  'Retained terminal proposal must release source snapshot.'
)
assert.equal(probe.proposal.isCurrent(), false)
console.log(
  JSON.stringify({
    currentProposalPositiveControl: true,
    retainedTerminalProposal: true,
    engineCollected: true,
    storeCollected: true,
    snapshotCollected: true
  })
)
