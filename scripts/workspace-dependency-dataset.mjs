/** Deterministic, revision-pinned projection of Graphora's own MIT manifests. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import console from 'node:console'

const root = fileURLToPath(new URL('../../', import.meta.url))
const revision = '6ffcd3bc64a404146ceac11e3bd5813ac03b89c6'
const output = new URL(
  '../examples/react/explorer/src/workspace-dependencies.json',
  import.meta.url
)
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' })
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const read = (path) => git('show', `${revision}:${path}`)
const paths = git(
  'ls-tree',
  '-r',
  '--name-only',
  revision,
  'graph-library/packages'
)
  .trim()
  .split('\n')
  .filter((path) => /^graph-library\/packages\/[^/]+\/package.json$/.test(path))
  .sort()
const packages = paths.map((path) => {
  const source = read(path)
  const manifest = JSON.parse(source)
  return { manifest, path, sha256: sha256(source) }
})
const names = new Set(packages.map(({ manifest }) => manifest.name))
const sections = ['dependencies', 'peerDependencies', 'optionalDependencies']
const licensePath = 'graph-library/LICENSE'
const license = read(licensePath)
const dataset = {
  provenance: {
    repository: 'https://github.com/kwitosse/graph-tool-research',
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
  dataset.packages.length !== 14 ||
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
      'Dataset differs from pinned Git manifests; regenerate and review'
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
