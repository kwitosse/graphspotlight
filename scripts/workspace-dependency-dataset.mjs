/** Deterministic, content-hashed projection of GraphSpotlight's own MIT manifests. */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { URL } from 'node:url'
import process from 'node:process'
import console from 'node:console'

const root = new URL('../', import.meta.url)
const output = new URL(
  '../examples/react/explorer/src/workspace-dependencies.json',
  import.meta.url
)
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const read = (path) => readFileSync(new URL(path, root), 'utf8')
const paths = readdirSync(new URL('packages/', root), { withFileTypes: true })
  .filter((item) => item.isDirectory())
  .map((item) => `packages/${item.name}/package.json`)
  .sort()
const packages = paths.map((path) => {
  const source = read(path)
  const manifest = JSON.parse(source)
  return { manifest, path, sha256: sha256(source) }
})
const names = new Set(packages.map(({ manifest }) => manifest.name))
const sections = ['dependencies', 'peerDependencies', 'optionalDependencies']
const licensePath = 'LICENSE'
const license = read(licensePath)
const revision = `sha256:${sha256(JSON.stringify([sha256(license), ...packages.map((item) => [item.path, item.sha256])]))}`
const dataset = {
  provenance: {
    repository: 'https://github.com/kwitosse/graphspotlight',
    revision,
    license: 'MIT',
    licensePath,
    licenseSha256: sha256(license),
    licenseNotice: license,
    scope:
      'Internal workspace dependencies, peerDependencies and optionalDependencies only; excludes external and development dependencies. Declared ranges, not installed resolutions.',
    access:
      'Private source repository; unpublished SDK preview. Not customer or production usage evidence.'
  },
  packages: packages.map(({ manifest, path, sha256 }) => ({
    name: manifest.name,
    version: manifest.version,
    license: manifest.license,
    description: manifest.description,
    manifestPath: path,
    manifestSha256: sha256
  })),
  dependencies: packages
    .flatMap(({ manifest, path }) =>
      sections.flatMap((section) =>
        Object.entries(manifest[section] ?? {})
          .filter(([name]) => names.has(name))
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([target, range]) => ({
            source: manifest.name,
            target,
            section,
            range,
            manifestPath: path
          }))
      )
    )
    .sort((a, b) =>
      `${a.source}/${a.section}/${a.target}`.localeCompare(
        `${b.source}/${b.section}/${b.target}`
      )
    )
}
if (
  dataset.packages.length === 0 ||
  dataset.packages.some((item) => item.license !== 'MIT')
) {
  throw new Error(
    'Unexpected source package count or license; review provenance contract'
  )
}
const serialized = JSON.stringify(dataset, null, 2) + '\n'
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== serialized)
    throw new Error(
      'Dataset differs from checked-in manifests; regenerate and review'
    )
  console.log(
    `Verified ${dataset.packages.length} packages and ${dataset.dependencies.length} manifest dependencies at ${revision}`
  )
} else {
  writeFileSync(output, serialized)
  console.log(
    `Generated ${dataset.packages.length} packages and ${dataset.dependencies.length} dependencies`
  )
}
