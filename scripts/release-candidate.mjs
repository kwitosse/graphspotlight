// Rehearse a fixed-family prerelease from a clean checkout without publishing.
//
//   pnpm release:candidate [outDir] [--expect 0.1.0-alpha.5] [--ref HEAD]
//                          [--skip-consumer] [--allow-dirty]
//                          [--public-release | --public-repository https://github.com/OWNER/REPO]
//
// The current checkout is never modified: the selected revision is checked out
// into a temporary Git worktree, versioned there with Changesets, built,
// checked with the installed-consumer artifact check and packed. The output
// directory receives the tarballs, SHA256SUMS, candidate.json, a CycloneDX bill
// of materials and a release notes draft. Nothing is published, tagged or pushed.
import assert from 'node:assert/strict'
import process from 'node:process'
import { log } from 'node:console'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { repositoryMetadataFields } from './package-metadata.mjs'
import { checkFixedFamily } from './release-policy.mjs'
import { sbomForTarballs } from './sbom.mjs'
import {
  candidateRepositoryMetadata,
  candidateRepositoryUrl,
  checkArtifactEvidence,
  checkPackedCandidate,
  checkPackedReleaseBoundary,
  checkVersionedFamily,
  contentDigest,
  movePublishedChangesets,
  parseCandidateArgs,
  parseChangeset,
  pendingChangesets,
  publishOrder,
  renderCandidateReadme,
  verifyPublicReleaseRepository,
  verifyPublicRepository
} from './release-candidate-lib.mjs'

const options = parseCandidateArgs(process.argv.slice(2))
const root = fileURLToPath(new URL('..', import.meta.url))
const run = (command, args, cwd = root, stdio = 'pipe') =>
  execFileSync(command, args, {
    cwd,
    stdio: ['ignore', stdio, stdio === 'pipe' ? 'pipe' : 'inherit'],
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NODE_OPTIONS: '' }
  })
const step = (message) => log(`release:candidate: ${message}`)

const repository = run('git', ['rev-parse', '--show-toplevel']).trim()
const workspaceDir = path.relative(repository, root)
const revision = run('git', ['rev-parse', `${options.ref}^{commit}`]).trim()
let publicRepository
if (options.publicRelease)
  publicRepository = await verifyPublicReleaseRepository(revision)
else if (options.publicRepository !== undefined)
  publicRepository = await verifyPublicRepository(
    options.publicRepository,
    revision
  )
const dirty = run('git', ['status', '--porcelain', '--', '.']).trim()
if (dirty && !options.allowDirty)
  throw new Error(
    'Uncommitted workspace changes would not be part of the candidate. ' +
      'Commit them or pass --allow-dirty to rehearse the committed revision anyway.'
  )

const outDir = path.resolve(
  options.outDir ?? path.join(root, 'dist', 'release-candidate')
)
await rm(outDir, { recursive: true, force: true })
await mkdir(path.join(outDir, 'tarballs'), { recursive: true })

const scratch = await mkdtemp(path.join(tmpdir(), 'graphora-release-'))
const checkout = path.join(scratch, 'checkout')
const wt = path.join(checkout, workspaceDir)
step(`checking out ${revision} into a clean temporary worktree`)
run('git', ['worktree', 'add', '--detach', checkout, revision], repository)
try {
  step('installing the frozen lockfile')
  try {
    run('pnpm', ['install', '--frozen-lockfile', '--offline'], wt)
  } catch {
    run('pnpm', ['install', '--frozen-lockfile'], wt)
  }

  const pre = JSON.parse(
    await readFile(path.join(wt, '.changeset/pre.json'), 'utf8')
  )
  assert.equal(pre.mode, 'pre', 'Changesets must be in prerelease mode')
  // Installs without a tag must always get the newest version.
  const distTag = 'latest'
  const changesetFiles = (await readdir(path.join(wt, '.changeset')))
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .map((name) => name.slice(0, -3))
    .sort()
  const changesets = []
  for (const id of pendingChangesets(changesetFiles, pre)) {
    const text = await readFile(path.join(wt, '.changeset', `${id}.md`), 'utf8')
    changesets.push(parseChangeset(id, text))
  }

  // Source manifests keep the development version, so Changesets needs the last
  // published version to advance the prerelease counter instead of reusing it.
  const published = JSON.parse(
    await readFile(path.join(wt, 'release/published.json'), 'utf8')
  )
  for (const folder of await readdir(path.join(wt, 'packages'))) {
    const file = path.join(wt, 'packages', folder, 'package.json')
    const manifest = JSON.parse(await readFile(file, 'utf8'))
    manifest.version = published.version
    await writeFile(file, JSON.stringify(manifest, null, 2) + '\n')
  }

  step(`versioning the fixed family with Changesets after ${published.version}`)
  await movePublishedChangesets(path.join(wt, '.changeset'))
  run('pnpm', ['exec', 'changeset', 'version'], wt)
  const manifests = []
  for (const folder of (await readdir(path.join(wt, 'packages'))).sort()) {
    const file = path.join(wt, 'packages', folder, 'package.json')
    const manifest = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(
      manifest.name,
      `@graphspotlight/${folder}`,
      'Unexpected package directory'
    )
    const metadata = candidateRepositoryMetadata(folder, publicRepository)
    for (const key of repositoryMetadataFields) delete manifest[key]
    Object.assign(manifest, metadata)
    await writeFile(file, JSON.stringify(manifest, null, 2) + '\n')
    manifests.push(manifest)
  }
  const family = checkFixedFamily(manifests)
  const version = checkVersionedFamily({
    family,
    pre: JSON.parse(
      await readFile(path.join(wt, '.changeset/pre.json'), 'utf8')
    ),
    expected: options.expect,
    published: published.version
  })
  step(`candidate version ${version} (dist-tag "${distTag}")`)

  step('building packages')
  run('pnpm', ['clean'], wt)
  run('pnpm', ['build'], wt)
  const sourceKinds = new Map(
    run('git', ['ls-tree', '-r', '-t', '-z', revision], repository)
      .split('\0')
      .filter(Boolean)
      .map((entry) => {
        const delimiter = entry.indexOf('\t')
        return [
          entry.slice(delimiter + 1),
          entry.slice(0, delimiter).split(' ')[1]
        ]
      })
  )
  const resolveSourceKind = (sourcePath) =>
    sourceKinds.get(path.posix.join(workspaceDir, sourcePath))
  const packageReadmes = new Map()
  for (const { name } of manifests) {
    const packageFolder = name.split('/')[1]
    const readmePath = path.join(wt, 'packages', packageFolder, 'README.md')
    let source
    try {
      source = await readFile(readmePath, 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') continue
      throw error
    }
    const readme = renderCandidateReadme(source, {
      packageFolder,
      version,
      revision,
      repository: publicRepository,
      resolveSourceKind
    })
    packageReadmes.set(name, { source, readme, resolveSourceKind })
    await writeFile(readmePath, readme)
  }
  step('packing tarballs')
  const tarballs = path.join(outDir, 'tarballs')
  for (const manifest of manifests)
    run(
      'pnpm',
      ['pack', '--pack-destination', tarballs],
      path.join(wt, 'packages', manifest.name.split('/')[1])
    )

  const evidenceFile = path.join(outDir, 'artifact-evidence.json')

  const packed = []
  const packages = []
  for (const file of (await readdir(tarballs)).sort()) {
    const absolute = path.join(tarballs, file)
    const manifest = JSON.parse(
      run('tar', ['-xOf', absolute, 'package/package.json'])
    )
    const readme = packageReadmes.get(manifest.name)
    if (readme !== undefined)
      assert.equal(
        run('tar', ['-xOf', absolute, 'package/README.md']),
        readme.readme,
        `${manifest.name}: packed README must match the versioned source links`
      )
    const bytes = await readFile(absolute)
    const extracted = path.join(scratch, 'extract', file)
    await mkdir(extracted, { recursive: true })
    run('tar', ['-xzf', absolute, '-C', extracted])
    const contents = new Map()
    for (const entry of await readdir(extracted, {
      recursive: true,
      withFileTypes: true
    }))
      if (entry.isFile()) {
        const full = path.join(entry.parentPath, entry.name)
        contents.set(
          path.relative(extracted, full).split(path.sep).join('/'),
          await readFile(full)
        )
      }
    checkPackedReleaseBoundary(manifest, contents, publicRepository, readme)
    packed.push(manifest)
    packages.push({
      name: manifest.name,
      version: manifest.version,
      file: `tarballs/${file}`,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
      contentSha256: contentDigest(contents, createHash)
    })
  }
  checkPackedCandidate(packed, { version, names: family.packages })
  if (options.consumer) {
    step(
      'checking the packed tarballs in offline installed consumers (artifact:check)'
    )
    run(
      process.execPath,
      ['scripts/artifact-check.mjs', evidenceFile, tarballs],
      wt,
      'inherit'
    )
  }

  if (options.consumer)
    checkArtifactEvidence(
      packages,
      JSON.parse(await readFile(evidenceFile, 'utf8')).artifacts
    )

  const changelogs = {}
  for (const manifest of manifests)
    changelogs[manifest.name] = await readFile(
      path.join(wt, 'packages', manifest.name.split('/')[1], 'CHANGELOG.md'),
      'utf8'
    )

  const candidate = {
    version,
    distTag,
    revision,
    workspace: workspaceDir,
    publicRepository: candidateRepositoryUrl(publicRepository) ?? null,
    createdAt: new Date().toISOString(),
    tools: {
      node: process.version,
      pnpm: run('pnpm', ['--version'], wt).trim(),
      changesets: run('pnpm', ['exec', 'changeset', '--version'], wt).trim()
    },
    installedConsumerCheck: options.consumer
      ? 'artifact-evidence.json'
      : 'skipped',
    changesets: changesets.map(({ id }) => id),
    publishOrder: publishOrder(packed),
    packages,
    published: false
  }
  await writeFile(
    path.join(outDir, 'candidate.json'),
    `${JSON.stringify(candidate, null, 2)}\n`
  )
  const sbom = await sbomForTarballs(wt, tarballs, revision)
  await writeFile(
    path.join(outDir, `${version}.cdx.json`),
    `${JSON.stringify(sbom, null, 2)}\n`
  )
  await writeFile(
    path.join(outDir, 'SHA256SUMS'),
    packages.map(({ sha256, file }) => `${sha256}  ${file}\n`).join('')
  )
  await writeFile(
    path.join(outDir, 'CONTENT-SHA256'),
    packages
      .map(({ contentSha256, name }) => `${contentSha256}  ${name}\n`)
      .join('')
  )
  await writeFile(
    path.join(outDir, 'RELEASE_NOTES.draft.md'),
    [
      `# GraphSpotlight ${version}`,
      '',
      `Candidate for the npm dist-tag \`${distTag}\`. Source revision \`${revision}\`.`,
      'All packages below share this exact version; install them together.',
      '',
      ...family.packages.map((name) => `- \`${name}@${version}\``),
      '',
      '## Changes',
      '',
      ...changesets
        .filter(({ packaged }) => packaged)
        .flatMap(({ summary }) => [summary, '']),
      '## Verification',
      '',
      options.consumer
        ? '- Installed-consumer check passed against these tarballs (`artifact-evidence.json`).'
        : '- Installed-consumer check was skipped for this rehearsal.',
      '- Tarball hashes: `SHA256SUMS`. This rehearsal does not publish packages. Registry provenance must be verified on the artifacts of a separately authorized publication.',
      ''
    ].join('\n')
  )
  await writeFile(
    path.join(outDir, 'CHANGELOG.core.md'),
    changelogs['@graphspotlight/core'] ?? ''
  )
  step(`wrote ${packages.length} tarballs and candidate.json to ${outDir}`)
  log(JSON.stringify({ version, revision, packages: packages.length }))
} finally {
  run('git', ['worktree', 'remove', '--force', checkout], repository)
  await rm(scratch, { recursive: true, force: true })
}
