import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

/**
 * Publish every missing package in dependency order. npm can refuse a single
 * package, for example a new one without a trusted publisher. Then only the
 * packages that depend on it are left out, so the others stay on one version.
 * The run still fails, and running it again publishes the rest.
 */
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
  const absent = new Set()
  const errors = []
  for (const entry of missing) {
    const blocker = entry.dependencies?.find((name) => absent.has(name))
    try {
      if (blocker) throw new Error(`${entry.name} needs ${blocker}`)
      await publish(entry)
    } catch (error) {
      absent.add(entry.name)
      errors.push(error)
    }
  }
  for (const entry of packages) {
    if (absent.has(entry.name)) continue
    assert.equal(
      await lookup(entry),
      entry.integrity,
      entry.name + ' registry integrity verification failed'
    )
  }
  if (errors.length)
    throw new AggregateError(
      errors,
      'Not published: ' +
        [...absent].join(', ') +
        '. All other packages are published and verified.'
    )
  return {
    published: missing.map((entry) => entry.name),
    reused: packages.length - missing.length
  }
}

export async function prepareVerifiedFamily(directory, candidate) {
  assert.equal(candidate.distTag, 'latest')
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
    packages.push({
      ...entry,
      archive,
      dependencies: Object.keys({
        ...packed.dependencies,
        ...packed.peerDependencies
      })
    })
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

/** Publication is limited to the trusted workflow, on the revision it runs from. */
export function checkPublishEnvironment(candidate, env) {
  assert.ok(
    env.GITHUB_ACTIONS === 'true' && env.ACTIONS_ID_TOKEN_REQUEST_URL,
    'Publishing requires the trusted GitHub Actions workflow'
  )
  assert.equal(env.GITHUB_REPOSITORY, 'kwitosse/graphspotlight')
  assert.equal(env.GITHUB_REF, 'refs/heads/main')
  assert.equal(
    candidate.revision,
    env.GITHUB_SHA,
    'The candidate must be built from the workflow revision'
  )
  assert.equal(
    candidate.publicRepository,
    'https://github.com/kwitosse/graphspotlight',
    'The candidate needs public repository metadata for provenance'
  )
  assert.equal(
    candidate.installedConsumerCheck,
    'artifact-evidence.json',
    'The candidate needs the installed-consumer check'
  )
}

/**
 * Read the published integrity. `undefined` means that the version is absent.
 * The registry can lag behind a publish, so `awaited` names are polled.
 */
export function createRegistryLookup({
  request = globalThis.fetch,
  awaited = new Set(),
  attempts = 30,
  delay = 10_000
} = {}) {
  return async ({ name, version }) => {
    for (let attempt = 1; ; attempt++) {
      const response = await request(
        `https://registry.npmjs.org/${name.replace('/', '%2f')}/${version}`,
        { headers: { 'cache-control': 'no-cache' } }
      )
      if (response.ok) return (await response.json()).dist.integrity
      assert.equal(
        response.status,
        404,
        `${name}: registry answered ${response.status}`
      )
      if (!awaited.has(name) || attempt >= attempts) return undefined
      await new Promise((resolve) => globalThis.setTimeout(resolve, delay))
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [mode, directory] = process.argv.slice(2)
  assert.ok(
    mode === '--inspect' || mode === '--publish',
    'Expected --inspect or --publish'
  )
  assert.ok(directory, 'Candidate artifacts are required')
  const candidate = JSON.parse(
    await readFile(path.join(directory, 'candidate.json'), 'utf8')
  )
  if (mode === '--publish') checkPublishEnvironment(candidate, process.env)
  const { packages, fingerprint } = await prepareVerifiedFamily(
    directory,
    candidate
  )
  process.stdout.write('Candidate SHA-256: ' + fingerprint + '\n')
  if (mode === '--publish') {
    const awaited = new Set()
    const result = await publishVerifiedFamily(
      packages,
      createRegistryLookup({ awaited }),
      ({ name, archive }) => {
        execFileSync(
          'npm',
          [
            'publish',
            path.resolve(archive),
            '--tag',
            candidate.distTag,
            '--access',
            'public',
            '--provenance',
            '--ignore-scripts'
          ],
          { stdio: ['ignore', 'inherit', 'inherit'] }
        )
        awaited.add(name)
      }
    )
    process.stdout.write(
      `Published ${result.published.length}, already present ${result.reused}, version ${candidate.version}\n`
    )
  }
}
