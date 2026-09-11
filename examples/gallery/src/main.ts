import { attachGraphInput } from '@graphora/interactions'
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphora/renderer'

import manifest from '../../manifest.json'

import './style.css'

type ExampleMetadata = {
  id: string
  title: string
  section: string
  description: string
  features: string[]
  path: string
  sourcePath: string
  previewPath: string
  buildScript: string
}

type DocsEntry = {
  title: string
  description: string
  path: string
  label: string
  linkLabel: string
}

const examples = manifest.examples as ExampleMetadata[]
const sectionOrder = ['vanilla', 'react', 'performance']
const sectionLabels: Record<string, string> = {
  vanilla: 'Vanilla JavaScript',
  react: 'React',
  performance: 'Performance'
}

const docsEntries: DocsEntry[] = [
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
  examplesResultCount === null
) {
  throw new Error('Graphora landing page shell is missing required DOM nodes.')
}

exampleCount.textContent = String(examples.length)

renderDocs(docsList)
renderFeaturedExamples(featuredList)
setupExampleCatalog(
  examplesList,
  exampleSearch,
  exampleFilters,
  examplesResultCount
)
void mountHeroGraph(heroGraph, runtimeStatus)

async function mountHeroGraph(
  container: HTMLDivElement,
  status: Element
): Promise<void> {
  const renderer = new CanvasGraphRenderer()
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
        createStyledEdge('orders-notify', 'orders', 'notify', '#77766E', false),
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

  engine.mount(container)
  const disposeInput = attachGraphInput(container, engine, renderer)
  window.addEventListener(
    'pagehide',
    () => {
      disposeInput()
      engine.destroy()
    },
    { once: true }
  )
  await engine.runLayout({ fitToView: { padding: 48 } })
  container.dataset.ready = 'true'
  status.textContent = 'interactive'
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
          fill: '#0C0C09',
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
    description.textContent = example.description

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
  resultCount: Element
): void {
  const sections = [...new Set(examples.map(({ section }) => section))].sort(
    compareSections
  )
  let activeSection = 'all'

  for (const section of ['all', ...sections]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.section = section
    button.textContent =
      section === 'all' ? 'All examples' : getSectionLabel(section)
    button.setAttribute('aria-pressed', String(section === activeSection))
    button.addEventListener('click', () => {
      activeSection = section
      for (const filter of filters.querySelectorAll('button')) {
        filter.setAttribute(
          'aria-pressed',
          String(filter.getAttribute('data-section') === activeSection)
        )
      }
      updateCatalog()
    })
    filters.append(button)
  }

  search.addEventListener('input', updateCatalog)
  updateCatalog()

  function updateCatalog(): void {
    const query = search.value.trim().toLocaleLowerCase()
    const filteredExamples = examples.filter((example) => {
      const matchesSection =
        activeSection === 'all' || example.section === activeSection
      const searchableText = [
        example.title,
        example.description,
        example.section,
        ...example.features
      ]
        .join(' ')
        .toLocaleLowerCase()

      return (
        matchesSection && (query.length === 0 || searchableText.includes(query))
      )
    })

    renderExamples(container, filteredExamples)
    resultCount.textContent = `${String(filteredExamples.length)} ${filteredExamples.length === 1 ? 'example' : 'examples'}`
  }
}

function renderExamples(
  container: Element,
  visibleExamples: ExampleMetadata[]
): void {
  container.replaceChildren()

  if (visibleExamples.length === 0) {
    const emptyState = document.createElement('p')
    emptyState.className = 'empty-state'
    emptyState.textContent =
      'No examples match that search. Try a feature such as layout, selection, styling, or export.'
    container.append(emptyState)
    return
  }

  const examplesBySection = new Map<string, ExampleMetadata[]>()

  for (const example of visibleExamples) {
    const sectionExamples = examplesBySection.get(example.section) ?? []
    sectionExamples.push(example)
    examplesBySection.set(example.section, sectionExamples)
  }

  const orderedSections = [...examplesBySection.keys()].sort(compareSections)

  for (const section of orderedSections) {
    const sectionElement = document.createElement('section')
    sectionElement.className = 'example-section'

    const heading = document.createElement('h3')
    heading.textContent = getSectionLabel(section)
    sectionElement.append(heading)

    const list = document.createElement('div')
    list.className = 'example-grid'

    for (const example of examplesBySection.get(section) ?? []) {
      list.append(createExampleRow(example))
    }

    sectionElement.append(list)
    container.append(sectionElement)
  }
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
    featureItem.textContent = feature.replaceAll('-', ' ')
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

  row.append(content, links)
  return row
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
  if (example.id === 'react-explorer') {
    return '../docs/guides/dependency-explorer.html'
  }

  if (example.id === 'react-basic') {
    return '../docs/getting-started/react.html'
  }

  if (
    example.features.some((feature) =>
      [
        'force-layout',
        'circular-layout',
        'grid-layout',
        'hierarchical-layout',
        'dag-layout'
      ].includes(feature)
    )
  ) {
    return '../docs/guides/layouts.html'
  }

  if (
    example.features.some((feature) =>
      ['theme', 'style-attributes', 'styled-edges'].includes(feature)
    )
  ) {
    return '../docs/guides/styling.html'
  }

  if (
    example.features.some((feature) =>
      [
        'hover',
        'selection',
        'click-selection',
        'node-dragging',
        'callbacks'
      ].includes(feature)
    )
  ) {
    return '../docs/guides/interactions.html'
  }

  return '../docs/getting-started/vanilla.html'
}
