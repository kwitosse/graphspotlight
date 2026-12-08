import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import {
  applySiteMetadata,
  canonicalFor,
  isPublicHtml,
  isSitemapRoute,
  SITE_ORIGIN,
  withMetadata
} from './site-metadata.mjs'

import {
  copyDocumentationSources,
  siteDocsBuildExclusions
} from './site-documentation-sources.mjs'

const page =
  '<!doctype html><html><head><title>Layout &amp; labels</title><meta name="description" content="Use &quot;fixed&quot; positions"><meta name="robots" content="index,follow"><meta property="og:title" content="Old"><link rel="canonical" href="old"></head><body><a href="/docs/">Docs</a></body></html>'

test('replaces metadata idempotently while preserving content and robots', () => {
  const result = withMetadata(page, 'docs/guides/layouts.html')
  assert.equal(withMetadata(result, 'docs/guides/layouts.html'), result)
  assert.match(result, /content="Use &quot;fixed&quot; positions"/)
  assert.match(result, /property="og:title" content="Layout &amp; labels"/)
  assert.match(result, /name="robots" content="index,follow"/)
  assert.match(result, /<body><a href="\/docs\/">Docs<\/a><\/body>/)
  assert.equal([...result.matchAll(/rel="canonical"/g)].length, 1)
  assert.match(
    result,
    new RegExp(`href="${SITE_ORIGIN}/docs/guides/layouts.html"`)
  )
  assert.match(
    result,
    /property="og:image" content="https:\/\/[^" ]+\/social\/dependency-explorer.png"/
  )
})

test('supplies a missing description without modifying redirects or scripts', () => {
  const input =
    '<head><title>Graphora API</title><meta http-equiv="refresh" content="0;url=./gallery/"><script type="module" src="/assets/app.js"></script></head>'
  const result = withMetadata(input, 'index.html')
  assert.match(result, /name="description" content="Graphora API"/)
  assert.match(result, /http-equiv="refresh" content="0;url=.\/gallery\/"/)
  assert.match(
    result,
    /<script type="module" src="\/assets\/app.js"><\/script>/
  )
  assert.equal(withMetadata(result, 'index.html'), result)
})

test('curated sitemap excludes source/evidence/private and API details, without changing robots', () => {
  for (const file of [
    'source/examples/index.html',
    'docs/evidence/run/index.html',
    'docs/private/index.html',
    'docs/research/private-research.html',
    'docs/.vitepress/index.html',
    'docs/../secret.html',
    'unknown/index.html'
  ]) {
    assert.equal(isPublicHtml(file), false, file)
    assert.equal(isSitemapRoute(file), false, file)
    assert.equal(withMetadata(page, file), page)
  }
  for (const file of [
    'docs/api/reference/classes/GraphEngine.html',
    'react/explorer/index.html'
  ]) {
    assert.equal(isPublicHtml(file), true)
    assert.equal(isSitemapRoute(file), false)
    assert.match(
      withMetadata(page, file),
      /name="robots" content="index,follow"/
    )
    assert.doesNotMatch(withMetadata(page, file), /noindex/)
  }
  assert.equal(isSitemapRoute('index.html'), false)
  assert.equal(canonicalFor('index.html'), `${SITE_ORIGIN}/gallery/`)
  assert.equal(canonicalFor('docs/index.html'), `${SITE_ORIGIN}/docs/`)
})

test('preserves TypeDoc filenames ending in dot-index.html in public canonicals', () => {
  const file =
    'docs/api/reference/modules/_graphspotlight_adapter-maplibre.index.html'
  const expected = `${SITE_ORIGIN}/${file}`
  assert.equal(canonicalFor(file), expected)
  const result = withMetadata(page, file)
  assert.ok(result.includes(`rel="canonical" href="${expected}"`))
  assert.ok(result.includes(`property="og:url" content="${expected}"`))
  assert.equal(
    canonicalFor('docs/api/reference/index.html'),
    `${SITE_ORIGIN}/docs/api/reference/`
  )
})

test('assembles actual routes/assets and leaves evidence bytes intact', async () => {
  const output = await mkdtemp(path.join(os.tmpdir(), 'graphora-metadata-'))
  try {
    const files = [
      'index.html',
      'gallery/index.html',
      'docs/index.html',
      'docs/guides/layouts.html',
      'docs/compare/index.html',
      'docs/compare/yfiles.html',
      'docs/compare/ogma.html',
      'docs/compare/react-flow.html',
      'docs/compare/cytoscape.html',
      'docs/compare/other.html',
      'docs/research/private-research.html',
      'docs/api/reference/index.html',
      'docs/api/reference/classes/GraphEngine.html',
      'docs/evidence/run/index.html',
      'source/examples/index.html'
    ]
    for (const file of files) {
      await mkdir(path.dirname(path.join(output, file)), { recursive: true })
      await writeFile(path.join(output, file), page)
    }
    const urls = await applySiteMetadata(
      output,
      fileURLToPath(new URL('../', import.meta.url))
    )
    assert.deepEqual(
      urls,
      files.filter(isSitemapRoute).sort().map(canonicalFor)
    )
    const sitemap = await readFile(path.join(output, 'sitemap.xml'), 'utf8')
    assert.equal([...sitemap.matchAll(/<loc>/g)].length, 9)
    for (const route of [
      '/docs/compare/',
      '/docs/compare/yfiles.html',
      '/docs/compare/ogma.html',
      '/docs/compare/react-flow.html',
      '/docs/compare/cytoscape.html'
    ]) {
      assert.ok(sitemap.includes(`<loc>${SITE_ORIGIN}${route}</loc>`))
      const html = await readFile(
        path.join(
          output,
          route.slice(1),
          route.endsWith('/') ? 'index.html' : ''
        ),
        'utf8'
      )
      assert.ok(html.includes(`rel="canonical" href="${SITE_ORIGIN}${route}"`))
      assert.doesNotMatch(html, /noindex/i)
    }
    assert.doesNotMatch(
      sitemap,
      /evidence|source|classes|private|research|other\.html/
    )
    assert.equal(
      await readFile(path.join(output, 'docs/evidence/run/index.html'), 'utf8'),
      page
    )
    assert.match(
      await readFile(path.join(output, 'favicon.svg'), 'utf8'),
      /<svg/
    )
    const image = await readFile(
      path.join(output, 'social/dependency-explorer.png')
    )
    assert.deepEqual(
      image.subarray(0, 8),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
    const socialHtml = await readFile(
      path.join(output, 'gallery/index.html'),
      'utf8'
    )
    for (const [dimension, offset] of [
      ['width', 16],
      ['height', 20]
    ]) {
      assert.ok(
        socialHtml.includes(
          `property="og:image:${dimension}" content="${image.readUInt32BE(offset)}"`
        )
      )
    }
    await applySiteMetadata(
      output,
      fileURLToPath(new URL('../', import.meta.url))
    )
    assert.equal(
      await readFile(path.join(output, 'sitemap.xml'), 'utf8'),
      sitemap
    )
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})

test('copies public docs sources and excludes comparison and research canaries', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'graphspotlight-docs-'))
  try {
    const source = path.join(root, 'docs')
    const output = path.join(root, 'site/docs')
    const excluded = [
      'compare/yfiles.md',
      'compare/ogma.md',
      'research/private-canary.md',
      'private/private-canary.json',
      'guides/raw-exports/private-canary.csv',
      'library-exports/private-canary.txt',
      'evidence/private-canary.md',
      'task-plans/private-canary.md'
    ]
    const publicFile = 'guides/layouts.md'
    for (const file of [publicFile, ...excluded]) {
      await mkdir(path.dirname(path.join(source, file)), { recursive: true })
      await writeFile(path.join(source, file), file)
    }

    await copyDocumentationSources(source, output)

    assert.equal(
      await readFile(path.join(output, publicFile), 'utf8'),
      publicFile
    )
    for (const file of excluded) {
      await assert.rejects(readFile(path.join(output, file)), {
        code: 'ENOENT'
      })
    }
    assert.ok(siteDocsBuildExclusions.includes('**/research/**'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
