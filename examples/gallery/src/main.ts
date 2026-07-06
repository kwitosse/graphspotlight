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

const examples = manifest.examples as ExampleMetadata[]

const exampleCount = document.querySelector('#example-count')
const featureCount = document.querySelector('#feature-count')
const examplesList = document.querySelector('#examples')

if (!exampleCount || !featureCount || !examplesList) {
  throw new Error('Examples gallery shell is missing required DOM nodes.')
}

const uniqueFeatures = new Set(examples.flatMap((example) => example.features))

exampleCount.textContent = `${examples.length} examples`
featureCount.textContent = `${uniqueFeatures.size} feature tags`

const sectionOrder = ['vanilla', 'react', 'performance']
const examplesBySection = new Map<string, ExampleMetadata[]>()

for (const example of examples) {
  const sectionExamples = examplesBySection.get(example.section) ?? []
  sectionExamples.push(example)
  examplesBySection.set(example.section, sectionExamples)
}

const orderedSections = [...examplesBySection.keys()].sort((first, second) => {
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
})

for (const section of orderedSections) {
  const sectionElement = document.createElement('section')
  sectionElement.className = 'example-section'

  const heading = document.createElement('h2')
  heading.textContent = section
  sectionElement.append(heading)

  const list = document.createElement('div')
  list.className = 'example-grid'

  for (const example of examplesBySection.get(section) ?? []) {
    list.append(createExampleRow(example))
  }

  sectionElement.append(list)
  examplesList.append(sectionElement)
}

function createExampleRow(example: ExampleMetadata): HTMLElement {
  const row = document.createElement('article')
  row.className = 'example-row'
  row.dataset.exampleId = example.id

  const content = document.createElement('div')
  content.className = 'example-content'

  const title = document.createElement('h3')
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
    createDefinition('Source', null, example.sourcePath),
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

  if (href) {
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
