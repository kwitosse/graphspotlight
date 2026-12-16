import assert from 'node:assert/strict'
import { satisfies } from 'semver'
import { mitLicense, packageMetadata } from './package-metadata.mjs'

export function validateArtifactVersions(manifests) {
  const versions = new Map(manifests.map((item) => [item.name, item.version]))
  const checks = []
  for (const manifest of manifests) {
    for (const kind of ['dependencies', 'peerDependencies']) {
      for (const [name, range] of Object.entries(manifest[kind] ?? {})) {
        const version = versions.get(name)
        if (
          version === undefined &&
          kind === 'peerDependencies' &&
          manifest.peerDependenciesMeta?.[name]?.optional
        )
          continue
        assert.ok(
          version !== undefined && satisfies(version, range),
          `${manifest.name}: ${kind} ${name}@${range} incompatible with packed ${version ?? 'missing'}`
        )
        checks.push({ owner: manifest.name, kind, name, range, version })
      }
    }
  }
  return checks
}

export function inspectGraphoraArtifact(packed, files, readPackedFile) {
  const bins =
    typeof packed.bin === 'string'
      ? [packed.bin]
      : Object.values(packed.bin ?? {})
  for (const target of bins)
    assert.ok(
      typeof target === 'string' &&
        files.has(`package/${target.replace(/^\.\//, '')}`),
      `${packed.name}: missing executable`
    )
  for (const target of [packed.main, packed.types]) {
    assert.equal(typeof target, 'string', `${packed.name}: missing entrypoint`)
    assert.ok(
      files.has(`package/${target.replace(/^\.\//, '')}`),
      `${packed.name}: missing ${target}`
    )
  }
  assert.equal(packed.exports?.['.']?.import, packed.main)
  assert.equal(packed.exports?.['.']?.types, packed.types)
  assert.ok(
    !JSON.stringify(packed.dependencies ?? {}).includes('workspace:'),
    `${packed.name}: unresolved workspace dependency`
  )
  assert.ok(
    ![...files].some((name) => name.startsWith('package/src/')),
    `${packed.name}: source shipped unexpectedly`
  )
  const folder = packed.name.replace(/^@graphspotlight\//, '')
  for (const [key, value] of Object.entries(packageMetadata(folder)))
    assert.deepEqual(packed[key], value, `${packed.name}: invalid ${key}`)
  assert.ok(files.has('package/LICENSE'), `${packed.name}: missing LICENSE`)
  assert.equal(
    typeof readPackedFile,
    'function',
    'Packed license bytes must be inspected'
  )
  assert.equal(
    readPackedFile('package/LICENSE'),
    mitLicense,
    `${packed.name}: divergent MIT license`
  )
  for (const name of packed.files ?? [])
    if (/license|notice/i.test(name))
      assert.ok(files.has(`package/${name}`), `${packed.name}: missing ${name}`)
  if (folder === 'angular' || folder === 'svelte')
    assert.ok(
      files.has('package/README.md'),
      `${packed.name}: missing README.md`
    )
}
