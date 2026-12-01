import { appearanceHead } from './product-appearance-head.mjs'

// Root error responses must not boot the /docs/-based VitePress router: a
// missing URL outside that base can otherwise resolve to an unrelated real page.
// Reuse the actual themed noscript content, without a second copy of its text.
// The only script is the classic appearance head shared with Docs, so a stored
// or system dark preference applies before first paint.
export function createRootRecoveryPage(docs404) {
  const fallback = docs404.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1]
  const main = fallback?.match(
    /<main\b[^>]*class="missing-page"[^>]*>[\s\S]*?<\/main>/
  )?.[0]
  const styles = [...docs404.matchAll(/<link\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => /rel="[^"]*stylesheet/.test(tag))
  if (!main || !styles.length)
    throw new Error(
      'Built Docs 404 must contain themed noscript recovery and styles'
    )
  if (styles.some((tag) => !/href="\/docs\//.test(tag)))
    throw new Error('Recovery styles must use absolute /docs/ asset paths')
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex">' +
    '<title>Page not found | GraphSpotlight</title>' +
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg">' +
    `<script>${appearanceHead('docs')}</script>` +
    styles.join('') +
    '</head><body>' +
    '<header class="missing-page-header"><a href="/" class="missing-page-brand">' +
    '<img class="brand-signature light" src="/docs/brand/lockup-light.svg" width="431" height="64" alt="GraphSpotlight">' +
    '<img class="brand-signature dark" src="/docs/brand/lockup-dark.svg" width="431" height="64" alt="GraphSpotlight"></a>' +
    '<a href="/gallery/">Examples</a><a href="/docs/">Docs</a></header>' +
    main +
    '</body></html>\n'
  )
}
