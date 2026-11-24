import manifest from '../../manifest.json'

import '../../shared/product.css'
import './style.css'
import { mountAppearance } from '../../shared/product-appearance.js'

type ExampleMetadata = {
  id: string
  title: string
  section: string
  description: string
  prompt: string
  features: string[]
  path: string
  sourcePath: string
  previewPath: string
  guidePath?: string
  buildScript: string
}

type DocsEntry = {
  title: string
  description: string
  path: string
  label: string
  linkLabel: string
}

const examples: ExampleMetadata[] = manifest.examples
const previewImages = import.meta.glob<string>('../previews/*.webp', {
  eager: true,
  import: 'default',
  query: '?url'
})
const sectionOrder = ['vanilla', 'react', 'performance']
const sectionLabels: Record<string, string> = {
  vanilla: 'Vanilla JavaScript',
  react: 'React',
  performance: 'Performance'
}

const docsEntries: DocsEntry[] = [
  {
    title: 'Real workspace showcase',
    description:
      'Explore 14 actual Graphora packages and 28 declared internal dependencies from revision-pinned MIT manifests.',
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
    id: 'react-explorer',
    task: 'Investigate a service dependency'
  },
  {
    id: 'vanilla-interaction',
    task: 'Add direct graph interaction'
  },
  {
    id: 'vanilla-custom-styles',
    task: 'Encode meaning with styles'
  },
  {
    id: 'vanilla-csv-import',
    task: 'Bring tabular data into a graph'
  },
  {
    id: 'vanilla-structural-layouts',
    task: 'Choose a layout for connected data'
  },
  {
    id: 'vanilla-image-export',
    task: 'Share an image of a graph'
  }
]

const heroGraph = document.querySelector<HTMLDivElement>('#hero-graph')
const runtimeStatus = document.querySelector('#runtime-status')
const appearance = document.querySelector<HTMLSelectElement>('#appearance')
const exampleCount = document.querySelector('#example-count')
const examplesList = document.querySelector('#examples-list')
const docsList = document.querySelector('#docs-list')
const featuredList = document.querySelector('#featured-list')
const featuredSection =
  document.querySelector<HTMLElement>('#featured-examples')
const exampleSearch =
  document.querySelector<HTMLInputElement>('#example-search')
const exampleFilters = document.querySelector('#example-filters')
const exampleFeature =
  document.querySelector<HTMLSelectElement>('#example-feature')
const exampleReset = document.querySelector<HTMLButtonElement>('#example-reset')
const examplesResultCount = document.querySelector('#examples-result-count')

if (
  heroGraph === null ||
  runtimeStatus === null ||
  appearance === null ||
  exampleCount === null ||
  examplesList === null ||
  docsList === null ||
  featuredList === null ||
  featuredSection === null ||
  exampleSearch === null ||
  exampleFilters === null ||
  exampleFeature === null ||
  exampleReset === null ||
  examplesResultCount === null
) {
  throw new Error('Graphora landing page shell is missing required DOM nodes.')
}

exampleCount.textContent = String(examples.length)
exampleCount.removeAttribute('aria-label')

renderDocs(docsList)
renderFeaturedExamples(featuredList)
setupExampleCatalog(
  examplesList,
  exampleSearch,
  exampleFilters,
  exampleFeature,
  exampleReset,
  examplesResultCount,
  featuredSection
)
setupHero(heroGraph, runtimeStatus, appearance)

function setupHero(
  container: HTMLDivElement,
  status: Element,
  appearance: HTMLSelectElement
): void {
  const fallback = container.querySelector<HTMLElement>('#hero-fallback')!
  const message = fallback.querySelector<HTMLElement>('p')!
  const companion = document.querySelector<HTMLElement>('#hero-items')!
  const companionStatus =
    document.querySelector<HTMLElement>('#hero-items-status')!
  const catalogHeading = document.querySelector('#examples-title')!
  const heroPanel = container.closest('aside') ?? container
  let hero: ReturnType<typeof import('./hero.js').mountHeroGraph> | undefined
  let observer: IntersectionObserver | undefined
  let started = false
  let disposed = false
  const disposeAppearance = mountAppearance(
    document.documentElement,
    appearance,
    matchMedia('(prefers-color-scheme: dark)'),
    () => localStorage,
    () => hero?.repaint()
  )

  async function startHero(): Promise<void> {
    if (started || disposed) return
    started = true
    observer?.disconnect()
    status.textContent = 'loading graph'
    try {
      const { mountHeroGraph } = await import('./hero.js')
      if (disposed) return
      hero = mountHeroGraph(container, companion)
      await hero.ready
      if (disposed) return
      container.dataset.ready = 'true'
      fallback.hidden = true
      status.textContent = 'interactive'
      companionStatus.textContent =
        'Explore the same seven services and seven connections as the canvas. Focus an item or select it with the keyboard. Search matches source IDs, labels and connection endpoints.'
    } catch {
      if (disposed) return
      hero?.dispose()
      hero = undefined
      container.dataset.ready = 'false'
      message.textContent =
        'The interactive sample could not start. You can still open the dependency explorer or read the getting started guide.'
      fallback.hidden = false
      status.textContent = 'sample unavailable'
      companionStatus.textContent =
        'Graph items are unavailable because the sample could not start. Open the dependency explorer or getting started guide above.'
    }
  }

  function stopWatchingInitialFragment(): void {
    observer?.unobserve(catalogHeading)
    window.removeEventListener('hashchange', onFragmentChange)
    document.removeEventListener('scrollend', watchHero)
    heroPanel.removeEventListener('focusin', watchHero)
  }

  function watchHero(): void {
    stopWatchingInitialFragment()
    observer?.observe(heroPanel)
  }

  function onFragmentChange(): void {
    if (location.hash !== '#examples') watchHero()
  }

  function observeHero(): void {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        if (entry.target === catalogHeading) watchHero()
        else void startHero()
      }
    })
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined
    if (location.hash !== '#examples' || navigation?.type === 'back_forward') {
      watchHero()
      return
    }
    // A direct link can traverse the hero during native fragment scrolling.
    // Observe the catalog heading first, unless the visitor changes course.
    observer.observe(catalogHeading)
    window.addEventListener('hashchange', onFragmentChange)
    document.addEventListener('scrollend', watchHero)
    heroPanel.addEventListener('focusin', watchHero)
  }

  function onHide(event: PageTransitionEvent): void {
    if (event.persisted || disposed) return
    disposed = true
    window.removeEventListener('pagehide', onHide)
    window.removeEventListener('load', observeHero)
    stopWatchingInitialFragment()
    observer?.disconnect()
    hero?.dispose()
    hero = undefined
    companionStatus.textContent =
      'The sample has been released. Reload this page to explore its graph items.'
    disposeAppearance()
  }

  window.addEventListener('pagehide', onHide)
  if (location.hash === '#examples' && 'IntersectionObserver' in window) {
    status.textContent = 'loads in view'
    // Let the browser position the initial fragment before observing the view.
    if (document.readyState === 'complete') observeHero()
    else window.addEventListener('load', observeHero, { once: true })
  } else {
    void startHero()
  }
}

function renderDocs(container: Element): void {
  for (const entry of docsEntries) {
    const article = document.createElement('article')
    article.className = 'doc-link'

    const label = document.createElement('p')
    label.className = 'doc-label'
    label.textContent = entry.label

    const title = document.createElement('h3')
    title.textContent = entry.title

    const description = document.createElement('p')
    description.textContent = entry.description

    const link = document.createElement('a')
    link.href = entry.path
    link.textContent = entry.linkLabel

    article.append(label, title, description, link)
    container.append(article)
  }
}

function renderFeaturedExamples(container: Element): void {
  for (const featured of featuredExamples) {
    const example = examples.find(({ id }) => id === featured.id)

    if (example === undefined) {
      continue
    }

    const link = document.createElement('a')
    link.className = 'featured-card'
    link.href = example.previewPath

    const task = document.createElement('p')
    task.className = 'doc-label'
    task.textContent = featured.task

    const title = document.createElement('h4')
    title.textContent = example.title

    link.append(title, task)
    container.append(link)
  }
}

function setupExampleCatalog(
  container: Element,
  search: HTMLInputElement,
  filters: Element,
  featureSelect: HTMLSelectElement,
  reset: HTMLButtonElement,
  resultCount: Element,
  recommendations: HTMLElement
): void {
  const sections = [...new Set(examples.map(({ section }) => section))].sort(
    compareSections
  )
  const features = [
    ...new Set(examples.flatMap(({ features }) => features))
  ].sort((first, second) =>
    featureLabel(first).localeCompare(featureLabel(second))
  )
  let activeSection = ''
  let editingSearch = false

  const emptyState = document.createElement('p')
  emptyState.className = 'empty-state'
  emptyState.textContent =
    'No examples match these filters. Try a shorter search, choose another platform or feature, or reset filters.'
  container.append(emptyState)

  const groups = sections.map((section) => {
    const element = document.createElement('section')
    element.className = 'example-section'
    const heading = document.createElement('h3')
    heading.textContent = getSectionLabel(section)
    const list = document.createElement('div')
    list.className = 'example-grid'
    const cards = examples
      .filter((example) => example.section === section)
      .map((example) => {
        const element = createExampleRow(example)
        list.append(element)
        const searchableText = [
          example.title,
          example.description,
          example.prompt,
          example.section,
          getSectionLabel(example.section),
          featuredExamples.find(({ id }) => id === example.id)?.task,
          ...example.features,
          ...example.features.map(featureLabel)
        ]
          .join(' ')
          .toLowerCase()
        return { example, element, searchableText }
      })
    element.append(heading, list)
    container.append(element)
    return { section, element, list, cards }
  })

  const buttons = ['', ...sections].map((section) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = section ? getSectionLabel(section) : 'All examples'
    button.addEventListener('click', () => {
      activeSection = section
      editingSearch = false
      commitFilters('push')
    })
    filters.append(button)
    return { section, button }
  })

  for (const feature of features) {
    featureSelect.add(new Option(featureLabel(feature), feature))
  }
  featureSelect.addEventListener('change', () => {
    editingSearch = false
    commitFilters('push')
  })
  reset.addEventListener('click', () => {
    search.value = ''
    activeSection = ''
    featureSelect.value = ''
    editingSearch = false
    commitFilters('push')
  })

  search.addEventListener('input', (event) => {
    if (event instanceof InputEvent && event.isComposing) return
    if (commitFilters(editingSearch ? 'replace' : 'push')) {
      editingSearch = true
    }
  })
  search.addEventListener('blur', () => {
    editingSearch = false
  })
  window.addEventListener('popstate', restoreFilters)
  restoreFilters()

  function restoreFilters(): void {
    const params = new URLSearchParams(location.search)
    search.value = params.get('q')?.trim() ?? ''
    const section = params.get('section') ?? ''
    activeSection = sections.includes(section) ? section : ''
    const feature = params.get('feature') ?? ''
    featureSelect.value = features.includes(feature) ? feature : ''
    editingSearch = false
    commitFilters('replace')
  }

  function commitFilters(mode: 'push' | 'replace'): boolean {
    const url = new URL(location.href)
    for (const [key, value] of [
      ['q', search.value.trim()],
      ['section', activeSection],
      ['feature', featureSelect.value]
    ] as const) {
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    const changed = url.href !== location.href
    if (changed) {
      if (mode === 'push') history.pushState(history.state, '', url)
      else history.replaceState(history.state, '', url)
    }
    updateCatalog()
    return changed
  }

  function updateCatalog(): void {
    for (const { section, button } of buttons) {
      button.setAttribute('aria-pressed', String(section === activeSection))
    }

    const query = search.value.trim().toLowerCase()
    const feature = featureSelect.value
    recommendations.hidden = Boolean(query || activeSection || feature)
    let count = 0
    for (const { section, element, list, cards } of groups) {
      const visibleCards = cards.filter((card) => {
        const visible =
          (!activeSection || activeSection === section) &&
          (!feature || card.example.features.includes(feature)) &&
          card.searchableText.includes(query)
        if (!visible && card.element.contains(document.activeElement)) {
          search.focus()
        }
        if (!visible) card.element.remove()
        return visible
      })
      let next = list.firstElementChild
      for (const card of visibleCards) {
        if (card.element === next) next = next.nextElementSibling
        else list.insertBefore(card.element, next)
      }
      element.hidden = visibleCards.length === 0
      count += visibleCards.length
    }
    emptyState.hidden = count > 0
    const message = `${count} ${count === 1 ? 'example' : 'examples'}`
    if (resultCount.textContent !== message) resultCount.textContent = message
  }
}

function featureLabel(feature: string): string {
  return feature.replaceAll('-', ' ')
}

function compareSections(first: string, second: string): number {
  const firstIndex = sectionOrder.indexOf(first)
  const secondIndex = sectionOrder.indexOf(second)

  if (firstIndex === -1 && secondIndex === -1) {
    return first.localeCompare(second)
  }

  if (firstIndex === -1) {
    return 1
  }

  if (secondIndex === -1) {
    return -1
  }

  return firstIndex - secondIndex
}

function getSectionLabel(section: string): string {
  return sectionLabels[section] ?? section
}

function createExampleRow(example: ExampleMetadata): HTMLElement {
  const row = document.createElement('article')
  row.className = 'example-row'
  row.dataset.exampleId = example.id

  const content = document.createElement('div')
  content.className = 'example-content'

  const title = document.createElement('h4')
  title.textContent = example.title

  const description = document.createElement('p')
  description.textContent = example.description

  const open = createAction('Open example', example.previewPath, 'primary')
  open.setAttribute('aria-label', `Open example: ${example.title}`)
  content.append(title, description, open)

  const metadata = document.createElement('div')
  metadata.className = 'example-metadata'
  const features = document.createElement('ul')
  features.className = 'feature-list'
  features.setAttribute('aria-label', `${example.title} feature tags`)

  for (const feature of example.features) {
    const featureItem = document.createElement('li')
    featureItem.textContent = featureLabel(feature)
    features.append(featureItem)
  }

  const links = document.createElement('div')
  links.className = 'example-actions'
  links.append(
    createAction('View source', `../source/${example.sourcePath}`),
    createAction('Read guide', guidePathFor(example))
  )

  for (const link of links.querySelectorAll('a')) {
    link.setAttribute('aria-label', `${link.textContent}: ${example.title}`)
  }

  metadata.append(links, features)
  row.append(content, createPreview(example), metadata)
  return row
}

function createPreview(example: ExampleMetadata): HTMLElement {
  const preview = document.createElement('div')
  preview.className = 'example-preview'

  const fallback = document.createElement('p')
  fallback.textContent =
    'Preview unavailable. Open the example to see the graph.'
  preview.append(fallback)

  const url = previewImages[`../previews/${example.id}.webp`]
  if (url) {
    const image = document.createElement('img')
    image.alt = `Graph preview of ${example.title}`
    image.width = 640
    image.height = 360
    image.loading = 'lazy'
    image.decoding = 'async'
    image.addEventListener(
      'error',
      () => {
        image.remove()
        fallback.hidden = false
      },
      { once: true }
    )
    fallback.hidden = true
    preview.append(image)
    image.src = url
  }
  return preview
}

function createAction(
  label: string,
  href: string,
  variant?: 'primary'
): HTMLAnchorElement {
  const link = document.createElement('a')
  link.href = href
  link.textContent = label
  link.className =
    variant === 'primary' ? 'example-action primary' : 'example-action'
  return link
}

function guidePathFor(example: ExampleMetadata): string {
  return example.guidePath ?? '../docs/examples/'
}
