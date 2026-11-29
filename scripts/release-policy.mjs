import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { valid } from 'semver'

export function checkFixedFamily(manifests) {
  assert.ok(manifests.length > 0, 'Package family must not be empty')
  const names = new Set(manifests.map(({ name }) => name))
  assert.equal(names.size, manifests.length, 'Duplicate package name')
  const version = manifests[0].version
  assert.ok(valid(version), 'Package family requires a valid SemVer version')
  const dependencies = []
  for (const manifest of manifests) {
    assert.match(manifest.name, /^@graphspotlight\//)
    assert.equal(
      manifest.version,
      version,
      `${manifest.name}: fixed family version mismatch`
    )
    for (const kind of [
      'dependencies',
      'peerDependencies',
      'optionalDependencies',
      'devDependencies'
    ]) {
      for (const [name, range] of Object.entries(manifest[kind] ?? {})) {
        if (!name.startsWith('@graphspotlight/')) continue
        assert.ok(
          names.has(name),
          `${manifest.name}: missing family member ${name}`
        )
        assert.equal(
          range,
          'workspace:*',
          `${manifest.name}: ${kind} ${name} must follow the fixed family`
        )
        dependencies.push({ owner: manifest.name, kind, name, range })
      }
    }
  }
  return { version, packages: [...names].sort(), dependencies }
}

export async function checkWorkspaceFamily() {
  const packages = fileURLToPath(new URL('../packages/', import.meta.url))
  const manifests = []
  for (const folder of await readdir(packages, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue
    manifests.push(
      JSON.parse(
        await readFile(`${packages}/${folder.name}/package.json`, 'utf8')
      )
    )
  }
  return checkFixedFamily(manifests)
}
