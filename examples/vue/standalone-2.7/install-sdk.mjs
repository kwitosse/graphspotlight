import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const [directory] = process.argv.slice(2)
assert.ok(directory, 'Usage: node install-sdk.mjs <SDK tarball directory>')
const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
assert.equal(
  manifest.name,
  'graphspotlight-vue27-core-canvas',
  'Run this command in the copied example.'
)
const required = new Set(
  [
    'analytics',
    'core',
    'engine',
    'interactions',
    'layouts',
    'renderer',
    'layer-minimap'
  ].map((name) => '@graphspotlight/' + name)
)
const files = new Map()
for (const filename of readdirSync(directory)) {
  if (!filename.startsWith('graphspotlight-') || !filename.endsWith('.tgz'))
    continue
  const archive = path.resolve(directory, filename)
  const packed = JSON.parse(
    execFileSync('tar', ['-xOf', archive, 'package/package.json'], {
      encoding: 'utf8'
    })
  )
  if (!required.has(packed.name)) continue
  assert.ok(!files.has(packed.name), 'Multiple tarballs for ' + packed.name)
  files.set(packed.name, { archive, packed })
}
assert.deepEqual(
  [...required].filter((name) => !files.has(name)),
  [],
  'Missing SDK tarballs'
)
const version = files.get('@graphspotlight/core').packed.version
manifest.overrides ??= {}
for (const [name, { archive, packed }] of files) {
  assert.equal(packed.version, version, 'Mixed SDK versions')
  for (const [dependency, range] of Object.entries(packed.dependencies ?? {})) {
    if (!dependency.startsWith('@graphspotlight/')) continue
    assert.ok(files.has(dependency), 'Missing SDK dependency ' + dependency)
    assert.equal(range, version, 'Unpinned SDK dependency ' + dependency)
  }
  const relative = path
    .relative(process.cwd(), archive)
    .split(path.sep)
    .join('/')
  manifest.dependencies[name] = 'file:' + relative
  manifest.overrides[name] = '$' + name
}
writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\n')
