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
    'docs/.vitepress/index.html',
    'docs/../secret.html',
    'blog/demos/stable-update/index.html',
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
  assert.equal(isSitemapRoute('index.html'), true)
  assert.equal(canonicalFor('index.html'), `${SITE_ORIGIN}/`)
  assert.equal(canonicalFor('gallery/index.html'), `${SITE_ORIGIN}/gallery/`)
  assert.equal(canonicalFor('docs/index.html'), `${SITE_ORIGIN}/docs/`)
})

test('publishes blog pages and describes a post as an article', () => {
  for (const file of ['blog/index.html', 'blog/a-post/index.html']) {
    assert.equal(isPublicHtml(file), true, file)
    assert.equal(isSitemapRoute(file), true, file)
  }
  const file = 'blog/a-post/index.html'
  const article = {
    published: '2026-12-23',
    topic: 'Layouts',
    card: {
      path: '/blog/social/a-post-0123abcd.png',
      alt: 'A graph',
      width: '1200',
      height: '675'
    }
  }
  const result = withMetadata(page, file, article)
  assert.equal(withMetadata(result, file, article), result)
  for (const [property, content] of Object.entries({
    'og:type': 'article',
    'article:published_time': '2026-12-23',
    'article:section': 'Layouts',
    'og:url': `${SITE_ORIGIN}/blog/a-post/`,
    'og:image': `${SITE_ORIGIN}/blog/social/a-post-0123abcd.png`,
    'og:image:alt': 'A graph'
  }))
    assert.ok(
      result.includes(`property="${property}" content="${content}"`),
      property
    )
  assert.match(
    withMetadata(page, 'blog/index.html'),
    /property="og:type" content="website"/
  )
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
    assert.equal([...sitemap.matchAll(/<loc>/g)].length, 5)
    assert.doesNotMatch(sitemap, /evidence|source|classes|private/)
    assert.equal(
      await readFile(path.join(output, 'docs/evidence/run/index.html'), 'utf8'),
      page
    )
    const icon = await readFile(path.join(output, 'favicon.svg'), 'utf8')
    assert.match(icon, /<svg/)
    assert.match(icon, /prefers-color-scheme:\s*dark/)
    const fallback = await readFile(path.join(output, 'favicon.png'))
    assert.equal(fallback.toString('ascii', 1, 4), 'PNG')
    assert.equal(fallback.readUInt32BE(16), 32)
    assert.equal(fallback.readUInt32BE(20), 32)
    for (const file of files.filter(isPublicHtml)) {
      const html = await readFile(path.join(output, file), 'utf8')
      assert.deepEqual(
        [...html.matchAll(/<link rel="icon"[^>]+href="([^"]+)"/g)].map(
          (m) => m[1]
        ),
        ['/favicon.png', '/favicon.svg'],
        file
      )
    }
    const image = await readFile(path.join(output, 'social/gallery.png'))
    assert.deepEqual(
      image.subarray(0, 8),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
    const socialHtml = await readFile(
      path.join(output, 'gallery/index.html'),
      'utf8'
    )
    for (const route of ['index.html', 'gallery/index.html']) {
      const html = await readFile(path.join(output, route), 'utf8')
      assert.ok(
        html.includes(
          `property="og:image" content="${SITE_ORIGIN}/social/gallery.png"`
        )
      )
      assert.ok(
        html.includes(
          `name="twitter:image" content="${SITE_ORIGIN}/social/gallery.png"`
        )
      )
      assert.match(html, /og:image:alt" content="[^"]+269 npm packages"/)
    }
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

test('the preview filter can remove Compare from the VitePress navigation', async () => {
  const config = await readFile(
    new URL('../docs/.vitepress/config.ts', import.meta.url),
    'utf8'
  )
  // The preview overlay removes this exact line before VitePress builds.
  const entry = "      { text: 'Compare', link: '/compare/' },\n"
  assert.ok(config.includes(entry))
  assert.doesNotMatch(config.replace(entry, ''), /['"]\/compare\/['"]/)
})
