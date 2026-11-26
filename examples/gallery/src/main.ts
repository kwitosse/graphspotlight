import {
  attachGraphCompanion,
  attachGraphInput,
  createGraphExploration
} from '@graphora/interactions'
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import { GRAPHORA_STYLE_ATTRIBUTE, createViewport } from '@graphora/renderer'

import manifest from '../../manifest.json'

import '../../shared/product.css'
import './style.css'
import {
  paintProductStrokes,
  productPaint
} from '../../shared/product-paint.js'
import { mountAppearance } from '../../shared/product-appearance.js'
import { ProductRenderer } from '../../shared/product-renderer.js'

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
void mountHeroGraph(heroGraph, runtimeStatus)

async function mountHeroGraph(
  container: HTMLDivElement,
  status: Element
): Promise<void> {
  const fallback = container.querySelector<HTMLElement>('#hero-fallback')!
  const message = fallback.querySelector<HTMLElement>('p')!
  const companion = document.querySelector<HTMLElement>('#hero-items')!
  const companionStatus =
    document.querySelector<HTMLElement>('#hero-items-status')!
  const cleanups: (() => void)[] = []
  let disposed = false
  let repaintHero: (() => void) | null = null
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
    companionStatus.textContent =
      'The sample has been released. Reload this page to explore its graph items.'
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
      () => repaintHero?.()
    )
    const paint = productPaint()
    class GalleryRenderer extends ProductRenderer {
      override render(
        ...[snapshot, frame]: Parameters<ProductRenderer['render']>
      ) {
        super.render(paintProductStrokes(snapshot, paint), frame)
      }
    }
    const renderer = new GalleryRenderer()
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
          createStyledEdge('storefront-gateway', 'storefront', 'gateway', true),
          createStyledEdge('gateway-checkout', 'gateway', 'checkout', true),
          createStyledEdge('checkout-orders', 'checkout', 'orders', true),
          createStyledEdge('checkout-inventory', 'checkout', 'inventory', true),
          createStyledEdge('checkout-payments', 'checkout', 'payments', false),
          createStyledEdge('orders-notify', 'orders', 'notify', false),
          createStyledEdge('inventory-orders', 'inventory', 'orders', false)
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
          node: { stroke: paint.hover, strokeWidth: 4 },
          edge: { stroke: paint.hover, strokeWidth: 4 }
        },
        selection: {
          node: { stroke: paint.accent, strokeWidth: 5 },
          edge: { stroke: paint.accent, strokeWidth: 4 }
        },
        focus: {
          node: { stroke: paint.focus, strokeWidth: 3 },
          edge: { stroke: paint.focus, strokeWidth: 3 }
        }
      },
      theme: {
        backgroundColor: paint.page,
        node: {
          fill: '#0C0C09',
          stroke: paint.outline,
          strokeWidth: 3,
          radius: 22
        },
        edge: {
          stroke: paint.edge,
          strokeWidth: 2,
          arrow: { end: true, size: 8 }
        },
        label: {
          fill: paint.text,
          fontSize: 13,
          fontWeight: '700'
        }
      }
    })

    cleanups.push(() => engine.destroy())
    engine.mount(container)
    const disposeInput = attachGraphInput(container, engine, renderer)
    cleanups.push(disposeInput)
    repaintHero = () => {
      const paint = productPaint()
      engine.setStyleRules({
        nodes: [
          {
            id: 'gallery-appearance',
            appearance: {
              node: { stroke: paint.outline },
              label: { fill: paint.text }
            }
          }
        ],
        edges: [
          {
            id: 'gallery-appearance',
            appearance: { edge: { stroke: paint.edge } }
          }
        ]
      })
    }
    repaintHero()
    await engine.runLayout({ fitToView: { padding: 48 } })
    if (disposed) return
    const exploration = createGraphExploration(engine, {
      subscribe(refresh) {
        return engine.onAnyLifecycle((event) => {
          if (
            event.type === 'view:changed' ||
            event.type === 'view:error' ||
            event.type === 'render:after'
          ) {
            refresh()
          }
        })
      }
    })
    cleanups.push(() => exploration.destroy())
    cleanups.push(
      attachGraphCompanion(companion, exploration, {
        label: 'Commerce sample graph items',
        searchLabel: 'Find a sample service or connection'
      })
    )
    container.dataset.ready = 'true'
    fallback.hidden = true
    status.textContent = 'interactive'
    companionStatus.textContent =
      'Explore the same seven services and seven connections as the canvas. Focus an item or select it with the keyboard. Search matches source IDs, labels and connection endpoints.'
  } catch {
    if (disposed) return
    disposeHero()
    container.dataset.ready = 'false'
    message.textContent =
      'The interactive sample could not start. You can still open the dependency explorer or read the getting started guide.'
    fallback.hidden = false
    status.textContent = 'sample unavailable'
    companionStatus.textContent =
      'Graph items are unavailable because the sample could not start. Open the dependency explorer or getting started guide above.'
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
  curved: boolean
) {
  return {
    id,
    source,
    target,
    directed: true,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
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
