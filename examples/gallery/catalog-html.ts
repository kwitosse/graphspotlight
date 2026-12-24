import chapters from './chapters.json'
import showcase from './showcase.json'
import tour from './tour.json'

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

function exampleCard(example: Example, hasPreview: boolean): string {
  const id = escapeHtml(example.id)
  const title = escapeHtml(example.title)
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
  return `<article class="example-row" data-example-id="${id}" data-section="${escapeHtml(platformOf(example))}" data-prompt="${prompt}">
<div class="example-content"><span class="doc-label">${escapeHtml(getSectionLabel(platformOf(example)))}</span><h3>${title}</h3><p>${escapeHtml(example.description)}</p></div>
<div class="example-preview"><p>Preview unavailable. Open the example to see the graph.</p>${preview}</div>
<div class="example-metadata"><div class="example-actions"><a class="example-action primary" href="${escapeHtml(example.previewPath)}" aria-label="Open example: ${title}">Open example</a><a class="example-action" href="../source/${escapeHtml(example.sourcePath)}.html" aria-label="View source: ${title}">Source</a><a class="example-action" href="${escapeHtml(example.guidePath ?? '../docs/examples/')}" aria-label="Read guide: ${title}">Guide</a></div><details class="card-features"><summary>Features</summary><ul class="feature-list" aria-label="${title} feature tags">${features}</ul></details></div>
</article>`
}

export function populateGalleryCatalog(
  html: string,
  examples: readonly Example[],
  hasPreview: (id: string) => boolean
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
        `<a href="${escapeHtml(lookup(id).previewPath)}?tour=1" aria-label="Step ${i + 1}: ${escapeHtml(label)} — ${escapeHtml(goal)}"><span>${String(i + 1).padStart(2, '0')}</span> ${escapeHtml(label)}</a>`
    )
    .join('')
  // The first two apps are shown larger.
  const showcaseHome = `<div class="showcase-grid">${showcase
    .map(({ id, title, text }, index) => {
      const shot = (mode: string) =>
        `<img class="${mode}" src="./showcase/${id}-${mode}.webp" width="1200" height="750" alt="" loading="lazy" decoding="async">`
      return `<article class="showcase-card${index < 2 ? ' wide' : ''}" data-showcase="${id}"><div class="shot">${shot('light')}${shot('dark')}</div><h3><a href="${escapeHtml(lookup(id).previewPath)}">${escapeHtml(title)}</a></h3><p>${escapeHtml(text)}</p></article>`
    })
    .join('')}</div>`
  const listed = new Set<string>()
  const rows = chapters
    .map(({ id, label, summary, examples: entries }) => {
      const cards = entries
        .map((id) => {
          if (listed.has(id)) throw new Error('Duplicate gallery entry: ' + id)
          listed.add(id)
          return exampleCard(lookup(id), hasPreview(id))
        })
        .join('\n')
      return `<section class="example-section" data-task="${id}" id="chapter-${id}"><header><h2>${escapeHtml(label)}</h2><p>${escapeHtml(summary)}</p></header><div class="example-grid">${cards}</div></section>`
    })
    .join('\n')
  for (const id of byId.keys())
    if (!listed.has(id))
      throw new Error('Add example to a gallery chapter: ' + id)
  const content = {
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
