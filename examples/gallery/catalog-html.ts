import chapters from './chapters.json'
import tour from './tour.json'
import dataset from '../react/explorer/src/workspace-dependencies.json'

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

type DocsEntry = {
  title: string
  description: string
  path: string
  label: string
  linkLabel: string
}

const sectionOrder = ['vanilla', 'react', 'vue', 'performance']
const sectionLabels: Record<string, string> = {
  vanilla: 'Vanilla JavaScript',
  react: 'React',
  vue: 'Vue',
  performance: 'Performance'
}

const docsEntries: DocsEntry[] = [
  {
    title: 'Real workspace showcase',
    description: `Explore ${dataset.packages.length} GraphSpotlight packages and ${dataset.dependencies.length} declared internal dependencies from the workspace manifests.`,
    path: '../react/explorer/index.html?dataset=workspace',
    label: 'Inspect actual package facts',
    linkLabel: 'Open the real workspace showcase'
  },
  {
    title: 'Explore dependencies',
    description:
      'Search a service map, focus on neighbors, follow impact, and change layouts in the complete React example.',
    path: '../docs/guides/dependency-explorer.html',
    label: 'Investigate a system',
    linkLabel: 'Open the explorer guide'
  },
  {
    title: 'Choose a layout',
    description:
      'Use force, circular, grid, or hierarchical layout based on the structure you need to reveal.',
    path: '../docs/guides/layouts.html',
    label: 'Reveal structure',
    linkLabel: 'Read the layout guide'
  },
  {
    title: 'Style graph data',
    description:
      'Apply themes and data-driven node, edge, label, hover, and selection styles.',
    path: '../docs/guides/styling.html',
    label: 'Communicate meaning',
    linkLabel: 'Read the styling guide'
  },
  {
    title: 'Handle interactions',
    description:
      'Connect hover, selection, dragging, pan, zoom, keyboard, tooltip, and context-menu behavior.',
    path: '../docs/guides/interactions.html',
    label: 'Make it interactive',
    linkLabel: 'Read the interaction guide'
  }
]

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

function docCards(): string {
  return docsEntries
    .map(
      ({ title, description, path, label, linkLabel }) =>
        `<article class="doc-link"><p class="doc-label">${escapeHtml(label)}</p><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p><a href="${escapeHtml(path)}">${escapeHtml(linkLabel)}</a></article>`
    )
    .join('')
}

function exampleCard(
  example: Example,
  titleText: string,
  hasPreview: boolean
): string {
  const id = escapeHtml(example.id)
  const title = escapeHtml(titleText)
  const prompt = escapeHtml(example.prompt)
  const preview = hasPreview
    ? `<template><img src="./previews/${id}.webp" alt="Graph preview of ${title}" width="640" height="360" loading="lazy" decoding="async"></template>`
    : ''
  const features = example.features
    .map(
      (feature) =>
        `<li data-feature="${escapeHtml(feature)}">${escapeHtml(featureLabel(feature))}</li>`
    )
    .join('')
  return `<article class="example-row" data-example-id="${id}" data-section="${escapeHtml(example.section)}" data-prompt="${prompt}" data-original-title="${escapeHtml(example.title)}">
<div class="example-content"><span class="doc-label">${escapeHtml(getSectionLabel(example.section))}</span><h4>${title}</h4><p>${escapeHtml(example.description)}</p></div>
<div class="example-preview"><p>Preview unavailable. Open the example to see the graph.</p>${preview}</div>
<div class="example-metadata"><div class="example-actions"><a class="example-action primary" href="${escapeHtml(example.previewPath)}" aria-label="Open example: ${title}">Open example</a><a class="example-action" href="../source/${escapeHtml(example.sourcePath)}.html" aria-label="View source: ${title}">Source</a><a class="example-action" href="${escapeHtml(example.guidePath ?? '../docs/examples/')}" aria-label="Read guide: ${title}">Guide</a></div><details class="card-features"><summary>Features</summary><ul class="feature-list" aria-label="${title} feature tags">${features}</ul></details></div>
</article>`
}

export function populateGalleryCatalog(
  html: string,
  examples: readonly Example[],
  hasPreview: (id: string) => boolean
): string {
  const sections = [...new Set(examples.map(({ section }) => section))].sort(
    compareSections
  )
  const features = [
    ...new Set(examples.flatMap((example) => example.features))
  ].sort((first, second) =>
    featureLabel(first).localeCompare(featureLabel(second))
  )
  const platforms = ['', ...sections]
    .map(
      (section) =>
        `<button type="button" data-section="${escapeHtml(section)}" aria-pressed="${!section}" disabled>${escapeHtml(section ? getSectionLabel(section) : 'All examples')}</button>`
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
  const taskOptions = chapters
    .map(
      ({ id, label }) => `<option value="${id}">${escapeHtml(label)}</option>`
    )
    .join('')
  const recommendations = tour
    .map(
      ({ id, label, goal }, i) =>
        `<a href="${escapeHtml(lookup(id).previewPath)}?tour=1" aria-label="Step ${i + 1}: ${escapeHtml(label)} — ${escapeHtml(goal)}"><span>${String(i + 1).padStart(2, '0')}</span> ${escapeHtml(label)}</a>`
    )
    .join('')
  const listed = new Set<string>()
  const rows = chapters
    .map(({ id, label, summary, examples: entries }, i) => {
      const cards = entries
        .map(({ id, title }) => {
          if (listed.has(id)) throw new Error('Duplicate gallery entry: ' + id)
          listed.add(id)
          return exampleCard(lookup(id), title, hasPreview(id))
        })
        .join('\n')
      return `<section class="example-section" data-task="${id}" id="chapter-${id}"><header><span class="chapter-number">${String(i + 1).padStart(2, '0')}</span><h3 tabindex="-1">${escapeHtml(label)}</h3><a href="#examples">Filters ↑</a><p>${escapeHtml(summary)}</p></header><div class="example-grid">${cards}</div></section>`
    })
    .join('\n')
  for (const id of byId.keys())
    if (!listed.has(id))
      throw new Error('Add example to a gallery chapter: ' + id)
  const content = {
    count: String(examples.length),
    results: `${examples.length} ${examples.length === 1 ? 'example' : 'examples'}`,
    guides: docCards(),
    recommendations,
    platforms,
    taskOptions,
    jumpOptions: taskOptions,
    options,
    rows
  }
  for (const [section, markup] of Object.entries(content)) {
    const marker = `<!-- gallery-${section} -->`
    if (!html.includes(marker))
      throw new Error(`Gallery markup is missing ${marker}`)
    html = html.replace(marker, () => markup)
  }
  return html
}
