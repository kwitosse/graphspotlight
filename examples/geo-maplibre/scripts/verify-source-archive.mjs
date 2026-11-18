import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const example = fileURLToPath(new URL('..', import.meta.url))
const repository = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: example,
  encoding: 'utf8',
  maxBuffer: 4096
}).trim()
const archive = fileURLToPath(
  new URL('../../../dist/examples/geo-maplibre/source.tar', import.meta.url)
)
const bytes = await readFile(archive)
assert.ok(bytes.length > 0 && bytes.length <= 16 * 1024 * 1024)
const git = (args, options = {}) =>
  execFileSync('git', args, {
    cwd: repository,
    maxBuffer: 1024 * 1024,
    ...options
  })
const revision = git(['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const archivedRevision = git(['get-tar-commit-id'], {
  input: bytes.subarray(0, 1024),
  encoding: 'utf8'
}).trim()
assert.equal(archivedRevision, revision)
const expected = git(
  [
    'ls-files',
    '-z',
    '--',
    'graph-library/examples/geo-maplibre',
    'graph-library/LICENSE'
  ],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)
  .sort()
const members = execFileSync('tar', ['-tf', archive], {
  encoding: 'utf8',
  maxBuffer: 1024 * 1024
})
  .trim()
  .split('\n')
  .filter((name) => !name.endsWith('/'))
  .sort()
assert.deepEqual(members, expected)
const files = {}
for (const member of members) {
  assert.ok(
    member === 'graph-library/LICENSE' ||
      member.startsWith('graph-library/examples/geo-maplibre/')
  )
  assert.ok(
    !member
      .split('/')
      .some((part) =>
        [
          '..',
          'node_modules',
          'dist',
          'test-results',
          'playwright-report'
        ].includes(part)
      )
  )
  const archived = execFileSync('tar', ['-xOf', archive, member], {
    maxBuffer: 1024 * 1024
  })
  const committed = git(['show', `${revision}:${member}`])
  assert.deepEqual(archived, committed, member)
  files[member] = {
    bytes: archived.length,
    sha256: createHash('sha256').update(archived).digest('hex')
  }
}
process.stdout.write(
  JSON.stringify(
    {
      revision,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      files
    },
    null,
    2
  ) + '\n'
)
