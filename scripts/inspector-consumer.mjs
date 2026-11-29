import assert from 'node:assert/strict'
import { log } from 'node:console'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { createInspectorFixture } from './inspector-build/fixture.js'
import { exportInspector } from './inspector-build/inspector.js'

for (const name of [
  '@graphspotlight/core',
  '@graphspotlight/engine',
  '@graphspotlight/layouts',
  '@graphspotlight/renderer'
])
  assert.ok(
    realpathSync(fileURLToPath(import.meta.resolve(name))).startsWith(
      `${process.cwd()}/node_modules/`
    )
  )
const marker = 'PRIVATE-INSTALLED-INSPECTOR-SENTINEL'
const fixture = createInspectorFixture()
try {
  fixture.engine.store.updateNodeData('plain', { credentialToken: marker })
  fixture.inspector.enable()
  assert.equal(fixture.filter(), true)
  assert.equal(fixture.fill(), true)
  const calls = { ...fixture.calls }
  const version = fixture.engine.getDiagnostics().source.version
  const packet = exportInspector(fixture.inspector)
  assert.equal(packet.source.nodes, 3)
  assert.equal(packet.view.nodes, 2)
  assert.equal(packet.filter.validity, 'current')
  assert.equal(packet.filter.evidence.decision, false)
  assert.deepEqual(packet.fill.evidence.contributions, ['blue', 'amber'])
  const text = JSON.stringify(packet)
  assert.ok(!text.includes(marker))
  assert.ok(!text.includes('credentialToken'))
  assert.ok(!Object.hasOwn(packet, 'graph'))
  exportInspector(fixture.inspector)
  fixture.inspector.read()
  assert.deepEqual(fixture.calls, calls)
  assert.equal(fixture.engine.getDiagnostics().source.version, version)
  const run = await fixture.layout('cancelled')
  assert.ok(
    fixture.inspector
      .read()
      .terminals.some(
        (row) =>
          row.run === run &&
          row.correlated &&
          row.status === 'cancelled' &&
          row.reason === 'cancelled'
      )
  )
  const pending = fixture.pending()
  fixture.inspector.dispose()
  assert.equal(fixture.engine.getDiagnostics().runtime.activeLayouts, 1)
  assert.equal(exportInspector(fixture.inspector).scalarFreshness, 'historical')
  pending.resolve()
  assert.equal(await pending.settled, 'resolved')
} finally {
  fixture.inspector.dispose()
  fixture.engine.destroy()
}
const destroyed = createInspectorFixture()
try {
  destroyed.inspector.enable()
  await destroyed.layout('destroyed')
  const packet = exportInspector(destroyed.inspector)
  assert.equal(packet.runtime.destroyed, true)
  assert.equal(packet.source, null)
  assert.equal(packet.view, null)
  assert.ok(packet.layouts.some((row) => row.reason === 'destroyed'))
} finally {
  destroyed.inspector.dispose()
  destroyed.engine.destroy()
}
log(
  JSON.stringify({
    status: 'passed',
    installedResolution: true,
    filterAndFillEvidence: true,
    noCallbacksOrSourceChangesOnRead: true,
    privateDataExcluded: true,
    actualCancelledTerminal: true,
    inspectorDisposeDoesNotCancelEngine: true,
    destroySafeRead: true
  })
)
