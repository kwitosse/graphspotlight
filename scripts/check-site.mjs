import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import {
  canonicalFor,
  isPublicHtml,
  isSitemapRoute,
  SITE_ORIGIN
} from './site-metadata.mjs'
import { fileURLToPath, URL } from 'node:url'
import { createRequestQueue } from './public-requests.mjs'

import { assertSiteBudget } from './site-budget.mjs'

// The same checks run against the exact local artifact and the public HTTPS site.
const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.join(root, 'dist/site')
const remote = process.argv[2]
const base = new URL(remote ?? 'https://artifact.invalid/')
if (!base.pathname.endsWith('/')) base.pathname += '/'

const checkedResources = new Set()
const checkedHtml = new Set()
const publicRequest = createRequestQueue(4)

function toUrl(relative) {
  return relative instanceof URL ? relative : new URL(relative, base)
}

function canonicalUrl(relative) {
  const url = toUrl(relative)
  url.hash = ''
  if (url.pathname.endsWith('/')) url.pathname += 'index.html'
  return url
}

function assertInsideSite(url, label) {
  assert.equal(
    url.origin,
    base.origin,
    `External resource passed to read: ${label}`
  )
  assert.ok(url.pathname.startsWith(base.pathname), `Escaping site: ${label}`)
}

async function read(relative) {
  const url = canonicalUrl(relative)
  assertInsideSite(url, String(relative))

  if (remote) {
    return publicRequest(async () => {
      const response = await globalThis.fetch(url, {
        signal: globalThis.AbortSignal.timeout(15000)
      })
      assert.equal(response.status, 200, `HTTP failure: ${url}`)
      return await response.text()
    })
  }

  const relativePath = decodeURIComponent(
    url.pathname.slice(base.pathname.length)
  )
  const filename = path.resolve(output, relativePath)
  const pathFromOutput = path.relative(output, filename)
  assert.ok(
    pathFromOutput !== '..' && !pathFromOutput.startsWith(`..${path.sep}`),
    `Escaping artifact: ${relative}`
  )
  assert.ok((await stat(filename)).isFile(), `Missing file: ${relativePath}`)
  return readFile(filename, 'utf8')
}

async function checkResource(relative) {
  const url = canonicalUrl(relative)
  if (checkedResources.has(url.href)) return
  checkedResources.add(url.href)
  await read(url)
}

async function checkHtml(relative) {
  const url = canonicalUrl(relative)
  if (checkedHtml.has(url.href)) return
  checkedHtml.add(url.href)

  const html = await read(url)
  assert.match(html, /<!doctype html>/i, `Not HTML: ${url.pathname}`)
  const route = url.pathname.slice(base.pathname.length)
  if (isPublicHtml(route)) {
    assert.equal([...html.matchAll(/rel="canonical"/g)].length, 1)
    assert.ok(
      html.includes(`rel="canonical" href="${canonicalFor(route)}"`),
      `Wrong canonical: ${route}`
    )
    assert.ok(
      html.includes(`property="og:url" content="${canonicalFor(route)}"`),
      `Wrong OG URL: ${route}`
    )
    const image = html.match(/property="og:image" content="([^"]+)"/)?.[1]
    if (/^blog\/[^/]+\/index\.html$/.test(route)) {
      assert.match(html, /property="og:type" content="article"/)
      assert.match(
        html,
        /property="article:published_time" content="\d{4}-\d{2}-\d{2}"/
      )
      const card = image?.replace(SITE_ORIGIN + '/', '')
      assert.match(
        card,
        /^blog\/social\/[a-z0-9-]+\.png$/,
        `Wrong social image: ${route}`
      )
      await checkResource(card)
    } else {
      const imageName =
        route === 'index.html' || route === 'gallery/index.html'
          ? 'gallery'
          : 'dependency-explorer'
      assert.equal(
        image,
        `${SITE_ORIGIN}/social/${imageName}.png`,
        `Missing social image: ${route}`
      )
    }
    assert.match(html, /rel="icon"[^>]+href="\/favicon.svg"/)
  }
  // The Storybook preview embeds recovery HTML as a JavaScript template.
  // Compare public href/src attributes without treating those strings as URLs.
  const markup = route.startsWith('storybook/')
    ? html.replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2')
    : html
  const links = [...markup.matchAll(/(?:src|href)=(?:"([^"]+)"|'([^']+)')/g)]
  const checkLink = async (match) => {
    const target = match[1] ?? match[2]
    if (
      target === '' ||
      target.startsWith('#') ||
      /^(?:data:|mailto:|tel:|javascript:|blob:)/.test(target)
    ) {
      return
    }

    const targetUrl = canonicalUrl(
      new URL(target.replaceAll('&amp;', '&'), url)
    )
    if (targetUrl.origin !== base.origin) return
    assertInsideSite(targetUrl, target)

    if (targetUrl.pathname.endsWith('.html')) {
      await checkHtml(targetUrl)
    } else {
      await checkResource(targetUrl)
    }
  }
  if (remote) await Promise.all(links.map(checkLink))
  else for (const link of links) await checkLink(link)
}

async function listFiles(directory, relative = '') {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryRelative = path.join(relative, entry.name)
    if (entry.isDirectory()) {
      files.push(
        ...(await listFiles(path.join(directory, entry.name), entryRelative))
      )
    } else if (entry.isFile()) {
      files.push(entryRelative)
    }
  }
  return files
}

async function sourceMarkdownFiles(directory, relative = '') {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryRelative = path.join(relative, entry.name)
    if (
      entryRelative === '.vitepress' ||
      entryRelative === path.join('api', 'reference')
    ) {
      continue
    }
    if (entry.isDirectory()) {
      files.push(
        ...(await sourceMarkdownFiles(
          path.join(directory, entry.name),
          entryRelative
        ))
      )
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(entryRelative)
    }
  }
  return files
}

const sitemap = await read('sitemap.xml')
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  (match) => match[1]
)
assert.ok(sitemapUrls.length > 0, 'Empty sitemap')
assert.equal(
  new Set(sitemapUrls).size,
  sitemapUrls.length,
  'Duplicate sitemap URL'
)
for (const href of sitemapUrls) {
  const url = new URL(href)
  assert.equal(url.origin, SITE_ORIGIN)
  assert.equal(url.search + url.hash, '')
  const route =
    url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '')
  assert.ok(isSitemapRoute(route), `Unapproved sitemap route: ${href}`)
  assert.equal(canonicalFor(route), href)
  await checkHtml(route)
}
await checkResource('social/dependency-explorer.png')
await checkResource('social/gallery.png')
if (!remote) {
  await assert.rejects(
    stat(path.join(output, 'docs/social-dependency-explorer.png')),
    { code: 'ENOENT' },
    'The social image must only be packaged at its canonical URL.'
  )
}
await checkResource('favicon.svg')

await checkHtml('index.html')
await checkHtml('gallery/index.html')
await checkHtml('blog/index.html')
await checkResource('blog/feed.xml')
await checkHtml('vue/standalone-2-7/index.html')
await checkHtml('storybook/index.html')
await checkHtml('storybook/iframe.html')
await checkResource('storybook/index.json')
await checkResource('storybook/coverage.json')
const docsHome = await read('docs/index.html')
assert.match(docsHome, /href="\/docs\/assets\//, 'Docs assets must use /docs/.')
assert.match(
  docsHome,
  /id="local-search"/,
  'Local documentation search is missing.'
)
await checkHtml('docs/index.html')

const catalogHtml = await read('docs/examples/index.html')
assert.match(catalogHtml, /Live demo/)
assert.match(catalogHtml, /View source/)
await checkHtml('docs/examples/index.html')

const apiOverview = await read('docs/api/README.html')
assert.match(
  apiOverview,
  /title="Copy Code"/,
  'Code copy controls are missing.'
)
await checkHtml('docs/api/reference/index.html')

const manifest = JSON.parse(await read('manifest.json'))
for (const example of manifest.examples) {
  await checkHtml(new URL(example.previewPath, new URL('gallery/', base)))
  await checkResource(`source/${example.sourcePath}`)
  // Readable viewer next to the raw file (VIS-11): highlighted, numbered,
  // linked back to the live example and to its raw bytes.
  const viewer = await read(`source/${example.sourcePath}.html`)
  assert.ok(
    viewer.includes(`href="/source/${example.sourcePath}" data-raw-source`),
    `Source viewer lacks its raw link: ${example.sourcePath}`
  )
  assert.match(viewer, /class="line" id="L1"/)
  assert.match(viewer, /class="source-back" href="\/[^"]+\/index\.html"/)
  await checkHtml(`source/${example.sourcePath}.html`)
}
await checkResource('source-viewer.css')
await checkResource('source-viewer.js')

await checkHtml(new URL('react/explorer/index.html?dataset=workspace', base))
for (const sourcePath of [
  'examples/shared/product-appearance.ts',
  'examples/shared/product-paint.ts',
  'examples/shared/product-renderer.ts',
  'examples/shared/product.css',
  'scripts/product-appearance-head.mjs',
  'examples/react/explorer/src/data.ts',
  'examples/react/explorer/src/workspace-data.ts',
  'examples/react/explorer/src/workspace-dependencies.json',
  'scripts/workspace-dependency-dataset.mjs',
  'scripts/capture-workspace-showcase.mjs',
  'scripts/capture-social-image.mjs',
  'examples/shared/export-frame.ts',
  'examples/shared/saved-query-demo.ts',
  'examples/shared/saved-query-demo.css',
  'examples/shared/graph-query-builder.ts',
  'examples/shared/saved-query-view.ts',
  'examples/shared/investigation-data.ts',
  'examples/shared/saved-queries.vite.config.ts',
  'examples/vanilla/documentation-references/src/data.ts',
  'examples/vanilla/documentation-references/src/dataset.json',
  'examples/vanilla/documentation-references/src/style.css',
  'examples/vanilla/documentation-references/scripts/dataset.mjs',
  'examples/vanilla/documentation-references/README.md',
  'examples/shared/graph-table.ts',
  'examples/shared/graph-table.css',
  'examples/vanilla/integration-inspector/tsconfig.json',
  'examples/vanilla/integration-inspector/src/main.ts',
  'examples/vanilla/integration-inspector/src/inspector.ts',
  'examples/vanilla/integration-inspector/src/fixture.ts',
  'examples/vanilla/integration-inspector/src/reproduction.ts',
  'examples/vanilla/integration-inspector/src/style.css',
  'scripts/support-reproduction/fixture.ts'
]) {
  await checkResource(`source/${sourcePath}`)
  if (!remote) {
    assert.equal(
      await read(`source/${sourcePath}`),
      await readFile(path.join(root, sourcePath), 'utf8'),
      `Public example source drift: ${sourcePath}`
    )
  }
}

const inspectorHtmlSource =
  'source/examples/vanilla/integration-inspector/index.html.txt'
await checkResource(inspectorHtmlSource)
if (!remote) {
  assert.equal(
    await read(inspectorHtmlSource),
    await readFile(
      path.join(root, 'examples/vanilla/integration-inspector/index.html'),
      'utf8'
    ),
    'Public inspector HTML source drift'
  )
}

for (const name of await sourceMarkdownFiles(path.join(root, 'docs'))) {
  const source = await readFile(path.join(root, 'docs', name), 'utf8')
  assert.equal(
    await read(`docs/${name}`),
    source,
    `Legacy Markdown drift: ${name}`
  )
}

for (const route of [
  'docs/getting-started/index.html',
  'docs/getting-started/vanilla.html',
  'docs/getting-started/react.html',
  'docs/guides/layouts.html',
  'docs/guides/styling.html',
  'docs/guides/interactions.html',
  'docs/guides/dependency-explorer.html',
  'docs/troubleshooting.html',
  'docs/project-status.html',
  'docs/roadmap.html',
  'docs/contributing.html',
  'docs/releases.html',
  'docs/changelog.html'
]) {
  await checkHtml(route)
}

// An unresolved Markdown include can render an empty page without dead links.
const changelogHtml = await read('docs/changelog.html')
assert.match(changelogHtml, /Compatibility preparation \(unreleased\)/)
assert.doesNotMatch(changelogHtml, /<!--\s*@include:/)

if (!remote) {
  const files = await listFiles(output)
  assert.ok(
    files.length <= 10_000,
    `Artifact has ${files.length} files; limit is 10000.`
  )
  assert.ok(
    files.every((name) =>
      name.split(path.sep).every((component) => !component.startsWith('.'))
    ),
    'Artifact contains a hidden path component.'
  )
  // deploy/nginx.conf serves hashed-looking names below assets/ as immutable
  // (PERF-09). Vite and VitePress hash what they emit there; the only way to
  // place a hand-written file there is a public/assets/ source directory.
  // TypeDoc's unhashed docs/api/reference/assets/ is excluded in the vhost.
  const immutableAsset =
    /(?:^|\/)assets\/(?:[^/]+\/)*[^/]+[.-][A-Za-z0-9_-]{8}\.(?:mjs|js|css|woff2?|webp|png|jpe?g|svg|json|wasm)$/
  assert.ok(
    files.some((name) => immutableAsset.test(name.split(path.sep).join('/'))),
    'Expected content-hashed assets for the immutable cache rule.'
  )
  const publicAssets = []
  const findPublicAssets = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules') continue
      const child = path.join(directory, entry.name)
      if (entry.name === 'assets' && path.basename(directory) === 'public')
        publicAssets.push(path.relative(root, child))
      else await findPublicAssets(child)
    }
  }
  for (const directory of ['docs', 'examples'])
    await findPublicAssets(path.join(root, directory))
  assert.deepEqual(
    publicAssets,
    [],
    'public/assets/ would publish unhashed files under the immutable cache rule.'
  )

  let totalBytes = 0
  for (const name of files) {
    totalBytes += (await stat(path.join(output, name))).size
    if (name.endsWith('.html')) await checkHtml(name)
  }
  assertSiteBudget(totalBytes)
}

const revision = (await read('revision.txt')).trim()
assert.match(revision, /^(local|[a-f0-9]{40})$/)
if (process.env.GRAPHORA_REVISION) {
  assert.equal(
    revision,
    process.env.GRAPHORA_REVISION,
    'Wrong deployed revision'
  )
}
process.stdout.write(
  `Site verified: landing, docs, local search, API, ${manifest.examples.length} previews, assets, sources and legacy Markdown; revision ${revision}\n`
)
