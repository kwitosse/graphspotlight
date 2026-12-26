// Writes the guide that ships inside the npm packages, plus llms.txt and
// llms-full.txt for the website. The recipes come from the public docs, so
// there is one place to edit them. Run with --check to verify the files.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const origin = 'https://graphspotlight.dev'
export const guidePackages = ['react', 'vue', 'svelte', 'angular', 'engine']
const summary =
  'GraphSpotlight draws interactive node-link graphs on Canvas for React, Vue, Svelte, Angular and plain TypeScript. It handles layout, pan, zoom, drag and selection. The app keeps its data, its panels and its business logic.'

const read = (file) => readFile(path.join(root, file), 'utf8')

/** Replaces VitePress code imports and turns relative links into public ones. */
export async function standaloneMarkdown(file) {
  let text = (await read(file)).replace(/^---\n[\s\S]*?\n---\n/, '')
  for (const [line, target] of text.matchAll(/^<<< (\S+)$/gm)) {
    const source = path.join(path.dirname(file), target)
    const code = (await read(source)).trimEnd()
    text = text.replace(
      line,
      () => '```' + path.extname(source).slice(1) + '\n' + code + '\n```'
    )
  }
  return text.replace(/\]\((?!https?:|#)([^)\s]+)\)/g, (_match, target) => {
    const [page, hash] = target.split('#')
    const url = new URL(page, `${origin}/${file}`)
    url.pathname = url.pathname.replace(/\.md$/, '.html')
    return `](${url.href}${hash ? '#' + hash : ''})`
  })
}

const demote = (text) => {
  let fenced = false
  return text
    .split('\n')
    .map((line) => {
      if (line.startsWith('```')) fenced = !fenced
      return !fenced && /^#+ /.test(line) ? '#' + line : line
    })
    .join('\n')
}

/** Keeps a quickstart up to the step that draws the graph. */
function firstSteps(text) {
  const end = text.indexOf('\n## 3.')
  if (end < 0) throw new Error('The quickstart has no third step.')
  return demote(text.slice(0, end)).trim()
}

const packages = [
  ['react', '`Graph`, `GraphCompanion` and hooks. Installs the five below'],
  ['engine', 'graph state, camera, layout runs, filters and style rules'],
  ['renderer', 'Canvas drawing, themes, custom visuals and image export'],
  ['layouts', 'all built-in layouts'],
  ['interactions', 'pointer, keyboard, selection and highlight helpers'],
  ['core', 'graph types and validation'],
  ['vue', '`Graph` for Vue 3, with the same props in kebab case'],
  ['svelte', '`Graph` for Svelte'],
  ['angular', '`Graph` for Angular'],
  ['analytics', 'paths, centrality and communities'],
  ['adapter-neo4j', 'turn Neo4j and Cypher results into a graph'],
  ['adapter-csv', 'import CSV tables. Also `adapter-graphml`, `adapter-gexf`'],
  ['adapter-diagram', 'open Mermaid flowcharts and Graphviz DOT files'],
  ['layer-minimap', 'an overview map'],
  ['renderer-webgl', 'WebGL drawing for very large graphs']
]

const links = [
  ['getting-started/react', 'React quickstart'],
  ['getting-started/vanilla', 'TypeScript quickstart'],
  ['getting-started/nextjs', 'Next.js'],
  ['getting-started/nuxt', 'Nuxt'],
  ['getting-started/sveltekit', 'SvelteKit'],
  ['getting-started/astro', 'Astro'],
  ['guides/common-tasks', 'Common tasks: colors, filters, cards, PNG export'],
  ['concepts/react', 'All React props and the ref'],
  ['concepts/vue', 'Vue'],
  ['concepts/svelte-angular', 'Svelte and Angular'],
  ['concepts/graph-data', 'Data model'],
  ['guides/layouts', 'Choose a layout'],
  ['guides/styling', 'Styles, themes and style rules'],
  ['guides/interactions', 'Clicks, selection, drag and keyboard'],
  ['concepts/composable-views', 'Filters and views'],
  ['concepts/nested-groups', 'Groups that open and close'],
  ['concepts/measured-html-nodes', 'HTML inside nodes'],
  ['concepts/custom-canvas-visuals', 'Custom drawing'],
  ['troubleshooting', 'Blank graph and other problems'],
  ['api/README', 'API reference']
]

export async function renderAgentDocs() {
  const rules = (await read('scripts/agent-docs/rules.md')).trim()
  const packageList = packages
    .map(([name, text]) => `- \`@graphspotlight/${name}\`: ${text}.`)
    .join('\n')
  const react = firstSteps(
    await standaloneMarkdown('docs/getting-started/react.md')
  )
  const vanilla = firstSteps(
    await standaloneMarkdown('docs/getting-started/vanilla.md')
  )
  const tasks = demote(
    await standaloneMarkdown('docs/guides/common-tasks.md')
  ).trim()
  const guide = [
    '# GraphSpotlight guide',
    summary,
    `This file holds the rules, a complete starter for each framework and copyable recipes for this version. More documentation: ${origin}/docs/`,
    rules,
    '## Packages',
    packageList,
    react,
    vanilla,
    (await read('scripts/agent-docs/frameworks.md')).trim(),
    tasks
  ]
  const full = guide.join('\n\n') + '\n'
  const index =
    [
      '# GraphSpotlight',
      `> ${summary}`,
      `Read [llms-full.txt](${origin}/llms-full.txt) before you write code. It holds a complete starter for each framework and copyable recipes in one file. The npm packages \`@graphspotlight/react\`, \`vue\`, \`svelte\`, \`angular\` and \`engine\` contain the same text as \`GUIDE.md\` for the installed version.`,
      rules,
      '## Packages',
      packageList,
      '## Docs',
      links
        .map(([page, text]) => `- [${text}](${origin}/docs/${page}.html)`)
        .join('\n')
    ].join('\n\n') + '\n'
  return { guide: full, index, pages: links.map(([page]) => page) }
}

/** Adds llms.txt and llms-full.txt to an assembled website. */
export async function writeSiteAgentDocs(output) {
  const { guide, index } = await renderAgentDocs()
  await mkdir(output, { recursive: true })
  await writeFile(path.join(output, 'llms.txt'), index)
  await writeFile(path.join(output, 'llms-full.txt'), guide)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { guide } = await renderAgentDocs()
  for (const name of guidePackages) {
    const file = path.join(root, 'packages', name, 'GUIDE.md')
    if (!process.argv.includes('--check')) await writeFile(file, guide)
    else if ((await readFile(file, 'utf8').catch(() => '')) !== guide)
      throw new Error(`${file} is out of date. Run pnpm docs:agents.`)
  }
}
