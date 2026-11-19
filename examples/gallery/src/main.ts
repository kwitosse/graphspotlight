import { attachGraphInput } from '@graphora/interactions'
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import { GRAPHORA_STYLE_ATTRIBUTE, createViewport } from '@graphora/renderer'

import manifest from '../../manifest.json'

import './style.css'
import { mountAppearance, type ColorMode } from './appearance.js'
import { HeroRenderer } from './hero-renderer.js'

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
    task: 'Investigate a service dependency',
    reason:
      'Start here to trace impact across services with a ready-made dataset.'
  },
  {
    id: 'vanilla-interaction',
    task: 'Add direct graph interaction',
    reason: 'Try selection and dragging together before wiring your own input.'
  },
  {
    id: 'vanilla-custom-styles',
    task: 'Encode meaning with styles',
    reason: 'Compare data-driven rules and theme settings in the same graph.'
  },
  {
    id: 'vanilla-csv-import',
    task: 'Bring tabular data into a graph',
    reason: 'See how CSV fields map to nodes and relationship endpoints.'
  },
  {
    id: 'vanilla-structural-layouts',
    task: 'Choose a layout for connected data',
    reason: 'Compare tree, radial, and layered views on the same dataset.'
  },
  {
    id: 'vanilla-image-export',
    task: 'Share an image of a graph',
    reason:
      'Try exporting the current view or fitting the full graph before export.'
  }
]

const heroGraph = document.querySelector<HTMLDivElement>('#hero-graph')
const runtimeStatus = document.querySelector('#runtime-status')
const exampleCount = document.querySelector('#example-count')
const examplesList = document.querySelector('#examples-list')
const docsList = document.querySelector('#docs-list')
const featuredList = document.querySelector('#featured-list')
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
  exampleCount === null ||
  examplesList === null ||
  docsList === null ||
  featuredList === null ||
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
  examplesResultCount
)
void mountHeroGraph(heroGraph, runtimeStatus)

async function mountHeroGraph(
  container: HTMLDivElement,
  status: Element
): Promise<void> {
  const fallback = container.querySelector<HTMLElement>('#hero-fallback')!
  const message = fallback.querySelector<HTMLElement>('p')!
  const cleanups: (() => void)[] = []
  let disposed = false
  let repaintHero: ((mode: ColorMode) => void) | null = null
  let colorMode: ColorMode = 'light'
  let disposeAppearance = () => {}
  const disposeHero = () => {
    repaintHero = null
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        cleanup()
      } catch {
        // Continue releasing other owners even if one cleanup fails.
      }
    }
  }
  const dispose = () => {
    if (disposed) return
    disposed = true
    window.removeEventListener('pagehide', onHide)
    disposeHero()
    disposeAppearance()
  }
  const onHide = (event: PageTransitionEvent) => {
    if (!event.persisted) dispose()
  }
  window.addEventListener('pagehide', onHide)
  try {
    disposeAppearance = mountAppearance(
      document.documentElement,
      document.querySelector<HTMLSelectElement>('#appearance')!,
      matchMedia('(prefers-color-scheme: dark)'),
      () => localStorage,
      (mode) => {
        colorMode = mode
        repaintHero?.(mode)
      }
    )
    const renderer = new HeroRenderer()
    const engine = createGraphEngine({
      graph: {
        nodes: [
          createStyledNode('storefront', 'Storefront', '#0C0C09', 25),
          createStyledNode('gateway', 'API', '#312C85', 31),
          createStyledNode('checkout', 'Checkout', '#0C0C09', 25),
          createStyledNode('orders', 'Orders', '#16A34A', 24),
          createStyledNode('inventory', 'Inventory', '#D97706', 23),
          createStyledNode('payments', 'Payments', '#312C85', 23),
          createStyledNode('notify', 'Notify', '#0C0C09', 20)
        ],
        edges: [
          createStyledEdge(
            'storefront-gateway',
            'storefront',
            'gateway',
            '#312C85',
            true
          ),
          createStyledEdge(
            'gateway-checkout',
            'gateway',
            'checkout',
            '#312C85',
            true
          ),
          createStyledEdge(
            'checkout-orders',
            'checkout',
            'orders',
            '#16A34A',
            true
          ),
          createStyledEdge(
            'checkout-inventory',
            'checkout',
            'inventory',
            '#D97706',
            true
          ),
          createStyledEdge(
            'checkout-payments',
            'checkout',
            'payments',
            '#312C85',
            false
          ),
          createStyledEdge(
            'orders-notify',
            'orders',
            'notify',
            '#77766E',
            false
          ),
          createStyledEdge(
            'inventory-orders',
            'inventory',
            'orders',
            '#77766E',
            false
          )
        ]
      },
      renderer,
      layout: createCircularLayout({ radius: 168, startAngle: -Math.PI / 2 }),
      viewport: createViewport({
        width: container.clientWidth,
        height: container.clientHeight
      }),
      interactionStyles: {
        hover: {
          node: { stroke: '#d97706', strokeWidth: 4 },
          edge: { stroke: '#d97706', strokeWidth: 4 }
        },
        selection: {
          node: { stroke: '#d97706', strokeWidth: 5 },
          edge: { stroke: '#7868db', strokeWidth: 4 }
        },
        focus: {
          node: { stroke: '#d97706', strokeWidth: 3 },
          edge: { stroke: '#d97706', strokeWidth: 3 }
        }
      },
      theme: {
        backgroundColor: '#F4F4F1',
        node: {
          fill: '#0C0C09',
          stroke: '#F4F4F1',
          strokeWidth: 3,
          radius: 22
        },
        edge: {
          stroke: '#77766E',
          strokeWidth: 2,
          arrow: { end: true, size: 8 }
        },
        label: {
          fill: '#0C0C09',
          fontSize: 13,
          fontWeight: '700'
        }
      }
    })

    cleanups.push(() => engine.destroy())
    engine.mount(container)
    const disposeInput = attachGraphInput(container, engine, renderer)
    cleanups.push(disposeInput)
    repaintHero = (mode) => {
      engine.setStyleRules({
        nodes: [
          {
            id: 'gallery-appearance',
            appearance: {
              node: { stroke: mode === 'dark' ? '#e3e9f3' : '#f4f4f1' },
              label: { fill: mode === 'dark' ? '#f1f5fb' : '#0c0c09' }
            }
          }
        ]
      })
    }
    repaintHero(colorMode)
    await engine.runLayout({ fitToView: { padding: 48 } })
    if (disposed) return
    container.dataset.ready = 'true'
    fallback.hidden = true
    status.textContent = 'interactive'
  } catch {
    if (disposed) return
    disposeHero()
    container.dataset.ready = 'false'
    message.textContent =
      'The interactive sample could not start. You can still open the dependency explorer or read the getting started guide.'
    fallback.hidden = false
    status.textContent = 'sample unavailable'
  }
}

function createStyledNode(
  id: string,
  label: string,
  fill: string,
  radius: number
) {
  return {
    id,
    label,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill,
        radius,
        label: {
          fontWeight: '800'
        }
      }
    }
  }
}

function createStyledEdge(
  id: string,
  source: string,
  target: string,
  stroke: string,
  curved: boolean
) {
  return {
    id,
    source,
    target,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        stroke,
        strokeWidth: curved ? 2.5 : 1.5,
        curved
      }
    }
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

    const article = document.createElement('article')
    article.className = 'featured-card'

    const task = document.createElement('p')
    task.className = 'doc-label'
    task.textContent = featured.task

    const title = document.createElement('h4')
    title.textContent = example.title

    const description = document.createElement('p')
    description.textContent = featured.reason

    const link = document.createElement('a')
    link.href = example.previewPath
    link.textContent = 'Open example'
    link.setAttribute('aria-label', `Open example: ${example.title}`)

    article.append(task, title, description, link)
    container.append(article)
  }
}

function setupExampleCatalog(
  container: Element,
  search: HTMLInputElement,
  filters: Element,
  featureSelect: HTMLSelectElement,
  reset: HTMLButtonElement,
  resultCount: Element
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

  const features = document.createElement('ul')
  features.className = 'feature-list'
  features.setAttribute('aria-label', `${example.title} feature tags`)

  for (const feature of example.features) {
    const featureItem = document.createElement('li')
    featureItem.textContent = featureLabel(feature)
    features.append(featureItem)
  }

  content.append(title, description, features)

  const links = document.createElement('div')
  links.className = 'example-actions'
  links.append(
    createAction('Open example', example.previewPath, 'primary'),
    createAction('View source', `../source/${example.sourcePath}`),
    createAction('Read guide', guidePathFor(example))
  )

  for (const link of links.querySelectorAll('a')) {
    link.setAttribute('aria-label', `${link.textContent}: ${example.title}`)
  }

  content.append(links)
  row.append(content, createPreview(example))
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
