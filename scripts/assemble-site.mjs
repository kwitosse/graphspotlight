import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { firstGraphSources, quickStartSources } from './quick-start-sources.mjs'
import { standaloneDemos } from './storybook-inventory.mjs'
import { applyApiAppearance } from './api-appearance.mjs'
import { appearanceHead } from './product-appearance-head.mjs'
import { renderDemoContext } from './demo-context.mjs'
import { writeSiteAgentDocs } from './agent-docs.mjs'
import { writeHome } from './site-home.mjs'
import { applySiteMetadata, SITE_ORIGIN } from './site-metadata.mjs'
import { buildBlog, loadPosts } from '../blog/build.mjs'
import { createRootRecoveryPage } from './recovery-page.mjs'
import { sourceViewerHref, writeSourceViewers } from './source-viewer.mjs'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.join(root, 'dist/site')
const docsSource = path.join(root, 'docs')
const docsBuild = path.join(root, 'dist/docs')
const examplesBuild = path.join(root, 'dist/examples')
const firstGraphBuild = path.join(root, 'dist/first-graph-site')
const revision =
  process.env.GRAPHORA_REVISION ??
  execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  }).trim()

if (!/^(local|[a-f0-9]{40})$/.test(revision)) {
  throw new Error('GRAPHORA_REVISION must be local or a full Git commit SHA.')
}

await rm(output, { recursive: true, force: true })
await cp(examplesBuild, output, {
  recursive: true,
  // Standalone builds can also be run individually in the workspace.
  filter: (source) =>
    !/^(vanilla|react)[\\/](first-graph|quick-start)$/.test(
      path.relative(examplesBuild, source)
    )
})
await cp(firstGraphBuild, output, { recursive: true })
await cp(path.join(root, 'dist/storybook'), path.join(output, 'storybook'), {
  recursive: true
})
await cp(docsBuild, path.join(output, 'docs'), {
  recursive: true
})
await cp(
  path.join(docsSource, 'api/reference'),
  path.join(output, 'docs/api/reference'),
  { recursive: true }
)
await applyApiAppearance(output)
// Outside /docs/, never start its base-specific router on a missing URL.
await writeFile(
  path.join(output, '404.html'),
  createRootRecoveryPage(
    await readFile(path.join(docsBuild, '404.html'), 'utf8')
  )
)
await copyDocumentationSources(docsSource)
const { path: repository } = JSON.parse(
  await readFile(
    new URL('../examples/shared/site-links.json', import.meta.url),
    'utf8'
  )
).find(({ label }) => label === 'GitHub')
const manifest = JSON.parse(
  await readFile(path.join(root, 'examples/manifest.json'), 'utf8')
)
await writeFile(
  path.join(output, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
)
// The recipe pages intentionally have no shared CSS dependency when copied.
const sharedStyle = (name) =>
  readFile(path.join(root, 'examples/shared', name), 'utf8')
await writeFile(
  path.join(output, 'demo-page.css'),
  (await sharedStyle('product.css')) +
    '\n' +
    (await sharedStyle('demo-page.css'))
)
await cp(
  path.join(root, 'examples/shared/standalone.css'),
  path.join(output, 'standalone.css')
)
const galleryReturnScript = await readFile(
  path.join(root, 'examples/shared/gallery-return.js'),
  'utf8'
)
const demoMenuScript = await readFile(
  path.join(root, 'examples/shared/demo-menu.js'),
  'utf8'
)
const destinations = new Map(
  manifest.examples.map(({ id, previewPath }) => [
    id,
    '/' + previewPath.slice(3)
  ])
)
function exampleTitle(id) {
  const example = manifest.examples.find((entry) => entry.id === id)
  if (!example) throw new Error('Missing gallery example: ' + id)
  return example.title
}
function exampleHref(id) {
  const href = destinations.get(id)
  if (!href) throw new Error('Missing gallery example: ' + id)
  return href
}
const tour = JSON.parse(
  await readFile(path.join(root, 'examples/gallery/tour.json'), 'utf8')
).map((step) => ({ ...step, href: exampleHref(step.id) + '?tour=1' }))

const readingOrder = JSON.parse(
  await readFile(path.join(root, 'examples/gallery/chapters.json'), 'utf8')
).flatMap(({ id: chapter, label, examples }) =>
  examples.map((id, i) => ({
    id,
    title: exampleTitle(id),
    chapter,
    label,
    position: i + 1,
    total: examples.length
  }))
)

function chapterFooter(id) {
  const index = readingOrder.findIndex((entry) => entry.id === id)
  if (index < 0) return ''
  const current = readingOrder[index]
  function link(entry, rel) {
    if (!entry) return ''
    const label =
      rel === 'prev'
        ? 'Previous'
        : entry.chapter === current.chapter
          ? 'Next'
          : 'Next chapter'
    return `<a href="${exampleHref(entry.id)}" rel="${rel}"><span>${label}</span>${escapeHtml(entry.title)}</a>`
  }
  return `<nav class="chapter-footer" aria-label="Continue exploring examples">
    <a class="chapter-index" href="/gallery/?task=${current.chapter}#examples">${escapeHtml(current.label)}, example ${current.position} of ${current.total}</a>
    ${link(readingOrder[index + 1], 'next')}${link(readingOrder[index - 1], 'prev')}
  </nav>`
}

function tourPanel(id) {
  const index = tour.findIndex((step) => step.id === id)
  if (index < 0) return ''
  const step = tour[index]
  const next = tour[index + 1]
  const previous = tour[index - 1]
  return `<div class="tour-step">
    <div><span class="step-index">Step ${index + 1} of ${tour.length}</span><b>${escapeHtml(step.goal)}</b>
    <p>${escapeHtml(step.action)}</p></div>
    <nav aria-label="Graph tour">
      <a href="/gallery/#examples">Exit tour</a>
      ${previous ? `<a href="${previous.href}" rel="prev">Back</a>` : ''}
      ${next ? `<a href="${next.href}" rel="next">Next: ${escapeHtml(next.label)}</a>` : '<a href="/playground/index.html">Try your data</a>'}
    </nav>
  </div>
  <script>if(new URLSearchParams(location.search).get('tour')==='1')document.documentElement.dataset.guidedTour=''</script>`
}

const recipes = {
  'quick-start': quickStartSources,
  'first-graph': firstGraphSources
}
const sourcePairs = Object.keys(recipes)
  .map((recipe) =>
    manifest.examples.filter(({ id }) =>
      [`vanilla-${recipe}`, `react-${recipe}`].includes(id)
    )
  )
  .filter((pair) => pair.length === 2)
if (sourcePairs.length) {
  await cp(
    path.join(root, 'examples/shared/demo-source-panel.js'),
    path.join(output, 'demo-source-panel.js')
  )
}
for (const example of manifest.examples) {
  const previewFile = path.join(
    output,
    example.path.replace(/^examples\//, ''),
    'index.html'
  )
  const guidePath = example.guidePath ?? '/docs/examples/'
  if (!/^\/docs\/[a-z0-9/.-]+(?:\.html|\/)$/.test(guidePath)) {
    throw new Error(`Invalid example guide path: ${guidePath}`)
  }
  if (/(first-graph|quick-start)$/.test(example.path)) {
    // The docs already provide navigation around these embedded views.
    const embed = await readFile(previewFile, 'utf8')
    // A finger that starts on an embedded graph must still scroll the guide.
    await writeFile(
      path.join(path.dirname(previewFile), 'embed.html'),
      embed.replace(
        '</head>',
        '<style>.graph, .graph * { touch-action: pan-y !important }</style></head>'
      )
    )
  }
  const sourcePair = sourcePairs.find((pair) => pair.includes(example))
  const sourceHref = sourcePair
    ? revisionSourceHref(example)
    : '/source/' + example.sourcePath
  await addDemoIntroduction(previewFile, {
    id: example.id,
    context: renderDemoContext(example, root),
    title: example.path.endsWith('/quick-start') ? example.title : undefined,
    description: example.description,
    prompt: example.prompt,
    guidePath,
    // The readable viewer; the raw file stays at sourceHref.
    sourceHref: sourceViewerHref(sourceHref),
    sourcePanel: sourcePair ? renderSourcePanel(example, sourcePair) : ''
  })
  const destination = path.join(output, 'source', example.sourcePath)
  await mkdir(path.dirname(destination), { recursive: true })
  await cp(path.join(root, example.sourcePath), destination)
  if (sourcePair) {
    const revisionDestination = path.join(output, sourceHref.slice(1))
    await mkdir(path.dirname(revisionDestination), { recursive: true })
    await cp(destination, revisionDestination)
  }
}
for (const [recipe, sources] of Object.entries(recipes)) {
  for (const framework of ['vanilla', 'react']) {
    const directory = path.join(output, framework, recipe)
    const files = [...sources(framework), 'LICENSE']
    execFileSync('tar', ['-cf', path.join(directory, 'source.tar'), ...files], {
      cwd: root
    })
    execFileSync(
      'tar',
      ['-czf', path.join(directory, revisionArchiveName()), ...files],
      { cwd: root }
    )
  }
}
// The guides also link to demos that are outside the gallery manifest.
for (const demo of standaloneDemos) {
  await addDemoIntroduction(path.join(output, demo.previewPath.slice(3)), {
    id: demo.id,
    description: demo.description,
    prompt: demo.prompt,
    guidePath: demo.guidePath,
    sourceHref: sourceViewerHref('/source/' + demo.sourcePath)
  })
}
// Linked standalone consumers ship inside the geographic example build.
for (const framework of ['vanilla', 'react']) {
  await addDemoIntroduction(
    path.join(output, 'geo-maplibre/recipes', framework, 'index.html'),
    {
      description:
        framework === 'vanilla'
          ? 'Plot service locations from the nested JSON consumer recipe.'
          : 'Plot service locations from the mapped CSV consumer recipe.',
      prompt:
        'Select a location or a connection to see which original item was picked.',
      guidePath: '/docs/guides/geographic-infrastructure.html',
      sourceHref: '/geo-maplibre/source.tar'
    }
  )
}
// Publish the supporting source files linked from guides and examples.
for (const sourcePath of [
  'apps/storybook/src/recipes/network-outage.tsx',
  'apps/storybook/src/recipes/network-outage-model.ts',
  'apps/storybook/src/recipes/network-outage.css',
  'examples/vanilla/what-if/src/outage.tsx',
  'examples/angular/basic/src/main.ts',
  'examples/svelte/basic/src/App.svelte',
  'examples/svelte/basic/src/demo-bindings.ts',
  'examples/angular/building-blocks/src/main.ts',
  'examples/svelte/building-blocks/src/App.svelte',
  'examples/svelte/building-blocks/src/graphs.ts',
  'examples/vue/building-blocks/src/main.ts',
  'examples/angular/node-cards/src/main.ts',
  'examples/svelte/node-cards/src/App.svelte',
  'examples/svelte/node-cards/src/tables.ts',
  'examples/vue/node-cards/src/main.ts',
  'examples/shared/node-cards.css',
  'examples/vue/standalone-2.7/main.ts',
  'examples/vanilla/edge-editing/src/main.ts',
  'examples/vanilla/edge-editing/src/style.css',
  'examples/shared/dependency-flow-session.ts',
  'examples/shared/layout-update-demo.ts',
  'examples/shared/local-group-demo.ts',
  'examples/shared/product-appearance.ts',
  'examples/shared/product-paint.ts',
  'examples/shared/product-renderer.ts',
  'examples/shared/product.css',
  'scripts/product-appearance-head.mjs',
  'examples/playground/src/parse/index.ts',
  'examples/playground/src/parse/list.ts',
  'examples/playground/src/parse/table.ts',
  'examples/playground/src/parse/json.ts',
  'examples/playground/src/parse/detect.ts',
  'examples/playground/src/parse/diagram.ts',
  'examples/playground/src/parse/xml.ts',
  'examples/playground/src/presentation.ts',
  'examples/playground/src/code.ts',
  'examples/playground/src/share.ts',
  'examples/playground/src/GraphStage.tsx',
  'examples/templates/org-chart/org-chart-data.ts',
  'examples/templates/family-tree/family-tree.tsx',
  'examples/templates/family-tree/family-tree-data.ts',
  'examples/templates/network-plan/network-plan.tsx',
  'examples/templates/network-plan/network-plan-data.ts',
  'examples/templates/fraud-detection/fraud-detection.tsx',
  'examples/templates/fraud-detection/fraud-detection-data.ts',
  'examples/templates/company-ownership/company-ownership.tsx',
  'examples/templates/company-ownership/company-ownership-data.ts',
  'examples/templates/database-schema/database-schema.tsx',
  'examples/templates/database-schema/database-schema-data.ts',
  'examples/react/npm-explorer/src/registry.ts',
  'examples/react/npm-explorer/src/resolve.ts',
  'examples/react/npm-explorer/src/insights.ts',
  'examples/react/npm-explorer/src/project.ts',
  'examples/react/npm-explorer/src/rings.ts',
  'examples/react/npm-explorer/src/link.ts',
  'examples/react/npm-explorer/src/app.tsx',
  'examples/react/npm-explorer/src/search.tsx',
  'examples/react/npm-explorer/src/panel.tsx',
  'examples/react/repo-map/src/github.ts',
  'examples/react/repo-map/src/choose-files.ts',
  'examples/react/repo-map/src/imports.ts',
  'examples/react/repo-map/src/build-map.ts',
  'examples/react/repo-map/src/map-worker.ts',
  'examples/react/repo-map/src/insights.ts',
  'examples/react/repo-map/src/pack.ts',
  'examples/react/repo-map/src/folders-layer.ts',
  'examples/react/repo-map/src/local.ts',
  'examples/react/repo-map/src/link.ts',
  'examples/react/repo-map/src/app.tsx',
  'examples/react/repo-map/src/panel.tsx',
  'examples/react/agent-replay/src/session.ts',
  'examples/react/agent-replay/src/timeline.ts',
  'examples/react/agent-replay/src/layout.ts',
  'examples/react/agent-replay/src/player.ts',
  'examples/react/agent-replay/src/run.ts',
  'examples/react/agent-replay/src/app.tsx',
  'examples/react/agent-replay/src/panel.tsx',
  'examples/react/agent-replay/src/player-bar.tsx',
  'examples/react/npm-time-machine/src/history.ts',
  'examples/react/npm-time-machine/src/app.tsx',
  'examples/react/npm-time-machine/src/panel.tsx',
  'examples/react/npm-time-machine/update-data.mjs',
  'examples/react/fraud-investigation/src/case.ts',
  'examples/react/fraud-investigation/src/sample.ts',
  'examples/react/fraud-investigation/src/app.tsx',
  'examples/react/fraud-investigation/src/panel.tsx',
  'examples/react/fraud-investigation/src/tour.ts',
  'examples/react/fraud-investigation/src/kinds.tsx',
  'examples/react/dbt-lineage/src/manifest.ts',
  'examples/react/dbt-lineage/src/app.tsx',
  'examples/react/dbt-lineage/src/panel.tsx',
  'examples/react/dbt-lineage/src/search.tsx',
  'examples/react/graphify-viewer/src/read-graph.ts',
  'examples/react/graphify-viewer/src/folders.ts',
  'examples/react/graphify-viewer/src/open-large.ts',
  'examples/react/graphify-viewer/src/app.tsx',
  'examples/react/service-map/src/otlp.ts',
  'examples/react/service-map/src/service-map.ts',
  'examples/react/service-map/src/load.ts',
  'examples/react/service-map/src/outline.ts',
  'examples/react/service-map/src/sample.ts',
  'examples/react/service-map/src/app.tsx',
  'examples/react/service-map/src/detail-panel.tsx',
  'examples/react/service-map/src/context-menu.tsx',
  'examples/react/service-map/src/replay-bar.tsx',
  'examples/react/explorer/src/data.ts',
  'examples/react/explorer/src/workspace-data.ts',
  'examples/react/explorer/src/workspace-dependencies.json',
  'scripts/workspace-dependency-dataset.mjs',
  'scripts/capture-workspace-showcase.mjs',
  'scripts/capture-social-image.mjs',
  'examples/shared/export-frame.ts',
  'examples/shared/demo-fit.ts',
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
  'examples/vanilla/data-roundtrip/src/graphology-demo.ts',
  'examples/vanilla/integration-inspector/tsconfig.json',
  'examples/vanilla/integration-inspector/src/main.ts',
  'examples/vanilla/integration-inspector/src/inspector.ts',
  'examples/vanilla/integration-inspector/src/fixture.ts',
  'examples/vanilla/integration-inspector/src/reproduction.ts',
  'examples/vanilla/integration-inspector/src/style.css',
  'examples/vanilla/visual-recipes/src/style.css',
  'scripts/support-reproduction/fixture.ts'
]) {
  const destination = path.join(output, 'source', sourcePath)
  await mkdir(path.dirname(destination), { recursive: true })
  await cp(path.join(root, sourcePath), destination)
}
// Original HTML is source text, not a second runnable page with rebased links.
await cp(
  path.join(root, 'examples/vanilla/integration-inspector/index.html'),
  path.join(
    output,
    'source/examples/vanilla/integration-inspector/index.html.txt'
  )
)
const embedPaths = [
  ...manifest.examples.map(
    ({ path: preview }) => preview.replace(/^examples\//, '') + '/index.html'
  ),
  ...standaloneDemos.map(({ previewPath }) => previewPath.slice(3))
]
for (const route of embedPaths) {
  const file = path.join(output, route)
  const html = await readFile(file, 'utf8')
  const stylesheet = html.includes('href="/demo-page.css"')
    ? ''
    : '<link rel="stylesheet" href="/demo-page.css">'
  const flag =
    '<script>if(new URLSearchParams(location.search).get("view")==="storybook"&&parent!==window)document.documentElement.dataset.storybookEmbed=' +
    JSON.stringify(route.split('/').at(-2)) +
    '</script>'
  await writeFile(file, html.replace('</head>', flag + stylesheet + '</head>'))
}

const sourceViewers = await writeSourceViewers({
  siteRoot: output,
  manifest,
  revision
})
process.stdout.write(`Rendered ${sourceViewers} source viewer pages\n`)
await writeFile(path.join(output, 'revision.txt'), `${revision}\n`)
await writeHome(output, (await loadPosts()).posts)
const articles = await buildBlog({
  demos: path.join(root, 'dist/blog/demos'),
  output,
  home: await readFile(path.join(output, 'index.html'), 'utf8'),
  origin: SITE_ORIGIN
})
process.stdout.write(`Rendered ${articles.size} blog posts\n`)
await writeSiteAgentDocs(output)
await applySiteMetadata(output, root, articles)

process.stdout.write(`Assembled standalone site in ${output}\n`)

async function copyDocumentationSources(directory, relative = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryRelative = path.join(relative, entry.name)
    if (
      entryRelative === '.vitepress' ||
      entryRelative === 'evidence' ||
      entryRelative === 'task-plans' ||
      entryRelative === path.join('api', 'reference')
    ) {
      continue
    }

    const source = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await copyDocumentationSources(source, entryRelative)
    } else if (
      entry.isFile() &&
      /\.(?:md|json|jsonl|csv|txt)$/.test(entry.name)
    ) {
      const destination = path.join(output, 'docs', entryRelative)
      await mkdir(path.dirname(destination), { recursive: true })
      await cp(source, destination)
    }
  }
}

function revisionSourceHref(example) {
  return `/source/revisions/${revision}/${example.sourcePath}`
}

function revisionArchiveName() {
  return `source-${revision}.tar.gz`
}

function renderSourcePanel(example, pair) {
  const archive = (entry) =>
    '/' + entry.path.replace(/^examples\//, '') + '/' + revisionArchiveName()
  const options = pair
    .map(
      (entry) =>
        `<option data-source="${escapeAttribute(revisionSourceHref(entry))}" data-archive="${escapeAttribute(archive(entry))}"${entry === example ? ' selected' : ''}>${entry.section === 'react' ? 'React' : 'Vanilla'}</option>`
    )
    .join('')
  return (
    `<details class="example-source-panel" data-revision="${revision}">` +
    '<summary>Inspect starter source</summary>' +
    '<div class="example-source-controls">' +
    `<label hidden>Framework <select>${options}</select></label>` +
    '<button type="button" data-copy-source hidden>Copy source</button>' +
    '<button type="button" data-retry-source hidden>Retry source</button>' +
    `<a data-raw-source href="${escapeAttribute(revisionSourceHref(example))}">Open raw source</a>` +
    `<a download data-source-archive href="${escapeAttribute(archive(example))}">Download complete recipe</a>` +
    '</div><p role="status"></p>' +
    '<textarea aria-label="Starter source code" rows="12" wrap="soft" readonly spellcheck="false" hidden></textarea>' +
    '</details><script type="module" src="/demo-source-panel.js"></script>'
  )
}

async function addDemoIntroduction(
  previewFile,
  {
    id = 'geographic-recipe',
    description,
    prompt,
    guidePath,
    sourceHref,
    title,
    context = '',
    sourcePanel = ''
  }
) {
  const html = await readFile(previewFile, 'utf8')
  const standalone = !html.includes('dataset.graphoraTheme')
  // Explorer and Playground own their preference listeners. Move their native
  // picker into the header without adding another listener or resetting state.
  const pickerSlot =
    /<!-- site-appearance-start -->([\s\S]*?)<!-- site-appearance-end -->/
  const localPicker = html.match(pickerSlot)?.[1]
  const picker =
    localPicker ??
    `<select id="demo-appearance" aria-label="Appearance">
    <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
  </select><script>document.getElementById('demo-appearance').value=document.documentElement.dataset.appearancePreference || 'system'</script>`
  const siteRoot =
    path.relative(path.dirname(previewFile), output).split(path.sep).join('/') +
    '/'
  const example = manifest.examples.find((entry) => entry.id === id)
  const chapter = readingOrder.find((entry) => entry.id === id)
  const galleryFilters =
    example && chapter
      ? escapeAttribute(
          JSON.stringify({
            section: example.section,
            task: chapter.chapter,
            features: example.features
          })
        )
      : ''
  const intro = `<div class="example-introduction">
    <div class="example-bar">
      <a class="example-brand" href="${siteRoot}" target="_top" aria-label="GraphSpotlight">
        <img class="brand-signature light" src="/docs/brand/lockup-light.svg" alt="" width="431" height="64">
        <img class="brand-signature dark" src="/docs/brand/lockup-dark.svg" alt="" width="431" height="64">
      </a>
      <button class="example-menu-toggle" type="button" aria-expanded="false" aria-controls="example-menu" hidden><span class="menu-icon" aria-hidden="true"></span>Menu</button>
      <nav id="example-menu" aria-label="Example documentation">
        <a href="${siteRoot}docs/" target="_top">Docs</a>
        <a href="${siteRoot}gallery/#examples" data-gallery-filters="${galleryFilters}" target="_top">Examples</a>
        <a href="/playground/index.html" target="_top"${id === 'playground' ? ' aria-current="page"' : ''}>Playground</a>
        <a href="${guidePath}" target="_top" aria-label="Read the guide">Guide</a>
        <a href="${sourceHref}" target="_top" aria-label="View source">Source</a>
        <a href="${repository}" target="_top">GitHub</a>
        ${context}
      </nav>
      ${galleryFilters ? `<script>${galleryReturnScript}</script>` : ''}
      <a class="example-start" href="${siteRoot}docs/getting-started/" target="_top">Get started <span aria-hidden="true">→</span></a>
      <div class="example-appearance" title="Appearance">${picker}</div>
      <script>${demoMenuScript}</script>
    </div>
    <div class="example-task">
      ${title ? `<h1>${escapeHtml(title)}</h1>` : ''}
      ${tourPanel(id)}
      <p class="demo-prompt"><strong>Try it</strong> ${escapeHtml(prompt)}</p>
      ${sourcePanel}
    </div>
  </div>`
  const styles =
    '<link rel="stylesheet" href="/demo-page.css">' +
    (standalone
      ? `<script>${appearanceHead('demo', { follow: true })}</script><link rel="stylesheet" href="/standalone.css">`
      : '')
  await writeFile(
    previewFile,
    html
      .replace(pickerSlot, '')
      .replace(/<title>[^<]*<\/title>/, (current) =>
        example
          ? `<title>${escapeHtml(example.title)} | GraphSpotlight</title>`
          : current
      )
      .replace('</body>', () => chapterFooter(id) + '</body>')
      .replace(
        '</head>',
        `<meta name="description" content="${escapeAttribute(description)}">${styles}</head>`
      )
      .replace(
        /<body(\s[^>]*)?>/,
        (_, attrs = '') =>
          `<body${attrs} data-example-id="${escapeAttribute(id)}">${intro}`
      )
  )
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll('"', '&quot;')
}
