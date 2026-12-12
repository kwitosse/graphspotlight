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

const taskLabels: Record<string, string> = {
  'first-graph': 'First graph',
  explore: 'Explore connections',
  edit: 'Edit and exchange data',
  'layout-styling': 'Layout and styling',
  'large-graphs': 'Large graphs'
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

const featuredExamples = [
  {
    id: 'vanilla-first-graph',
    task: 'Build a first graph'
  },
  {
    id: 'react-explorer',
    task: 'Investigate a service dependency'
  },
  {
    id: 'vanilla-waterpipe',
    task: 'Draw live utilization on links'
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

function featuredCards(examples: readonly Example[]): string {
  return featuredExamples
    .map(({ id, task }) => {
      const example = examples.find((candidate) => candidate.id === id)
      if (!example) return ''
      return `<a class="featured-card" href="${escapeHtml(example.previewPath)}"><p class="doc-label">${escapeHtml(task)}</p><h4>${escapeHtml(example.title)}</h4></a>`
    })
    .join('')
}

function exampleCard(example: Example, hasPreview: boolean): string {
  const id = escapeHtml(example.id)
  const title = escapeHtml(example.title)
  const prompt = escapeHtml(example.prompt)
  const task = featuredExamples.find(
    (featured) => featured.id === example.id
  )?.task
  const taskAttribute = task ? ` data-task="${escapeHtml(task)}"` : ''
  const preview = hasPreview
    ? `<template><img src="./previews/${id}.webp" alt="Graph preview of ${title}" width="640" height="360" loading="lazy" decoding="async"></template>`
    : ''
  const features = example.features
    .map(
      (feature) =>
        `<li data-feature="${escapeHtml(feature)}">${escapeHtml(featureLabel(feature))}</li>`
    )
    .join('')
  return `<article class="example-row" data-example-id="${id}" data-section="${escapeHtml(example.section)}" data-prompt="${prompt}"${taskAttribute}>
<div class="example-content"><span class="doc-label">${escapeHtml(getSectionLabel(example.section))}</span><h4>${title}</h4><p>${escapeHtml(example.description)}</p></div>
<div class="example-preview"><p>Preview unavailable. Open the example to see the graph.</p>${preview}</div>
<div class="example-metadata"><div class="example-actions"><a class="example-action primary" href="${escapeHtml(example.previewPath)}" aria-label="Open example: ${title}">Open example</a><a class="example-action" href="../source/${escapeHtml(example.sourcePath)}.html" aria-label="View source: ${title}">View source</a><a class="example-action" href="${escapeHtml(example.guidePath ?? '../docs/examples/')}" aria-label="Read guide: ${title}">Read guide</a></div><ul class="feature-list" aria-label="${title} feature tags">${features}</ul></div>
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
  const tasks = Object.entries(taskLabels).filter(([id]) =>
    examples.some((example) => (example.task ?? 'explore') === id)
  )
  const taskOptions = tasks
    .map(([id, label]) => `<option value="${id}">${escapeHtml(label)}</option>`)
    .join('')
  const rows = tasks
    .map(([task, label]) => {
      const cards = examples
        .filter((example) => (example.task ?? 'explore') === task)
        .map((example) => exampleCard(example, hasPreview(example.id)))
        .join('\n')
      return `<section class="example-section" data-task="${task}"><h3>${escapeHtml(label)}</h3><div class="example-grid">${cards}</div></section>`
    })
    .join('\n')
  const content = {
    count: String(examples.length),
    results: `${examples.length} ${examples.length === 1 ? 'example' : 'examples'}`,
    guides: docCards(),
    recommendations: featuredCards(examples),
    platforms,
    taskOptions,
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
