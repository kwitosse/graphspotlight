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
}

const examples = manifest.examples as ExampleMetadata[]
const sectionOrder = ['vanilla', 'react', 'performance']

const docsEntries: DocsEntry[] = [
  {
    title: 'Graph data',
    description:
      'Raw graph shape, normalization rules, selectors, mutations, and events.',
    path: 'docs/concepts/graph-data.md',
    label: 'Model relationships'
  },
  {
    title: 'Engine lifecycle',
    description:
      'Mounting, rendering, resizing, layout execution, and teardown.',
    path: 'docs/concepts/engine-lifecycle.md',
    label: 'Run the canvas'
  },
  {
    title: 'Rendering and layouts',
    description:
      'Canvas renderer responsibilities, viewport, picking, and layout contracts.',
    path: 'docs/concepts/rendering-and-layouts.md',
    label: 'Draw with intent'
  },
  {
    title: 'React adapter',
    description:
      'React wrapper responsibilities, ref behavior, examples, and current limits.',
    path: 'docs/concepts/react.md',
    label: 'Adopt in React'
  }
]

const heroGraph = document.querySelector<HTMLDivElement>('#hero-graph')
const runtimeStatus = document.querySelector('#runtime-status')
const exampleCount = document.querySelector('#example-count')
const featureCount = document.querySelector('#feature-count')
const examplesList = document.querySelector('#examples-list')
const docsList = document.querySelector('#docs-list')

if (
  heroGraph === null ||
  runtimeStatus === null ||
  exampleCount === null ||
  featureCount === null ||
  examplesList === null ||
  docsList === null
) {
  throw new Error('Graphora landing page shell is missing required DOM nodes.')
}

const uniqueFeatures = new Set(examples.flatMap((example) => example.features))

exampleCount.textContent = String(examples.length)
featureCount.textContent = String(uniqueFeatures.size)

renderDocs(docsList)
renderExamples(examplesList)
void mountHeroGraph(heroGraph, runtimeStatus)

async function mountHeroGraph(
  container: HTMLDivElement,
  status: Element
): Promise<void> {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        createStyledNode('core', 'Core', '#0C0C09', 27),
        createStyledNode('engine', 'Engine', '#312C85', 31),
        createStyledNode('renderer', 'Renderer', '#0C0C09', 25),
        createStyledNode('layouts', 'Layouts', '#16A34A', 22),
        createStyledNode('interactions', 'Interactions', '#D97706', 22),
        createStyledNode('react', 'React', '#312C85', 22),
        createStyledNode('docs', 'Docs', '#0C0C09', 19)
      ],
      edges: [
        createStyledEdge('core-engine', 'core', 'engine', '#312C85', true),
        createStyledEdge(
          'engine-renderer',
          'engine',
          'renderer',
          '#312C85',
          true
        ),
        createStyledEdge(
          'engine-layouts',
          'engine',
          'layouts',
          '#16A34A',
          true
        ),
        createStyledEdge(
          'engine-interactions',
          'engine',
          'interactions',
          '#D97706',
          true
        ),
        createStyledEdge('engine-react', 'engine', 'react', '#312C85', false),
        createStyledEdge('docs-engine', 'docs', 'engine', '#77766E', false),
        createStyledEdge('docs-react', 'docs', 'react', '#77766E', false)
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
  status.textContent = 'ready'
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

    const path = document.createElement('a')
    path.href = `../${entry.path}`
    path.textContent = entry.path

    article.append(label, title, description, path)
    container.append(article)
  }
}

function renderExamples(container: Element): void {
  const examplesBySection = new Map<string, ExampleMetadata[]>()

  for (const example of examples) {
    const sectionExamples = examplesBySection.get(example.section) ?? []
    sectionExamples.push(example)
    examplesBySection.set(example.section, sectionExamples)
  }

  const orderedSections = [...examplesBySection.keys()].sort(compareSections)

  for (const section of orderedSections) {
    const sectionElement = document.createElement('section')
    sectionElement.className = 'example-section'

    const heading = document.createElement('h3')
    heading.textContent = section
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
    featureItem.textContent = feature
    features.append(featureItem)
  }

  content.append(title, description, features)

  const links = document.createElement('dl')
  links.className = 'example-links'
  links.append(
    createDefinition('Preview', example.previewPath, example.previewPath),
    createDefinition(
      'Source',
      `../source/${example.sourcePath}`,
      example.sourcePath
    ),
    createDefinition('Build', null, `pnpm ${example.buildScript}`)
  )

  row.append(content, links)
  return row
}

function createDefinition(
  label: string,
  href: string | null,
  value: string
): DocumentFragment {
  const fragment = document.createDocumentFragment()

  const term = document.createElement('dt')
  term.textContent = label

  const detail = document.createElement('dd')

  if (href !== null) {
    const link = document.createElement('a')
    link.href = href
    link.textContent = value
    detail.append(link)
  } else {
    const code = document.createElement('code')
    code.textContent = value
    detail.append(code)
  }

  fragment.append(term, detail)
  return fragment
}
