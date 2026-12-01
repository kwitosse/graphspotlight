import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRootRecoveryPage } from './recovery-page.mjs'

const main =
  '<main class="missing-page" aria-labelledby="title"><h1 id="title">Missing</h1><a href="/docs/api/tasks.html">Tasks</a></main>'
const page =
  '<head><link rel="preload stylesheet" href="/docs/assets/style.css" as="style"><script type="module" src="/docs/assets/app.js"></script></head><body><div id="app"></div><noscript><div class="Layout"><button>Search</button>' +
  main +
  '</div></noscript></body>'

test('root recovery reuses themed content and styles without starting the Docs router', () => {
  const result = createRootRecoveryPage(page)
  assert.ok(result.includes(main))
  assert.ok(result.includes('<title>Page not found | GraphSpotlight</title>'))
  assert.ok(
    result.includes(
      '<link rel="icon" type="image/svg+xml" href="/favicon.svg">'
    )
  )
  for (const mode of ['light', 'dark'])
    assert.ok(
      result.includes(
        `src="/docs/brand/lockup-${mode}.svg" width="431" height="64" alt="GraphSpotlight"`
      )
    )
  assert.match(result, /href="\/docs\/assets\/style.css"/)
  assert.match(result, /name="robots" content="noindex"/)
  assert.doesNotMatch(
    result,
    /<script[^>]*(type="module"|src=)|<button|id="app"|<noscript/
  )
  assert.equal(result.match(/<script/g)?.length, 1)
  assert.match(result, /graphora:appearance:v1/)
  assert.match(
    result,
    /class="missing-page-brand" href="\/"|href="\/" class="missing-page-brand"/
  )
})

test('fails on missing themed content or relative stylesheet paths', () => {
  assert.throws(
    () => createRootRecoveryPage(page.replace('<noscript>', '<div>')),
    /noscript recovery/
  )
  assert.throws(
    () =>
      createRootRecoveryPage(
        page.replace('/docs/assets/style.css', './assets/style.css')
      ),
    /absolute/
  )
})
