import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const [input, output, ...extra] = process.argv.slice(2)
assert.ok(
  input && output && !extra.length,
  'Usage: stage-react-host-editor.mjs <tarball directory> <new app directory>'
)
const destination = path.resolve(output)
const relative = path.relative(root, destination)
assert.ok(
  relative.startsWith('..' + path.sep),
  'Select an app directory outside the SDK workspace.'
)
const tarballDirectory = path.resolve(input)
const required = new Set(
  [
    'analytics',
    'core',
    'editing',
    'engine',
    'interactions',
    'layouts',
    'react',
    'renderer'
  ].map((folder) => '@graphspotlight/' + folder)
)
const packages = new Map()
for (const candidate of await readdir(tarballDirectory)) {
  if (!candidate.endsWith('.tgz') || !candidate.startsWith('graphspotlight-'))
    continue
  const tarball = path.join(tarballDirectory, candidate)
  const manifest = JSON.parse(
    execFileSync('tar', ['-xOf', tarball, 'package/package.json'], {
      encoding: 'utf8'
    })
  )
  if (!required.has(manifest.name)) continue
  assert.ok(
    !packages.has(manifest.name),
    `Multiple tarballs for ${manifest.name}`
  )
  assert.equal(
    candidate,
    `${manifest.name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`
  )
  packages.set(manifest.name, { manifest, candidate, tarball })
}
assert.deepEqual(
  [...required].filter((name) => !packages.has(name)),
  [],
  'Missing SDK tarballs'
)
const version = packages.get('@graphspotlight/react').manifest.version
for (const { manifest } of packages.values()) {
  assert.equal(
    manifest.version,
    version,
    `Mixed-family version for ${manifest.name}`
  )
  for (const [dependency, range] of Object.entries(
    manifest.dependencies ?? {}
  )) {
    if (!dependency.startsWith('@graphspotlight/')) continue
    assert.ok(
      packages.has(dependency),
      `Missing transitive package ${dependency}`
    )
    assert.equal(range, version, `Unpinned dependency ${dependency}`)
  }
}

const source = path.join(root, 'examples/react/host-editor')
const template = JSON.parse(
  await readFile(path.join(source, 'package.json'), 'utf8')
)
const overrides = {}
await mkdir(destination)
await mkdir(path.join(destination, 'tarballs'))
await mkdir(path.join(destination, 'public'))
for (const name of required) {
  const { candidate, tarball } = packages.get(name)
  await copyFile(tarball, path.join(destination, 'tarballs', candidate))
  template.dependencies[name] = `file:./tarballs/${candidate}`
  overrides[name] = '$' + name
}
for (const filename of [
  'README.md',
  'index.html',
  'main.tsx',
  'context-menu.tsx',
  'keyboard.tsx',
  'renderer.tsx',
  'style.css',
  'tsconfig.json'
])
  await copyFile(path.join(source, filename), path.join(destination, filename))
await copyFile(
  path.join(root, 'LICENSE'),
  path.join(destination, 'public', 'GRAPHSPOTLIGHT-LICENSE.txt')
)
await writeFile(
  path.join(destination, 'package.json'),
  JSON.stringify({ ...template, overrides }, null, 2) + '\n'
)
process.stdout.write(`Staged GraphSpotlight ${version} into ${destination}\n`)
