import { readFileSync } from 'node:fs'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { appearanceHead } from './product-appearance-head.mjs'

const siteLinks = JSON.parse(
  readFileSync(
    new URL('../examples/shared/site-links.json', import.meta.url),
    'utf8'
  )
)

// Shared by the two static reading surfaces. Keep generated TypeDoc files in
// docs/ pristine and apply the product shell only when assembling the site.
export const readerHead =
  `<script>${appearanceHead('docs')};document.documentElement.dataset.theme=document.documentElement.dataset.graphoraTheme</script>` +
  '<link rel="preload" href="/fonts/familjen-grotesk.woff2" as="font" type="font/woff2" crossorigin>' +
  '<link rel="stylesheet" href="/api-appearance.css">' +
  '<script defer src="/api-appearance.js"></script>'

// The header of Home, the blog and Docs. Without JavaScript the menu button
// stays hidden and the links wrap.
export function readerNavigation(api = false, root = '/') {
  return `<div class="reader-nav">
    <a class="reader-brand" href="${root}" aria-label="GraphSpotlight home">
      <img width="431" height="64" src="${root}docs/brand/lockup-light.svg" alt="" />
      <img width="431" height="64" src="${root}docs/brand/lockup-dark.svg" alt="" />
    </a>
    <button class="reader-menu" type="button" aria-expanded="false" aria-controls="site-menu" hidden><span class="menu-icon" aria-hidden="true"></span>Menu</button>
    <nav id="site-menu" class="reader-links" aria-label="Primary">
      ${siteLinks.map(({ label, path }) => `<a href="${root}${path}"${api && label === 'API' ? ' aria-current="location"' : ''}>${label}</a>`).join('')}
    </nav>
    <a class="reader-start" href="${root}docs/getting-started/">Get started</a>
    <div class="reader-mode" title="Appearance"><span aria-hidden="true">Appearance</span><select aria-label="Appearance" class="reader-appearance" hidden>
      <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
    </select></div>
  </div>`
}

const intro = `<p class="api-intro">Look up a symbol, check its parameters or follow a return type. Start with
<a href="functions/_graphspotlight_engine.createGraphEngine.html">createGraphEngine</a>
to mount a graph, or <a href="/docs/api/tasks.html">browse by task</a>.</p>`

export function styleApiPage(html, index, root = '/') {
  if (html.includes('href="/api-appearance.css"')) return html
  const result = html
    .replace('</head>', readerHead + '</head>')
    // One shared preference drives both the site and TypeDoc's syntax colors.
    .replace(
      'document.documentElement.dataset.theme = localStorage.getItem("tsd-theme") || "os";',
      ''
    )
    .replace(/<div class="tsd-theme-toggle">[\s\S]*?<\/div>/, '')
    .replace(
      '<header class="tsd-page-toolbar">',
      '<a class="reader-skip" href="#api-content">Skip to API content</a><header class="tsd-page-toolbar">'
    )
    .replace(
      /<a href="[^"]+" class="title">GraphSpotlight API<\/a>\s*<div id="tsd-toolbar-links"><\/div>/,
      readerNavigation(true, root)
    )
    // TypeDoc only binds pointer events to its menu link. Use a button
    // and keep the original sidebar, including its generated symbol tree.
    .replace(
      /<a href="#" class="tsd-widget menu" id="tsd-toolbar-menu-trigger" data-toggle="menu" aria-label="Menu">([\s\S]*?)<\/a>/,
      '<button class="tsd-widget menu" id="tsd-toolbar-menu-trigger" aria-controls="api-menu" aria-expanded="false">$1API menu</button>'
    )
    .replace(
      '<div class="col-sidebar">',
      '<div class="col-sidebar" id="api-menu"><button class="reader-close">Close menu</button>'
    )
    .replace(
      '<div class="col-content">',
      '<div class="col-content" id="api-content" role="main" tabindex="-1">'
    )
    .replace('<h3>On This Page</h3>', '<h3>On this page</h3>')
    .replace(
      'placeholder="Search the docs"',
      'placeholder="Search API symbols"'
    )
  if (
    !result.includes('class="reader-nav"') ||
    !result.includes('id="api-content"') ||
    !result.includes('aria-controls="api-menu"') ||
    !result.includes('id="api-menu"') ||
    result.includes('id="tsd-theme"')
  ) {
    throw new Error(
      'Review product navigation for the current TypeDoc template'
    )
  }
  return index
    ? result
        .replace('<body>', '<body class="api-index">')
        .replace(
          '<h1>GraphSpotlight API</h1>',
          '<h1>GraphSpotlight API</h1>' + intro
        )
    : result
}

// TypeDoc writes one numbered color per token and theme. Give its examples the
// github-dark colors of the code panels in the guides.
const tokenColors = {
  '#c586c0': '#f97583',
  '#569cd6': '#f97583',
  '#d4d4d4': '#e1e4e8',
  '#9cdcfe': '#e1e4e8',
  '#ce9178': '#9ecbff',
  '#d16969': '#9ecbff',
  '#4fc1ff': '#79b8ff',
  '#b5cea8': '#79b8ff',
  '#4ec9b0': '#b392f0',
  '#dcdcaa': '#b392f0',
  '#6a9955': '#a1adbf',
  '#808080': '#a1adbf'
}
export function apiCodeColors(highlight) {
  const colors = [...highlight.matchAll(/--dark-hl-(\d+): (#[\da-f]{6});/gi)]
  return `\n:is(.tsd-panel, .tsd-typography) pre {\n${colors
    .map(
      ([, id, color]) =>
        `  --hl-${id}: ${tokenColors[color.toLowerCase()] ?? color};\n`
    )
    .join('')}}\n`
}

export async function applyApiAppearance(siteRoot) {
  const reference = path.join(siteRoot, 'docs/api/reference')
  const bundle = await build({
    entryPoints: [
      fileURLToPath(new URL('./api-appearance.client.js', import.meta.url))
    ],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true
  })
  await writeFile(
    path.join(siteRoot, 'api-appearance.js'),
    bundle.outputFiles[0].contents
  )
  await writeFile(
    path.join(siteRoot, 'api-appearance.css'),
    (await readFile(
      new URL('../examples/shared/product.css', import.meta.url),
      'utf8'
    )) +
      (await readFile(
        new URL('./api-appearance.css', import.meta.url),
        'utf8'
      )) +
      apiCodeColors(
        await readFile(path.join(reference, 'assets/highlight.css'), 'utf8')
      )
  )
  for (const file of await readdir(reference, { recursive: true })) {
    if (!file.endsWith('.html')) continue
    const target = path.join(reference, file)
    await writeFile(
      target,
      styleApiPage(
        await readFile(target, 'utf8'),
        file === 'index.html',
        '../'.repeat(2 + file.split(path.sep).length)
      )
    )
  }
}
