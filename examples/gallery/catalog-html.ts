import { existsSync, readdirSync, readFileSync } from 'node:fs'

import demoCopy from '../../apps/storybook/content/demo-copy.json'
import chapters from './chapters.json'
import pictures from './pictures.json'
import showcaseEntries from './showcase.json'
import tour from './tour.json'

/** Pictures that exist for an example. */
export type Preview = false | 'light' | 'both'

type Example = {
  id: string
  title: string
  section: string
  task?: string
  description: string
  prompt: string
  features: string[]
  previewPath: string
  sourcePath: string
  guidePath?: string
}

/** One entry of showcase.json. README.md explains how to add one. */
export type ShowcaseEntry = {
  id: string
  title: string
  text: string
  /** Page to open. Left out, the example with the same id. */
  href?: string
  /** false keeps an app off Home, which shows the first five others. */
  home?: boolean
}

type Template = {
  id: string
  title: string
  description: string
}

const homeApps = 5
const storiesFolder = new URL(
  '../../apps/storybook/content/showcase/',
  import.meta.url
)
const templatesFolder = new URL('../templates/', import.meta.url)

const sectionOrder = ['vanilla', 'react', 'vue']
const sectionLabels: Record<string, string> = {
  vanilla: 'TypeScript',
  react: 'React',
  vue: 'Vue'
}

const escapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => escapes[character])
}

function featureLabel(feature: string): string {
  return feature.replaceAll('-', ' ')
}

// Other words people search for. Storybook finds examples by the same ones.
function keywordsOf({ id, features }: Example): string {
  const copy: Record<string, { aliases?: string }> = demoCopy
  return [
    copy[id]?.aliases,
    features.includes('theme') ? 'dark mode light mode' : ''
  ]
    .filter(Boolean)
    .join(' ')
}

// Performance examples run without a framework, like the other TypeScript ones.
function platformOf({ section }: Example): string {
  return section === 'performance' ? 'vanilla' : section
}

function getSectionLabel(section: string): string {
  return sectionLabels[section] ?? section
}

function compareSections(first: string, second: string): number {
  const firstIndex = sectionOrder.indexOf(first)
  const secondIndex = sectionOrder.indexOf(second)
  if (firstIndex < 0 && secondIndex < 0) return first.localeCompare(second)
  if (firstIndex < 0) return 1
  if (secondIndex < 0) return -1
  return firstIndex - secondIndex
}

/**
 * The only place that knows the field names of templates.json. Adapt it when
 * that file changes. Image paths are relative to examples/templates/.
 */
export function readTemplates(source: string): Template[] {
  const parsed: unknown = JSON.parse(source)
  const entries = Array.isArray(parsed)
    ? parsed
    : (parsed as { templates?: unknown }).templates
  if (!Array.isArray(entries))
    throw new Error('templates.json must be a list or hold one in "templates"')
  return entries.map((entry: Record<string, unknown>, index) => {
    const { id, title, description } = entry
    for (const [name, value] of Object.entries({ id, title, description }))
      if (typeof value !== 'string' || !value)
        throw new Error(
          `templates.json: entry ${index + 1} (${String(id ?? 'no id')}) needs "${name}" for the gallery. Adapt readTemplates() in examples/gallery/catalog-html.ts if the field has another name.`
        )
    return { id, title, description } as Template
  })
}

function loadTemplates(): Template[] {
  const file = new URL('templates.json', templatesFolder)
  return existsSync(file) ? readTemplates(readFileSync(file, 'utf8')) : []
}

// Two large pictures, then three, and so on. The last row is always full.
export function rowSizes(count: number): number[] {
  const rows: number[] = []
  for (let left = count, size = 2; left > 0; size = 5 - size) {
    const row = left <= 3 ? left : left === 4 ? 2 : size
    rows.push(row)
    left -= row
  }
  return rows
}

function showcaseGrid(
  entries: readonly ShowcaseEntry[],
  hrefOf: (entry: ShowcaseEntry) => string
): string {
  const wide = rowSizes(entries.length).flatMap((size) =>
    Array<boolean>(size).fill(size < 3)
  )
  const cards = entries.map((entry, index) => {
    const id = escapeHtml(entry.id)
    const shots = ['light', 'dark']
      .map((mode) => {
        const file = `./showcase/${entry.id}-${mode}.webp`
        if (!existsSync(new URL(file, import.meta.url)))
          throw new Error(
            `Missing picture examples/gallery/${file.slice(2)}. Run scripts/capture-showcase.mjs ${entry.id}.`
          )
        return `<img class="${mode}" src="${escapeHtml(file)}" width="1200" height="750" alt="" loading="lazy" decoding="async">`
      })
      .join('')
    return `<article class="showcase-card${wide[index] ? ' wide' : ''}" data-showcase="${id}"><div class="shot">${shots}</div><h3><a href="${escapeHtml(hrefOf(entry))}">${escapeHtml(entry.title)}</a></h3><p>${escapeHtml(entry.text)}</p></article>`
  })
  return `<div class="showcase-grid">${cards.join('')}</div>`
}

function templateSection(templates: readonly Template[]): string {
  if (!templates.length) return ''
  const cards = templates.map(({ id, title, description }) => {
    const shots = ['light', 'dark']
      .map((mode) => {
        const file = `previews/${id}-${mode}.webp`
        if (!existsSync(new URL(file, templatesFolder)))
          throw new Error(`Missing picture examples/templates/${file}`)
        return `<img class="${mode}" src="../templates/${escapeHtml(file)}" width="1200" height="750" alt="" loading="lazy" decoding="async">`
      })
      .join('')
    return `<article class="showcase-card" data-template="${escapeHtml(id)}"><div class="shot">${shots}</div><h3><a href="../templates/#${escapeHtml(id)}">${escapeHtml(title)}</a></h3><p>${escapeHtml(description)}</p></article>`
  })
  return `<section id="templates" class="gallery-part" aria-labelledby="templates-title"><header class="part-head"><h2 id="templates-title">Templates</h2><p>Start from a finished graph and put your own data in.</p></header><div class="showcase-grid">${cards.join('')}</div></section>`
}

type Listed = { story: string; title: string; text: string; chapter?: string }

type Story = {
  id: string
  title: string
  description: string
  search?: string
}

/** The examples of the Storybook. Each file is named after its chapter. */
function readStories(): (Story & { chapter: string })[] {
  return readdirSync(storiesFolder)
    .sort()
    .flatMap((file) => {
      const chapter = file.replace('.json', '')
      if (!chapters.some(({ id }) => id === chapter))
        throw new Error('No gallery chapter for Storybook file: ' + file)
      const stories = JSON.parse(
        readFileSync(new URL(file, storiesFolder), 'utf8')
      ) as Story[]
      return stories.map((story) => ({ ...story, chapter }))
    })
}

const storyHref = (id: string) => escapeHtml('../storybook/?path=/story/' + id)

function pictureGrid(
  entries: readonly { story: string; title: string; text: string }[]
): string {
  const cards = entries.map(({ story, title, text }) => {
    const shots = ['light', 'dark']
      .map((mode) => {
        const file = `./pictures/${story}-${mode}.webp`
        if (!existsSync(new URL(file, import.meta.url)))
          throw new Error(
            `Missing picture examples/gallery/${file.slice(2)}. Run scripts/capture-gallery-pictures.mjs ${story}.`
          )
        return `<img class="${mode}" src="${escapeHtml(file)}" width="800" height="500" alt="" loading="lazy" decoding="async">`
      })
      .join('')
    return `<article class="showcase-card"><div class="shot">${shots}</div><h3><a href="${storyHref(story)}">${escapeHtml(title)}</a></h3><p>${escapeHtml(text)}</p></article>`
  })
  return `<div class="showcase-grid">${cards.join('')}</div>`
}

// The search shows these below the examples. Without a search they stay hidden.
// Stories outside of the content folder are in pictures.json with a chapter.
function storyList(): string {
  const listed: readonly Listed[] = [...pictures.tools, ...pictures.more]
  const extra = listed.flatMap(({ story, title, text, chapter }) =>
    chapter
      ? [{ id: story, title, description: text, search: '', chapter }]
      : []
  )
  return [...extra, ...readStories()]
    .map(
      ({ id, title, description, search, chapter }) =>
        `<li data-story="${escapeHtml(id)}" data-task="${chapter}" data-keywords="${escapeHtml(search ?? '')}"><a href="${storyHref(id)}">${escapeHtml(title)}</a><span>${escapeHtml(description)}</span></li>`
    )
    .join('')
}

function exampleCard(example: Example, preview: Preview): string {
  const id = escapeHtml(example.id)
  const title = escapeHtml(example.title)
  const image = (mode: string, src: string) =>
    `<img${mode && ` class="${mode}"`} src="./previews/${src}.webp" alt="Graph preview of ${title}" width="640" height="360" loading="lazy" decoding="async">`
  const images = !preview
    ? ''
    : preview === 'both'
      ? image('light', id) + image('dark', `dark/${id}`)
      : image('', id)
  return `<article class="example-row" data-example-id="${id}" data-section="${escapeHtml(platformOf(example))}" data-prompt="${escapeHtml(example.prompt)}" data-keywords="${escapeHtml(keywordsOf(example))}" data-features="${escapeHtml(example.features.join(' '))}">
<div class="example-preview shot"><p${preview ? ' hidden' : ''}>Preview unavailable. Open the example to see the graph.</p>${images}</div>
<div class="example-content"><h3><a href="${escapeHtml(example.previewPath)}" aria-label="Open example: ${title}">${title}</a></h3><p>${escapeHtml(example.description)}</p></div>
<div class="example-links"><span>${escapeHtml(getSectionLabel(platformOf(example)))}</span><a href="../source/${escapeHtml(example.sourcePath)}.html" aria-label="View source: ${title}">Source</a><a href="${escapeHtml(example.guidePath ?? '../docs/examples/')}" aria-label="Read guide: ${title}">Guide</a></div>
</article>`
}

export function populateGalleryCatalog(
  html: string,
  examples: readonly Example[],
  previewOf: (id: string) => Preview
): string {
  const sections = [...new Set(examples.map(platformOf))].sort(compareSections)
  const features = [
    ...new Set(examples.flatMap((example) => example.features))
  ].sort((first, second) =>
    featureLabel(first).localeCompare(featureLabel(second))
  )
  const platforms = ['', ...sections]
    .map(
      (section) =>
        `<button type="button" data-section="${escapeHtml(section)}" aria-pressed="${!section}" disabled>${escapeHtml(section ? getSectionLabel(section) : 'All')}</button>`
    )
    .join('')
  const options = features
    .map(
      (feature) =>
        `<option value="${escapeHtml(feature)}">${escapeHtml(featureLabel(feature))}</option>`
    )
    .join('')
  const byId = new Map(examples.map((example) => [example.id, example]))
  function lookup(id: string) {
    const example = byId.get(id)
    if (!example) throw new Error('Unknown example in gallery: ' + id)
    return example
  }
  const categories = [{ id: '', label: 'All examples', examples }, ...chapters]
    .map(
      ({ id, label, examples: entries }) =>
        `<button type="button" data-task="${id}" aria-pressed="${!id}" disabled>${escapeHtml(label)} <span aria-hidden="true">${entries.length}</span></button>`
    )
    .join('')
  const recommendations = tour
    .map(
      ({ id, label, goal }, i) =>
        `<li><a href="${escapeHtml(lookup(id).previewPath)}?tour=1" aria-label="Step ${i + 1}: ${escapeHtml(label)}, ${escapeHtml(goal)}"><b>${escapeHtml(label)}</b><span>${escapeHtml(goal)}</span></a></li>`
    )
    .join('')
  const showcase: readonly ShowcaseEntry[] = showcaseEntries
  const hrefOf = ({ id, href }: ShowcaseEntry) => href ?? lookup(id).previewPath
  const showcaseHome = showcaseGrid(
    showcase.filter(({ home }) => home !== false).slice(0, homeApps),
    hrefOf
  )
  const listed = new Set<string>()
  const rows = chapters
    .map(({ id, label, summary, examples: entries }) => {
      const cards = entries
        .map((id) => {
          if (listed.has(id)) throw new Error('Duplicate gallery entry: ' + id)
          listed.add(id)
          return exampleCard(lookup(id), previewOf(id))
        })
        .join('\n')
      return `<section class="example-section" data-task="${id}" id="chapter-${id}"><header><h2>${escapeHtml(label)}</h2><p>${escapeHtml(summary)}</p></header><div class="example-grid">${cards}</div></section>`
    })
    .join('\n')
  for (const id of byId.keys())
    if (!listed.has(id))
      throw new Error('Add example to a gallery chapter: ' + id)
  const content = {
    apps: showcaseGrid(showcase, hrefOf),
    templates: templateSection(loadTemplates()),
    diagrams: pictureGrid(pictures.diagrams),
    tools: pictureGrid(pictures.tools),
    stories: storyList(),
    count: String(examples.length),
    results: `${examples.length} ${examples.length === 1 ? 'example' : 'examples'}`,
    recommendations,
    platforms,
    categories,
    options,
    rows
  }
  html = html.replace('<!-- showcase-home -->', () => showcaseHome)
  for (const [section, markup] of Object.entries(content)) {
    const marker = `<!-- gallery-${section} -->`
    if (!html.includes(marker))
      throw new Error(`Gallery markup is missing ${marker}`)
    html = html.replace(marker, () => markup)
  }
  return html
}
