// Writes the guide that ships inside the npm packages, the skill in skills/, and
// llms.txt and llms-full.txt for the website. The recipes come from the public docs, so
// there is one place to edit them. Run with --check to verify the files.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const origin = 'https://graphspotlight.dev'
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
  [
    'editing',
    'draw connections, undo and redo, move edges, clipboard. Install it extra'
  ],
  ['adapter-neo4j', 'turn Neo4j and Cypher results into a graph'],
  ['adapter-csv', 'import CSV tables. Also `adapter-graphml`, `adapter-gexf`'],
  ['adapter-diagram', 'open Mermaid flowcharts and Graphviz DOT files'],
  ['event-timeline', 'events over time in rows, next to the graph'],
  ['standalone', 'all of it in one file, for a page without a build step'],
  ['layer-minimap', 'an overview map'],
  ['renderer-webgl', 'WebGL drawing for very large graphs']
]

const links = [
  ['getting-started/react', 'React quickstart'],
  ['getting-started/vanilla', 'TypeScript quickstart'],
  ['getting-started/without-build', 'One HTML file, no build step'],
  ['getting-started/vue', 'Vue quickstart'],
  ['getting-started/svelte', 'Svelte quickstart'],
  ['getting-started/angular', 'Angular quickstart'],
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

const isFence = (block) => block.startsWith('```')

/** Splits Markdown at blank lines and keeps every code block in one piece. */
function blocks(text) {
  const result = []
  let fenced = false
  for (const part of text.split('\n\n')) {
    if (fenced) result[result.length - 1] += '\n\n' + part
    else result.push(part)
    if ((part.match(/^\s*```/gm) ?? []).length % 2 === 1) fenced = !fenced
  }
  return result
}

/** Leaves out what only concerns apps without a framework component. */
export function withoutEngineRecipes(text) {
  let skipsCode = false
  return blocks(text)
    .filter((block) => {
      if (isFence(block) && skipsCode) return (skipsCode = false)
      skipsCode = false
      if (!/^(With an engine|Without a component), /.test(block)) return true
      skipsCode = block.endsWith(':')
      return false
    })
    .join('\n\n')
}

const headings = (text) =>
  blocks(text).flatMap((block) =>
    isFence(block) ? [] : (/^#{2,3} (.+)$/m.exec(block)?.[1] ?? [])
  )

/** The shared module of `frameworks.md`, and one starter per framework. */
async function readFrameworks() {
  const text = (await read('scripts/agent-docs/frameworks.md')).trim()
  const [shared, ...starters] = text.split(/\n(?=### )/)
  const starter = (name) => {
    const found = starters.find((part) => part.startsWith(`### ${name}`))
    if (!found) throw new Error(`frameworks.md has no starter for ${name}.`)
    return shared.trim() + '\n\n' + found.trim()
  }
  return { all: text, starter }
}

const basicsEnd = '\n<!-- The skill holds the rules up to here. -->\n\n'

/** Every file of the skill. The recipes stay in the installed guide. */
async function renderSkill(rules) {
  const [basics, rest] = rules.split(basicsEnd)
  if (rest === undefined) throw new Error('rules.md does not mark the basics.')
  const text = await read('scripts/agent-docs/skill.md')
  const files = {
    'SKILL.md': text.replace('{{basics}}', () =>
      basics.replace(/^## .+\n/, '').trim()
    )
  }
  for (const name of ['react', 'vue', 'svelte', 'angular', 'vanilla'])
    files[`references/${name === 'vanilla' ? 'typescript' : name}.md`] =
      firstSteps(
        await standaloneMarkdown(`docs/getting-started/${name}.md`)
      ).replace(/^\n*#/, '') + '\n'
  return files
}

export async function renderAgentDocs() {
  const source = (await read('scripts/agent-docs/rules.md')).trim()
  const skill = await renderSkill(source)
  const rules = source.replace(basicsEnd, '')
  const packageList = packages
    .map(([name, text]) => `- \`@graphspotlight/${name}\`: ${text}.`)
    .join('\n')
  const react = firstSteps(
    await standaloneMarkdown('docs/getting-started/react.md')
  )
  const vanilla = firstSteps(
    await standaloneMarkdown('docs/getting-started/vanilla.md')
  )
  const frameworks = await readFrameworks()
  const tasks = demote(
    await standaloneMarkdown('docs/guides/common-tasks.md')
  ).trim()
  const compose = (scope, starters, recipes) => {
    const parts = [rules, '## Packages', packageList, ...starters, recipes]
    return (
      [
        '# GraphSpotlight guide',
        summary,
        `This file holds the rules, ${scope} and copyable recipes for this version. More documentation: ${origin}/docs/`,
        `Sections, to search for when the file is too long to read at once: ${headings(parts.join('\n\n')).join(' · ')}`,
        ...parts
      ].join('\n\n') + '\n'
    )
  }
  const recipes = withoutEngineRecipes(tasks)
  const guides = {
    react: compose('a complete starter for React', [react], recipes),
    vue: compose(
      'a complete starter for Vue',
      [frameworks.starter('Vue')],
      recipes
    ),
    svelte: compose(
      'a complete starter for Svelte',
      [frameworks.starter('Svelte')],
      recipes
    ),
    angular: compose(
      'a complete starter for Angular',
      [frameworks.starter('Angular')],
      recipes
    ),
    engine: compose('a complete starter without a framework', [vanilla], tasks)
  }
  const full = compose(
    'a complete starter for each framework',
    [react, vanilla, frameworks.all],
    tasks
  )
  const index =
    [
      '# GraphSpotlight',
      `> ${summary}`,
      `Read [llms-full.txt](${origin}/llms-full.txt) before you write code. It holds a complete starter for each framework and copyable recipes in one file. The npm packages \`@graphspotlight/react\`, \`vue\`, \`svelte\`, \`angular\` and \`engine\` contain the part for their framework as \`GUIDE.md\`, for the installed version.`,
      rules,
      '## Packages',
      packageList,
      '## Docs',
      links
        .map(([page, text]) => `- [${text}](${origin}/docs/${page}.html)`)
        .join('\n')
    ].join('\n\n') + '\n'
  return { full, guides, index, pages: links.map(([page]) => page), skill }
}

/** Adds llms.txt and llms-full.txt to an assembled website. */
export async function writeSiteAgentDocs(output) {
  const { full, index } = await renderAgentDocs()
  await mkdir(output, { recursive: true })
  await writeFile(path.join(output, 'llms.txt'), index)
  await writeFile(path.join(output, 'llms-full.txt'), full)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { guides, skill } = await renderAgentDocs()
  const files = {
    ...Object.fromEntries(
      Object.entries(guides).map(([name, text]) => [
        `packages/${name}/GUIDE.md`,
        text
      ])
    ),
    ...Object.fromEntries(
      Object.entries(skill).map(([name, text]) => [
        `skills/graphspotlight/${name}`,
        text
      ])
    )
  }
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(root, name)
    if (!process.argv.includes('--check')) {
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, text)
    } else if ((await readFile(file, 'utf8').catch(() => '')) !== text)
      throw new Error(`${file} is out of date. Run pnpm docs:agents.`)
  }
}
