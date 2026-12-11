import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { posix } from 'node:path'
import { prerelease, valid } from 'semver'
import {
  mitLicense,
  packageRepositoryMetadata,
  repositoryCoordinates,
  repositoryMetadataFields
} from './package-metadata.mjs'

const privateOwner = 'kwitosse'
const forbidden = [
  /(?:^|[^a-z0-9-])graph-tool-research(?:$|[^a-z0-9-])/i,
  new RegExp(
    `(?:^|[^a-z0-9-])${privateOwner}(?:[/:%]|%2f|\\/)+graphspotlight(?:$|[^a-z0-9_.-]|\\.git)`,
    'i'
  ),
  /(?:^|[\s"'\x60/(])(?:(?:docs|site)\/)?compare\//i,
  /(?:^|[\s"'\x60/(])(?:raw-exports|raw-copies|library-exports)(?:[\s"'\x60/)]|$)/i
]

export function checkReleaseBoundary(location, value) {
  const content = typeof value === 'string' ? value : value.toString('utf8')
  for (const candidate of [
    location,
    content,
    content.replaceAll(/%([a-f0-9]{2})/gi, (_, byte) =>
      String.fromCharCode(Number.parseInt(byte, 16))
    )
  ])
    assert.ok(
      !forbidden.some((pattern) => pattern.test(candidate)),
      `Private or excluded release content in ${location}`
    )
}

/** Resolve a destination without credentials, redirects, or a private fallback. */
export async function verifyPublicRepository(
  value,
  revision,
  request = globalThis.fetch
) {
  const { url, slug } = repositoryCoordinates(value)
  checkReleaseBoundary('public repository coordinates', slug)
  assert.match(revision, /^[a-f0-9]{40}$/)
  const api = `https://api.github.com/repos/${slug}`
  async function publicJson(endpoint) {
    const response = await request(endpoint, {
      redirect: 'error',
      headers: { accept: 'application/vnd.github+json' },
      signal: globalThis.AbortSignal.timeout(10_000)
    })
    assert.ok(
      response.ok,
      'The public repository and source revision must be accessible anonymously'
    )
    return response.json()
  }
  const metadata = await publicJson(api)
  assert.ok(
    metadata.private === false &&
      metadata.visibility === 'public' &&
      metadata.full_name?.toLowerCase() === slug.toLowerCase(),
    'The configured repository must be public and match the requested coordinates'
  )
  const commit = await publicJson(`${api}/commits/${revision}`)
  assert.equal(
    commit.sha,
    revision,
    'The exact source revision must exist in the public repository'
  )
  return url
}

/** Independently inspect the files actually shipped, including metadata and MIT. */
export function checkPackedReleaseBoundary(manifest, files, repository) {
  const folder = manifest.name.replace(/^@graphspotlight\//, '')
  assert.equal(manifest.name, `@graphspotlight/${folder}`)
  const metadata = packageRepositoryMetadata(folder, repository)
  for (const key of repositoryMetadataFields)
    assert.deepEqual(
      manifest[key],
      metadata[key],
      `${manifest.name}: unexpected ${key}`
    )
  for (const [name, bytes] of files)
    checkReleaseBoundary(`${manifest.name}/${name}`, bytes)
  assert.equal(
    files.get('package/LICENSE')?.toString(),
    mitLicense,
    `${manifest.name}: divergent MIT license`
  )
  for (const name of manifest.files ?? [])
    if (/license|notice/i.test(name))
      assert.ok(
        files.has(`package/${name}`),
        `${manifest.name}: missing ${name}`
      )
}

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
    if (
      arg === '--expect' ||
      arg === '--ref' ||
      arg === '--public-repository'
    ) {
      const value = rest.shift()
      assert.ok(value && !value.startsWith('--'), `${arg} requires a value`)
      if (arg === '--public-repository') options.publicRepository = value
      else options[arg.slice(2)] = value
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
  { packageFolder, version, revision, repository, resolveSourceKind }
) {
  packageRepositoryMetadata(packageFolder, repository)
  if (repository !== undefined)
    checkReleaseBoundary('README repository coordinates', repository)
  assert.match(revision, /^[a-f0-9]{40}$/)
  assert.ok(valid(version), 'The package README needs a SemVer version.')
  assert.match(readme, /^# [^\n]+\n/)
  return readme
    .replace(
      /(!?)\[([^\]\n]+)\]\(([^)\s]+)\)/g,
      (match, image, label, target) => {
        if (!target.startsWith('../')) return match
        const hash = target.indexOf('#')
        const pathname = hash === -1 ? target : target.slice(0, hash)
        const fragment = hash === -1 ? '' : target.slice(hash)
        const sourcePath = posix.normalize(
          posix.join('packages', packageFolder, pathname)
        )
        assert.ok(
          sourcePath &&
            sourcePath !== '..' &&
            !sourcePath.startsWith('../') &&
            !posix.isAbsolute(sourcePath),
          `${packageFolder} README links outside the source tree: ${target}`
        )
        const kind = resolveSourceKind(sourcePath)
        assert.ok(
          kind === 'blob' || kind === 'tree',
          `${packageFolder} README: missing ${sourcePath}`
        )
        const destination =
          repository &&
          `${repository}/${kind}/${revision}/${sourcePath}${fragment}`
        return destination ? `${image}[${label}](${destination})` : label
      }
    )
    .replace(/^# [^\n]+\n/, (title) => {
      const sha = `\`${revision}\``
      const source = repository
        ? `[${sha}](${repository}/tree/${revision})`
        : sha
      return `${title}\nPackage version: \`${version}\`. Source revision: ${source}.\n`
    })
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
