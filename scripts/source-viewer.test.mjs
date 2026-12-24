import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  sourceContext,
  sourceLanguage,
  sourceViewerHref,
  writeSourceViewers
} from './source-viewer.mjs'

const manifest = {
  examples: [
    {
      title: 'Dependency Explorer',
      path: 'examples/react/explorer',
      sourcePath: 'examples/react/explorer/src/main.tsx',
      guidePath: '/docs/guides/dependency-explorer.html'
    }
  ]
}
const revision = 'a'.repeat(40)

test('viewer pages sit next to their raw files', () => {
  assert.equal(
    sourceViewerHref('/source/examples/a/src/main.ts'),
    '/source/examples/a/src/main.ts.html'
  )
  assert.equal(sourceLanguage('x/index.html.txt'), 'html')
  assert.equal(sourceLanguage('x/main.tsx'), 'tsx')
  assert.equal(sourceLanguage('x/LICENSE'), 'text')
})

test('supporting and revision-pinned files find their example', () => {
  const support = sourceContext('examples/react/explorer/src/data.ts', manifest)
  assert.equal(support.example.href, '/react/explorer/index.html')
  assert.equal(support.pinned, false)
  const pinned = sourceContext(
    `revisions/${revision}/examples/react/explorer/src/main.tsx`,
    manifest
  )
  assert.equal(pinned.pinned, true)
  assert.equal(pinned.repositoryPath, 'examples/react/explorer/src/main.tsx')
  assert.equal(sourceContext('scripts/x.mjs', manifest).example, undefined)
})

test('renders highlighted, numbered, escaped pages and keeps raw bytes', async () => {
  const site = await mkdtemp(path.join(os.tmpdir(), 'graphora-source-'))
  try {
    const raw = path.join(site, 'source/examples/react/explorer/src/main.tsx')
    const text = 'const a = "<b>"\n// </script>\nexport { a }\n'
    await mkdir(path.dirname(raw), { recursive: true })
    await writeFile(raw, text)
    assert.equal(
      await writeSourceViewers({ siteRoot: site, manifest, revision }),
      1
    )
    assert.equal(await readFile(raw, 'utf8'), text)
    const html = await readFile(raw + '.html', 'utf8')
    assert.match(html, /<title>main\.tsx · GraphSpotlight source<\/title>/)
    assert.match(html, /href="\/react\/explorer\/index\.html"/)
    assert.match(html, /Back to Dependency Explorer/)
    assert.match(html, /href="\/docs\/guides\/dependency-explorer\.html"/)
    assert.match(
      html,
      /href="\/source\/examples\/react\/explorer\/src\/main\.tsx" data-raw-source/
    )
    assert.match(html, /id="L3"/)
    assert.doesNotMatch(html, /id="L4"/)
    assert.doesNotMatch(html, /<b>|<\/script>\n/)
    assert.match(html, /aaaaaaa/)
    const css = await readFile(path.join(site, 'source-viewer.css'), 'utf8')
    // One dark code panel in both appearances, with readable comments.
    assert.match(css, /\.sv-\w+\{color:/)
    assert.match(css, /color:var\(--code-comment\)/)
  } finally {
    await rm(site, { recursive: true, force: true })
  }
})
