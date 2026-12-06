import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import {
  attemptLocalReplacement,
  createConstraintFrame
} from './build/recipe.js'

for (const name of [
  '@graphspotlight/core',
  '@graphspotlight/engine',
  '@graphspotlight/layouts'
]) {
  const installed = realpathSync(fileURLToPath(import.meta.resolve(name)))
  assert.ok(installed.startsWith(path.resolve('node_modules') + path.sep))
}

const initial = await createConstraintFrame()
const before = globalThis.structuredClone(initial)
const placement = await attemptLocalReplacement(initial, 'placement-conflict')
const routing = await attemptLocalReplacement(initial, 'routing-conflict')
assert.deepEqual(placement, {
  status: 'conflict',
  frame: initial,
  stage: 'positions',
  reason: 'region-too-small'
})
assert.deepEqual(routing, {
  status: 'conflict',
  frame: initial,
  stage: 'routing',
  reason: 'no-path',
  edgeId: 'cross-group'
})
for (const refusal of [placement, routing]) {
  assert.equal(refusal.frame, initial)
  assert.equal(refusal.frame.routes, initial.routes)
  assert.equal(refusal.frame.snapshot, initial.snapshot)
}
assert.deepEqual(initial, before)

const accepted = await attemptLocalReplacement(initial)
assert.equal(accepted.status, 'applied')
assert.deepEqual(
  accepted,
  await attemptLocalReplacement(await createConstraintFrame())
)
assert.deepEqual(initial, before)

const report = (frame) => ({
  positions: Object.fromEntries(
    frame.snapshot.nodes.map(({ id, position }) => [id, position])
  ),
  routes: frame.routes
})
const initialReport = report(initial)
const acceptedReport = report(accepted.frame)
for (const id of ['west-terminal', 'east-terminal', 'fixed-guard'])
  assert.deepEqual(acceptedReport.positions[id], initialReport.positions[id])
assert.equal(Object.hasOwn(acceptedReport.positions, 'retiring'), false)
assert.deepEqual(
  acceptedReport.positions.incoming,
  initialReport.positions.retiring
)
assert.deepEqual(
  initialReport.routes.map(({ id }) => id),
  ['cross-group', 'retiring-link']
)
assert.deepEqual(
  acceptedReport.routes.map(({ id }) => id),
  ['cross-group', 'incoming-link']
)
assert.notDeepEqual(
  initialReport.routes[0].points,
  acceptedReport.routes[0].points
)

process.stdout.write(
  JSON.stringify({
    initial: initialReport,
    accepted: acceptedReport,
    rejectedPlacement: { stage: placement.stage, reason: placement.reason },
    rejectedRouting: {
      stage: routing.stage,
      reason: routing.reason,
      edgeId: routing.edgeId
    },
    retainedPublishedFrame: true
  }) + '\n'
)
