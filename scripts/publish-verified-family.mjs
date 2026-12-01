import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

export async function publishVerifiedFamily(packages, lookup, publish) {
  const missing = []
  for (const entry of packages) {
    const integrity = await lookup(entry)
    if (integrity === undefined) missing.push(entry)
    else
      assert.equal(
        integrity,
        entry.integrity,
        entry.name + ' already exists with different registry integrity'
      )
  }
  for (const entry of missing) await publish(entry)
  for (const entry of packages)
    assert.equal(
      await lookup(entry),
      entry.integrity,
      entry.name + ' registry integrity verification failed'
    )
  return {
    published: missing.map((entry) => entry.name),
    reused: packages.length - missing.length
  }
}

export async function prepareVerifiedFamily(directory, candidate) {
  assert.equal(candidate.distTag, 'alpha')
  assert.match(candidate.revision, /^[0-9a-f]{40}$/)
  assert.ok(candidate.packages.length, 'Candidate package family is empty')
  const entries = new Map(
    candidate.packages.map((entry) => [entry.name, entry])
  )
  const order = new Set(candidate.publishOrder)
  assert.equal(entries.size, candidate.packages.length)
  assert.equal(order.size, entries.size)
  assert.equal(order.size, candidate.publishOrder.length)
  const packages = []
  for (const name of order) {
    assert.match(name, /^@graphspotlight\/[a-z0-9-]+$/)
    const entry = entries.get(name)
    assert.ok(entry, name)
    assert.equal(entry.version, candidate.version)
    const segments = entry.file.split('/')
    assert.equal(segments.length, 2)
    assert.equal(segments[0], 'tarballs')
    assert.match(segments[1], /^[a-z0-9.-]+\.tgz$/)
    const archive = path.join(directory, entry.file)
    const expected =
      'sha512-' +
      createHash('sha512')
        .update(await readFile(archive))
        .digest('base64')
    assert.equal(
      expected,
      entry.integrity,
      name + ' archive integrity mismatch'
    )
    const packed = JSON.parse(
      execFileSync('tar', ['-xOf', archive, 'package/package.json'], {
        encoding: 'utf8'
      })
    )
    assert.equal(packed.name, name, name + ' archive package name mismatch')
    assert.equal(
      packed.version,
      entry.version,
      name + ' archive version mismatch'
    )
    packages.push({ ...entry, archive })
  }
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify({
        revision: candidate.revision,
        version: candidate.version,
        distTag: candidate.distTag,
        packages: packages.map(({ name, file, integrity }) => ({
          name,
          file,
          integrity
        }))
      })
    )
    .digest('hex')
  return { packages, fingerprint }
}

async function runCandidate(directory, expectedFingerprint) {
  const candidate = JSON.parse(
    await readFile(path.join(directory, 'candidate.json'), 'utf8')
  )
  const { packages, fingerprint } = await prepareVerifiedFamily(
    directory,
    candidate
  )
  if (expectedFingerprint === undefined) {
    process.stdout.write('Candidate SHA-256: ' + fingerprint + '\n')
    return
  }
  assert.equal(
    fingerprint,
    expectedFingerprint,
    'Candidate family differs from the reviewed artifact'
  )
  const registry = '--registry=https://registry.npmjs.org'
  const lookup = (entry) => {
    const result = spawnSync(
      'npm',
      [
        'view',
        entry.name + '@' + entry.version,
        'dist.integrity',
        '--json',
        '--prefer-online',
        registry
      ],
      { encoding: 'utf8' }
    )
    if (result.error) throw result.error
    const data = JSON.parse(result.stdout || 'null')
    if (result.status === 0 && typeof data === 'string') return data
    if (result.status === 1 && data?.error?.code === 'E404') return undefined
    throw new Error(
      'Registry lookup failed for ' + entry.name + ': ' + result.stderr.trim()
    )
  }
  const publish = (entry) => {
    const result = spawnSync(
      'npm',
      [
        'publish',
        entry.archive,
        '--access',
        'public',
        '--tag',
        candidate.distTag,
        '--provenance',
        registry
      ],
      { stdio: 'inherit' }
    )
    if (result.error) throw result.error
    assert.equal(result.status, 0, 'npm publish failed for ' + entry.name)
  }
  process.stdout.write(
    JSON.stringify(await publishVerifiedFamily(packages, lookup, publish)) +
      '\n'
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [mode, directory, fingerprint] = process.argv.slice(2)
  assert.ok(directory, 'Candidate artifacts are required')
  if (mode === '--publish') assert.match(fingerprint ?? '', /^[0-9a-f]{64}$/)
  else assert.equal(mode, '--inspect', 'Use the confirmed release workflow')
  await runCandidate(
    path.resolve(directory),
    mode === '--publish' ? fingerprint : undefined
  )
}
