import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import { createRequire } from 'node:module'
import { runSupportReproduction } from './compiled/fixture.js'

for (const name of [
  '@graphspotlight/engine',
  '@graphspotlight/renderer',
  '@graphspotlight/layouts'
]) {
  const resolved = realpathSync(fileURLToPath(import.meta.resolve(name)))
  assert.ok(resolved.startsWith(`${process.cwd()}/node_modules/`))
  assert.ok(!resolved.includes('/packages/'))
}
const metadata = JSON.parse(
  readFileSync(new URL('./metadata.json', import.meta.url), 'utf8')
)
let calls = 0
const forbidden = () => {
  calls++
  throw new Error('Unexpected network or timer operation.')
}
const require = createRequire(import.meta.url)
const restore = []
for (const [target, names] of [
  [
    globalThis,
    [
      'fetch',
      'XMLHttpRequest',
      'WebSocket',
      'Image',
      'setTimeout',
      'setInterval',
      'requestAnimationFrame'
    ]
  ],
  [require('node:http'), ['request', 'get']],
  [require('node:https'), ['request', 'get']],
  [require('node:net'), ['connect', 'createConnection']],
  [require('node:dgram'), ['createSocket']],
  [require('node:dns'), ['lookup', 'resolve']]
]) {
  for (const name of names) {
    const original = Object.getOwnPropertyDescriptor(target, name)
    Object.defineProperty(target, name, {
      configurable: true,
      writable: true,
      value: forbidden
    })
    restore.push(() =>
      original
        ? Object.defineProperty(target, name, original)
        : delete target[name]
    )
  }
}
try {
  const packets = []
  let clocks = 0
  for (const record of [false, true]) {
    const packet = await runSupportReproduction({
      ...metadata,
      runtime: 'node',
      record,
      now: () => {
        clocks++
        return 1
      }
    })
    assert.deepEqual(
      packet.scenarios.map((row) => row.terminal.status),
      ['completed', 'stale', 'superseded', 'cancelled', 'failed']
    )
    assert.equal(packet.diagnostics.entries.length, record ? 12 : 0)
    assert.equal(packet.diagnostics.state.runtime.activeLayouts, 0)
    assert.deepEqual(packet.phases, {
      style: 'style',
      asset: 'asset',
      layout: 'layout',
      unknown: 'unavailable'
    })
    assert.equal(packet.environment.engineVersion, metadata.engineVersion)
    assert.equal(packet.environment.revision, metadata.revision)
    const serialized = JSON.stringify(packet)
    for (const secret of [
      'PRIVATE',
      'credential',
      'password',
      'https://',
      'ruleId',
      'itemId',
      'layoutName',
      'runId',
      'message',
      'stack',
      'cause'
    ])
      assert.ok(!serialized.includes(secret))
    packets.push(packet)
  }
  assert.equal(calls, 0)
  assert.equal(clocks, 0)
  process.stdout.write(JSON.stringify(packets) + '\n')
} finally {
  for (const undo of restore.reverse()) undo()
}
