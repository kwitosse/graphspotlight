import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  curatedPaths,
  datasetPath,
  extractReferences,
  generateDataset,
  readSource,
  revision,
  sha256
} from '../scripts/dataset.mjs'

const source = 'graph-library/docs/concepts/source.md'
const target = 'graph-library/docs/concepts/saved-views.md'
const allowed = new Set([source, target])

test('literal relative references retain direction, physical line and duplicate identity', () => {
  const text =
    '# Source\n\n[Saved](saved-views.md#restore) and [Again](saved-views.html).\n[Here](#section)'
  const result = extractReferences(source, text, allowed)
  assert.deepEqual(
    result.links.map(({ source, target, line, ordinal, fragment }) => ({
      source,
      target,
      line,
      ordinal,
      fragment
    })),
    [
      { source, target, line: 3, ordinal: 1, fragment: 'restore' },
      { source, target, line: 3, ordinal: 2, fragment: null },
      { source, target: source, line: 4, ordinal: 1, fragment: 'section' }
    ]
  )
  assert.equal(new Set(result.links.map((link) => link.id)).size, 3)
  assert.equal(result.links[1].destination, 'saved-views.html')
})

test('code fences, inline code, images, HTML lines and unsupported Markdown forms produce no invented edges', () => {
  const text = [
    '```md',
    '[Fence](saved-views.md)',
    '````',
    '~~~markdown',
    '[Tilde](saved-views.md)',
    '~~~',
    '`[Inline](saved-views.md)`',
    '    [Indented](saved-views.md)',
    '![Image](saved-views.md)',
    '<a href="saved-views.md">HTML</a>',
    '<p>[Inside HTML line](saved-views.md)</p>',
    '[Reference][saved]',
    '[saved]: saved-views.md',
    '[Title](saved-views.md "a title")',
    '[Nested](saved(views).md)',
    '\\[Escaped](saved-views.md)',
    '`unclosed [code](saved-views.md)',
    '<!--',
    '[Comment](saved-views.md)',
    '-->',
    '[Actual](saved-views.md)'
  ].join('\n')
  const result = extractReferences(source, text, allowed)
  assert.equal(result.links.length, 1)
  assert.equal(result.links[0].label, 'Actual')
  assert.equal(result.links[0].line, 21)
})

test('external, root-relative, query, encoded and out-of-curation links are excluded explicitly', () => {
  const result = extractReferences(
    source,
    [
      '[External](https://example.test/saved-views.md)',
      '[Mail](mailto:a@example.test)',
      '[Root](/concepts/saved-views.md)',
      '[Query](saved-views.md?version=1)',
      '[Encoded](saved%2Dviews.md)',
      '[Outside](other.md)',
      '[Escape](../../../../secret.md)',
      '[Unsupported](saved-views)',
      '[Real](./saved-views.html#restore)'
    ].join('\n'),
    allowed
  )
  assert.equal(result.links.length, 1)
  assert.equal(result.links[0].target, target)
  assert.deepEqual(result.exclusions, {
    external: 2,
    unsupported: 4,
    outsideCurated: 2
  })
})

test('checked-in snapshot reproduces hashed local sources, complete MIT notice and all file hashes', () => {
  const generated = generateDataset()
  assert.equal(
    readFileSync(datasetPath, 'utf8'),
    `${JSON.stringify(generated, null, 2)}\n`
  )
  assert.equal(generated.provenance.revision, revision)
  assert.equal(generated.documents.length, curatedPaths.length)
  assert.deepEqual(
    [...new Set(generated.documents.map((document) => document.category))],
    ['concepts', 'getting-started', 'guides']
  )
  const license = readSource(generated.provenance.licensePath)
  assert.match(license.toString(), /^MIT License\n/)
  assert.equal(generated.provenance.licenseText, license.toString())
  assert.equal(generated.provenance.licenseSha256, sha256(license))
  for (const document of generated.documents) {
    const bytes = readSource(document.id)
    assert.equal(document.sha256, sha256(bytes))
    assert.equal(document.bytes, bytes.length)
  }
})

test('actual Saved views backlinks have exact authored lines and never reverse or infer references', () => {
  const dataset = generateDataset()
  assert.equal(dataset.documents.length, 14)
  assert.equal(dataset.references.length, 8)
  const saved = 'graph-library/docs/concepts/saved-views.md'
  const incoming = dataset.references.filter((link) => link.target === saved)
  assert.deepEqual(
    incoming.map((link) => [link.source, link.line]),
    [
      ['graph-library/docs/concepts/README.md', 29],
      ['graph-library/docs/concepts/machine-readable-docs.md', 40]
    ]
  )
  assert.equal(
    dataset.references.filter((link) => link.source === saved).length,
    0
  )
  assert.equal(
    new Set(dataset.references.map((link) => link.id)).size,
    dataset.references.length
  )
  for (const link of dataset.references) {
    assert.ok(
      curatedPaths.includes(link.source) && curatedPaths.includes(link.target)
    )
    const authoredLine = readSource(link.source).toString().split(/\r?\n/)[
      link.line - 1
    ]
    assert.ok(authoredLine.includes(`[${link.label}](${link.destination})`))
  }
})
