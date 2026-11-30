import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { posix } from 'node:path'
import { prerelease, valid } from 'semver'

/** Parse `release:candidate` arguments without reading the environment. */
export function parseCandidateArgs(argv) {
  const options = {
    outDir: undefined,
    expect: undefined,
    ref: 'HEAD',
    consumer: true,
    allowDirty: false
  }
  const rest = [...argv]
  while (rest.length > 0) {
    const arg = rest.shift()
    if (arg === '--') continue
    if (arg === '--expect' || arg === '--ref') {
      const value = rest.shift()
      assert.ok(value && !value.startsWith('--'), `${arg} requires a value`)
      options[arg.slice(2)] = value
    } else if (arg === '--skip-consumer') options.consumer = false
    else if (arg === '--allow-dirty') options.allowDirty = true
    else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}`)
    else {
      assert.equal(options.outDir, undefined, 'Only one output directory')
      options.outDir = arg
    }
  }
  if (options.expect !== undefined)
    assert.ok(valid(options.expect), `--expect ${options.expect} is not SemVer`)
  return options
}

/**
 * Verify the versioned (pre-pack) workspace manifests: the fixed family moved
 * together from its initial version to a prerelease on the configured tag.
 */
export function checkVersionedFamily({ family, pre, expected }) {
  const { version } = family
  assert.ok(
    prerelease(version)?.[0] === pre?.tag,
    `Candidate ${version} must be a "${pre?.tag}" prerelease; refusing a stable version`
  )
  if (expected !== undefined)
    assert.equal(version, expected, `Expected candidate ${expected}`)
  for (const [name, initial] of Object.entries(pre.initialVersions ?? {}))
    assert.notEqual(initial, version, `${name} was not versioned`)
  return version
}

/**
 * Verify packed manifests: every family member is present exactly once, carries
 * the candidate version and pins internal dependencies to that exact version.
 */
export function checkPackedCandidate(packedManifests, { version, names }) {
  const seen = new Set()
  for (const manifest of packedManifests) {
    assert.ok(names.includes(manifest.name), `Unexpected ${manifest.name}`)
    assert.ok(!seen.has(manifest.name), `Duplicate tarball ${manifest.name}`)
    seen.add(manifest.name)
    assert.equal(manifest.version, version, `${manifest.name}: wrong version`)
    assert.notEqual(manifest.private, true, `${manifest.name}: private`)
    for (const kind of [
      'dependencies',
      'peerDependencies',
      'optionalDependencies'
    ]) {
      for (const [name, range] of Object.entries(manifest[kind] ?? {})) {
        assert.ok(
          !String(range).startsWith('workspace:'),
          `${manifest.name}: unresolved ${kind} ${name}@${range}`
        )
        if (name.startsWith('@graphspotlight/'))
          assert.equal(
            range,
            version,
            `${manifest.name}: ${kind} ${name} must pin the family version`
          )
      }
    }
  }
  const missing = names.filter((name) => !seen.has(name))
  assert.deepEqual(missing, [], `Missing tarballs: ${missing.join(', ')}`)
}

export const baseCandidateReadmePackages = Object.freeze([
  'core',
  'engine',
  'interactions',
  'layouts',
  'react',
  'renderer'
])

/** Rewrite repository links for a README that will be read outside the checkout. */
export function renderCandidateReadme(
  readme,
  { packageFolder, version, revision, resolveSourceKind }
) {
  const repository = 'https://github.com/kwitosse/graphspotlight'
  assert.match(revision, /^[a-f0-9]{40}$/)
  assert.ok(valid(version), 'The package README needs a SemVer version.')
  assert.ok(baseCandidateReadmePackages.includes(packageFolder))
  assert.match(readme, /^# [^\n]+\n/)
  return readme
    .replace(/\]\(([^)\s]+)\)/g, (match, target) => {
      const prefix = ['blob', 'tree']
        .map((kind) => `${repository}/${kind}/main/`)
        .find((candidate) => target.startsWith(candidate))
      if (!prefix && !target.startsWith('../')) return match
      const hash = target.indexOf('#')
      const pathname = hash === -1 ? target : target.slice(0, hash)
      const fragment = hash === -1 ? '' : target.slice(hash)
      const sourcePath = prefix
        ? pathname.slice(prefix.length)
        : posix.normalize(posix.join('packages', packageFolder, pathname))
      assert.ok(
        sourcePath &&
          !sourcePath.startsWith('../') &&
          !posix.isAbsolute(sourcePath),
        `${packageFolder} README links outside the source tree: ${target}`
      )
      const kind = resolveSourceKind(sourcePath)
      assert.ok(
        kind === 'blob' || kind === 'tree',
        `${packageFolder} README: missing ${sourcePath}`
      )
      return `](${repository}/${kind}/${revision}/${sourcePath}${fragment})`
    })
    .replace(
      /^# [^\n]+\n/,
      (title) =>
        `${title}\nPackage version: \`${version}\`. Source revision: [\`${revision}\`](${repository}/tree/${revision}).\n`
    )
}

/** Require a successful install report for every output tarball's exact bytes. */
export function checkArtifactEvidence(packages, artifacts) {
  const checked = artifacts.filter(({ name }) =>
    name.startsWith('@graphspotlight/')
  )
  const byName = new Map(checked.map((artifact) => [artifact.name, artifact]))
  assert.equal(byName.size, checked.length, 'Duplicate checked SDK artifact')
  for (const { name, version, sha256 } of packages) {
    const artifact = byName.get(name)
    assert.ok(artifact, `Missing checked artifact: ${name}`)
    assert.equal(
      artifact.version,
      version,
      `${name}: checked artifact version mismatch`
    )
    assert.equal(
      artifact.sha256,
      sha256,
      `${name}: checked artifact SHA-256 mismatch`
    )
    byName.delete(name)
  }
  assert.equal(
    byName.size,
    0,
    `Unexpected checked artifacts: ${[...byName.keys()].join(', ')}`
  )
}

/** Order packages so every internal dependency is published before its dependents. */
export function publishOrder(manifests) {
  const byName = new Map(manifests.map((item) => [item.name, item]))
  const order = []
  const state = new Map()
  const visit = (name, trail) => {
    if (state.get(name) === 'done') return
    assert.notEqual(
      state.get(name),
      'visiting',
      `Dependency cycle: ${[...trail, name].join(' -> ')}`
    )
    state.set(name, 'visiting')
    const manifest = byName.get(name)
    for (const kind of [
      'dependencies',
      'peerDependencies',
      'optionalDependencies'
    ])
      for (const dependency of Object.keys(manifest[kind] ?? {}).sort())
        if (byName.has(dependency)) visit(dependency, [...trail, name])
    state.set(name, 'done')
    order.push(name)
  }
  for (const name of [...byName.keys()].sort()) visit(name, [])
  return order
}

/** JSON with recursively sorted object keys, so key order cannot change a digest. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`
  return JSON.stringify(value)
}

/**
 * Digest of a tarball's contents independent of archive metadata and of the
 * dependency key order that `pnpm pack` does not keep stable between runs.
 * `files` maps archive paths to their bytes.
 */
export function contentDigest(files, createHash) {
  const hash = createHash('sha256')
  for (const name of [...files.keys()].sort()) {
    const bytes =
      name === 'package/package.json'
        ? Buffer.from(canonicalJson(JSON.parse(files.get(name).toString())))
        : files.get(name)
    hash.update(`${name}\0${bytes.length}\0`)
    hash.update(bytes)
  }
  return hash.digest('hex')
}
