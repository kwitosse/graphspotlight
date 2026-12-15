import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

// Build both routes from one Vite entry. Share the real graph, controls and
// previews without shipping the catalog markup or its controller on Home.
function replaceSection(html, name, replacement) {
  const start = '<!-- gallery-' + name + ' -->'
  const end = '<!-- /gallery-' + name + ' -->'
  const from = html.indexOf(start)
  const to = html.indexOf(end)
  if (from < 0 || to < from) throw new Error('Missing gallery section: ' + name)
  return html.slice(0, from) + replacement + html.slice(to + end.length)
}

const intro = `
  <h1 id="hero-title" tabindex="-1">Turn connected data into a map you can <em>explore.</em></h1>
  <p class="hero-lede">GraphSpotlight is a TypeScript library for interactive graph visualization. Use its engine and Canvas renderer to lay out, style and explore networks in React or plain JavaScript.</p>`

const details = `
  <section class="home-details" aria-labelledby="how">
    <div>
      <h2 id="how">Built from the ground up</h2>
      <p>We built the graph engine and Canvas renderer. You can also use layouts powered by Dagre or D3 and connect a MapLibre map.</p>
      <a href="../docs/concepts/how-it-works.html">How it works →</a>
    </div>
    <div>
      <h2>Building a tool for your team?</h2>
      <p>Add a dependency map or route explorer to your app. <a href="/docs/getting-started/isolated-consumers.html#run-the-starter-in-a-new-project">Install the npm alpha</a> or try the demos.</p>
      <a href="../docs/">Read the docs →</a>
    </div>
  </section>`

export async function writeHome(output) {
  const file = path.join(output, 'gallery/index.html')
  const gallery = await readFile(file, 'utf8')
  const compact = replaceSection(
    replaceSection(gallery, 'intro', intro),
    'details',
    details
  )
  // The public preview can exclude comparison guides. Use the rendered
  // overview as the source of links, never a separate release switch.
  const docs = await readFile(path.join(output, 'docs/index.html'), 'utf8')
  const compare =
    docs.match(/<nav class="compare-links"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? ''
  for (const [, href] of compare.matchAll(/href="([^"]+)"/g)) {
    if (!existsSync(path.join(output, href)))
      throw new Error('Missing comparison: ' + href)
  }
  const home = compact
    .replace('<body>', '<body class="home">')
    .replace('href="#example-search"', 'href="#hero-title"')
    .replace('Skip to example search', 'Skip to overview')
    .replace('href="#quickstart"', 'href="../docs/getting-started/"')
    .replaceAll('href="#examples"', 'href="../gallery/#examples"')
    .replaceAll('href="../', 'href="./')
    .replaceAll('"./assets/', '"./gallery/assets/')
    .replace('</footer>', () => compare + '</footer>')
  await writeFile(path.join(output, 'index.html'), home)
}
