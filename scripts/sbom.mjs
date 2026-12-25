// Write a CycloneDX 1.6 bill of materials for one release of the package family.
//
//   node scripts/sbom.mjs <directory with the 23 tarballs> <revision> <output.json>
//
// The tarballs are the ones from npm or from a release candidate. Third-party
// packages come from the locked install of this checkout, so run it on the
// revision that the release was built from.
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { gt, satisfies } from 'semver'

const repository = 'https://github.com/kwitosse/graphspotlight'

/** `@scope/name` and a version as a package URL, which also identifies the component. */
export const packageUrl = (name, version) =>
  `pkg:npm/${name.replace('@', '%40')}@${version}`

const hash = (integrity) => {
  const [algorithm, digest] = integrity.split('-')
  assert.equal(algorithm, 'sha512', `Unexpected integrity ${integrity}`)
  return [
    { alg: 'SHA-512', content: Buffer.from(digest, 'base64').toString('hex') }
  ]
}

const license = (value) =>
  /\s/.test(value)
    ? [{ expression: value.replace(/^\((.*)\)$/, '$1') }]
    : [{ license: { id: value } }]

/**
 * `family` and `thirdParty` hold `{ manifest, integrity }` entries. Peer
 * dependencies are not components, because the app chooses and installs them.
 */
export function createSbom({ revision, timestamp, family, thirdParty }) {
  assert.match(revision, /^[a-f0-9]{40}$/)
  const versions = new Set(family.map(({ manifest }) => manifest.version))
  assert.equal(versions.size, 1, 'All packages must share one version')
  const [version] = versions
  const known = [...family, ...thirdParty]
  const resolve = (name, range) => {
    const matches = known
      .map(({ manifest }) => manifest)
      .filter((item) => item.name === name && satisfies(item.version, range))
      .sort((a, b) => (gt(a.version, b.version) ? -1 : 1))
    assert.ok(matches.length > 0, `Missing dependency ${name}@${range}`)
    return packageUrl(name, matches[0].version)
  }
  const component = ({ manifest, integrity }, own) => {
    assert.ok(manifest.license, `${manifest.name} has no license`)
    const purl = packageUrl(manifest.name, manifest.version)
    const peers = Object.entries(manifest.peerDependencies ?? {})
    return {
      type: 'library',
      'bom-ref': purl,
      name: manifest.name,
      version: manifest.version,
      ...(manifest.description ? { description: manifest.description } : {}),
      hashes: hash(integrity),
      licenses: license(manifest.license),
      purl,
      ...(own
        ? {
            externalReferences: [
              { type: 'vcs', url: `${repository}/tree/${revision}` }
            ]
          }
        : {}),
      ...(own && peers.length > 0
        ? {
            properties: peers.map(([name, range]) => ({
              name: `graphspotlight:peerDependency:${name}`,
              value: range
            }))
          }
        : {})
    }
  }
  const byName = (a, b) => (a['bom-ref'] < b['bom-ref'] ? -1 : 1)
  const root = `graphspotlight@${version}`
  return {
    $schema: 'http://cyclonedx.org/schema/bom-1.6.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata: {
      timestamp,
      component: {
        type: 'library',
        'bom-ref': root,
        name: 'graphspotlight',
        version,
        description: `All npm packages of GraphSpotlight ${version}`,
        licenses: license('MIT'),
        externalReferences: [
          { type: 'vcs', url: `${repository}/tree/${revision}` }
        ]
      }
    },
    components: [
      ...family.map((item) => component(item, true)),
      ...thirdParty.map((item) => component(item, false))
    ].sort(byName),
    dependencies: [
      {
        ref: root,
        dependsOn: family
          .map(({ manifest }) => packageUrl(manifest.name, version))
          .sort()
      },
      ...known
        .map(({ manifest }) => ({
          ref: packageUrl(manifest.name, manifest.version),
          dependsOn: Object.entries({
            ...manifest.dependencies,
            ...manifest.optionalDependencies
          })
            .map(([name, range]) => resolve(name, range))
            .sort()
        }))
        .sort((a, b) => (a.ref < b.ref ? -1 : 1))
    ]
  }
}

/** Read the name, version and integrity of every tarball in a directory. */
export async function readTarballs(directory) {
  const entries = []
  for (const file of (await readdir(directory)).sort()) {
    if (!file.endsWith('.tgz')) continue
    const archive = path.join(directory, file)
    const read = (name) =>
      execFileSync('tar', ['-xOf', archive, `package/${name}`], {
        encoding: 'utf8'
      })
    const manifest = JSON.parse(read('package.json'))
    if (manifest.name === '@graphspotlight/export-browser')
      assert.deepEqual(
        JSON.parse(read('dist/BUNDLED-MODULES.json')),
        [],
        'export-browser bundles third-party code that the SBOM must list'
      )
    const digest = createHash('sha512')
      .update(await readFile(archive))
      .digest('base64')
    entries.push({ manifest, integrity: `sha512-${digest}` })
  }
  return entries
}

/** Find every installed runtime dependency of the family outside of it. */
export async function readThirdParty(root, family) {
  const names = new Set(family.map(({ manifest }) => manifest.name))
  const lockfile = await readFile(path.join(root, 'pnpm-lock.yaml'), 'utf8')
  const found = new Map()
  const visit = async (from, name) => {
    let directory
    for (let parent = from; ; parent = path.dirname(parent)) {
      try {
        directory = await realpath(path.join(parent, 'node_modules', name))
        break
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
        assert.notEqual(parent, path.dirname(parent), `${name} not installed`)
      }
    }
    const manifest = JSON.parse(
      await readFile(path.join(directory, 'package.json'), 'utf8')
    )
    const id = `${manifest.name}@${manifest.version}`
    if (found.has(id)) return
    const key = id.startsWith('@') ? `'${id}'` : id
    const start = lockfile.indexOf(`\n  ${key}:\n    resolution: {integrity: `)
    assert.notEqual(start, -1, `${id} is not in pnpm-lock.yaml`)
    const integrity = /integrity: ([^,}]+)/.exec(lockfile.slice(start))[1]
    found.set(id, { manifest, integrity })
    for (const dependency of Object.keys(manifest.dependencies ?? {}))
      await visit(directory, dependency)
  }
  for (const { manifest } of family)
    for (const name of Object.keys(manifest.dependencies ?? {}))
      if (!names.has(name))
        await visit(
          path.join(root, 'packages', manifest.name.split('/')[1]),
          name
        )
  return [...found.values()]
}

/** The SBOM of a release, dated by the commit that it was built from. */
export async function sbomForTarballs(root, tarballs, revision) {
  const family = await readTarballs(tarballs)
  return createSbom({
    revision,
    timestamp: new Date(
      execFileSync('git', ['show', '-s', '--format=%cI', revision], {
        cwd: root,
        encoding: 'utf8'
      }).trim()
    ).toISOString(),
    family,
    thirdParty: await readThirdParty(root, family)
  })
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [tarballs, revision, output] = process.argv.slice(2)
  assert.ok(
    tarballs && revision && output,
    'Usage: node scripts/sbom.mjs <tarballs> <revision> <output.json>'
  )
  const root = fileURLToPath(new URL('..', import.meta.url))
  const sbom = await sbomForTarballs(root, path.resolve(tarballs), revision)
  await writeFile(output, `${JSON.stringify(sbom, null, 2)}\n`)
  process.stdout.write(`${sbom.components.length} components: ${output}\n`)
}
