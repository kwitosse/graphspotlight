import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path, { posix } from 'node:path'
import { gt, prerelease, valid } from 'semver'
import {
  mitLicense,
  packageRepositoryMetadata,
  repositoryCoordinates,
  repositoryMetadataFields
} from './package-metadata.mjs'

const pinnedPublicRepository = 'https://github.com/kwitosse/graphspotlight'
const pinnedPublicRepositoryId = 1476540846
const verifiedPublicProfiles = new WeakSet()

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

// Package READMEs and guides deliberately link to the public repository.
const publicRepositoryLink = `[GitHub](${pinnedPublicRepository})`
const starterLink =
  /\(https:\/\/stackblitz\.com\/github\/kwitosse\/graphspotlight\/tree\/main\/examples\/starters\/(?:react|vanilla)\)/g

export function checkReleaseBoundary(location, value) {
  const content = (typeof value === 'string' ? value : value.toString('utf8'))
    .replaceAll(publicRepositoryLink, '[GitHub]')
    .replaceAll(starterLink, '')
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
  const { slug } = repositoryCoordinates(value)
  checkReleaseBoundary('public repository coordinates', slug)
  await verifyGitHubRepository(value, revision, request)
  return value
}

/** Authorize metadata for the owner's public release repository only. */
export async function verifyPublicReleaseRepository(
  revision,
  request = globalThis.fetch
) {
  await verifyGitHubRepository(
    pinnedPublicRepository,
    revision,
    request,
    pinnedPublicRepositoryId
  )
  const profile = Object.freeze({ url: pinnedPublicRepository, revision })
  verifiedPublicProfiles.add(profile)
  return profile
}

async function verifyGitHubRepository(value, revision, request, expectedId) {
  const { slug } = repositoryCoordinates(value)
  assert.match(revision, /^[a-f0-9]{40}$/)
  const api = `https://api.github.com/repos/${slug}`
  async function publicJson(endpoint) {
    const response = await request(endpoint, {
      credentials: 'omit',
      redirect: 'error',
      headers: { accept: 'application/vnd.github+json' },
      signal: globalThis.AbortSignal.timeout(10_000)
    })
    assert.ok(
      response.ok && !response.redirected,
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
  if (expectedId !== undefined)
    assert.equal(
      metadata.id,
      expectedId,
      'The public release repository ID must match'
    )
  const commit = await publicJson(`${api}/commits/${revision}`)
  assert.equal(
    commit.sha,
    revision,
    'The exact source revision must exist in the public repository'
  )
}

export function candidateRepositoryUrl(repository) {
  if (repository === undefined) return undefined
  if (verifiedPublicProfiles.has(repository)) return repository.url
  assert.equal(
    typeof repository,
    'string',
    'Expected a verified public release profile'
  )
  checkReleaseBoundary('repository coordinates', repository)
  return repository
}

export function candidateRepositoryMetadata(folder, repository) {
  return packageRepositoryMetadata(folder, candidateRepositoryUrl(repository))
}

/** Independently inspect the files actually shipped, including metadata and MIT. */
export function checkPackedReleaseBoundary(
  manifest,
  files,
  repository,
  readme
) {
  const folder = manifest.name.replace(/^@graphspotlight\//, '')
  assert.equal(manifest.name, `@graphspotlight/${folder}`)
  const metadata = candidateRepositoryMetadata(folder, repository)
  for (const key of repositoryMetadataFields)
    assert.deepEqual(
      manifest[key],
      metadata[key],
      `${manifest.name}: unexpected ${key}`
    )
  const pinned = verifiedPublicProfiles.has(repository)
  if (pinned)
    assert.ok(files.has('package/package.json'), 'Missing packed manifest')
  for (const [name, bytes] of files) {
    const location = `${manifest.name}/${name}`
    if (pinned && name === 'package/package.json') {
      let content = bytes.toString()
      assert.deepEqual(JSON.parse(content), manifest, 'Packed manifest differs')
      for (const url of [
        metadata.repository.url,
        metadata.homepage,
        metadata.bugs.url
      ]) {
        const literal = JSON.stringify(url)
        const start = content.indexOf(literal)
        assert.ok(
          start !== -1 &&
            content.indexOf(literal, start + literal.length) === -1,
          `${manifest.name}: expected one generated metadata URL`
        )
        content = content.replace(literal, '""')
      }
      checkReleaseBoundary(location, content)
    } else if (pinned && name === 'package/README.md') {
      assert.ok(readme, 'The packed README needs its original source')
      const options = {
        packageFolder: folder,
        version: manifest.version,
        revision: repository.revision,
        resolveSourceKind: readme.resolveSourceKind
      }
      assert.equal(
        bytes.toString(),
        renderCandidateReadme(readme.source, { ...options, repository }),
        'The packed README must match the generated public links'
      )
      checkReleaseBoundary(
        location,
        renderCandidateReadme(readme.source, options)
      )
    } else {
      checkReleaseBoundary(location, bytes)
    }
  }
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
    } else if (arg === '--public-release') options.publicRelease = true
    else if (arg === '--skip-consumer') options.consumer = false
    else if (arg === '--allow-dirty') options.allowDirty = true
    else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}`)
    else {
      assert.equal(options.outDir, undefined, 'Only one output directory')
      options.outDir = arg
    }
  }
  assert.ok(
    !(options.publicRelease && options.publicRepository),
    '--public-release pins the repository and cannot be combined with --public-repository'
  )
  if (options.expect !== undefined)
    assert.ok(valid(options.expect), `--expect ${options.expect} is not SemVer`)
  return options
}

/** Changesets added since the last published prerelease, in the given order. */
export function pendingChangesets(ids, pre) {
  const published = new Set(pre.changesets ?? [])
  const missing = [...published].filter((id) => !ids.includes(id))
  assert.deepEqual(
    missing,
    [],
    `Published changesets must be kept: ${missing.join(', ')}`
  )
  const pending = ids.filter((id) => !published.has(id))
  assert.ok(pending.length > 0, 'No unpublished changesets to release')
  return pending
}

/**
 * Move the published changesets to the place where Changesets 3 expects them.
 * `changeset version` does it too, but reads the changesets at the same time and
 * stops when a file has moved in between.
 */
export async function movePublishedChangesets(directory) {
  const file = path.join(directory, 'pre.json')
  const pre = JSON.parse(await readFile(file, 'utf8'))
  await mkdir(path.join(directory, 'pre'), { recursive: true })
  for (const id of pre.changesets ?? [])
    await rename(
      path.join(directory, `${id}.md`),
      path.join(directory, 'pre', `${id}.md`)
    )
  delete pre.changesets
  delete pre.initialVersions
  await writeFile(file, JSON.stringify(pre, null, 2) + '\n')
}

/** Parse a changeset. Empty front matter marks a change that ships in no package. */
export function parseChangeset(id, text) {
  const match = /^---\n([\s\S]*?)(?:\n)?---\n([\s\S]*)$/.exec(text)
  assert.ok(match, `${id}.md: missing changeset front matter`)
  return { id, summary: match[2].trim(), packaged: match[1].trim() !== '' }
}

/**
 * Verify the versioned (pre-pack) workspace manifests: the fixed family moved
 * together from its initial version to a prerelease on the configured tag.
 */
export function checkVersionedFamily({ family, pre, expected, published }) {
  const { version } = family
  assert.ok(
    prerelease(version)?.[0] === pre?.tag,
    `Candidate ${version} must be a "${pre?.tag}" prerelease; refusing a stable version`
  )
  if (expected !== undefined)
    assert.equal(version, expected, `Expected candidate ${expected}`)
  if (published !== undefined)
    assert.ok(
      gt(version, published),
      `Candidate ${version} must be newer than the published ${published}`
    )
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
  const repositoryUrl = candidateRepositoryUrl(repository)
  packageRepositoryMetadata(packageFolder, repositoryUrl)
  const pinned = verifiedPublicProfiles.has(repository)
  if (pinned) {
    assert.equal(
      revision,
      repository.revision,
      'README revision differs from verified public profile'
    )
    checkReleaseBoundary('README source', readme)
  }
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
        if (pinned)
          checkReleaseBoundary('README link target', sourcePath + fragment)
        const destination =
          repositoryUrl &&
          `${repositoryUrl}/${kind}/${revision}/${sourcePath}${fragment}`
        return destination ? `${image}[${label}](${destination})` : label
      }
    )
    .replace(/^# [^\n]+\n/, (title) => {
      const sha = `\`${revision}\``
      const source = repositoryUrl
        ? `[${sha}](${repositoryUrl}/tree/${revision})`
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
