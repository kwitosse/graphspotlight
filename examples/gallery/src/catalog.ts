const examplesList = document.querySelector('#examples-list')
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
  examplesList === null ||
  featuredSection === null ||
  exampleSearch === null ||
  exampleFilters === null ||
  exampleFeature === null ||
  exampleReset === null ||
  examplesResultCount === null
) {
  throw new Error('Graphora catalog shell is missing required DOM nodes.')
}

setupExampleCatalog(
  examplesList,
  exampleSearch,
  exampleFilters,
  exampleFeature,
  exampleReset,
  examplesResultCount,
  featuredSection
)
function setupExampleCatalog(
  container: Element,
  search: HTMLInputElement,
  filters: Element,
  featureSelect: HTMLSelectElement,
  reset: HTMLButtonElement,
  resultCount: Element,
  recommendations: HTMLElement
): void {
  const sections = [
    ...container.querySelectorAll<HTMLElement>('.example-section')
  ]
  const sectionIds = sections.map((element) => element.dataset.section!)
  const features = Array.from(featureSelect.options, (option) => option.value)
  const emptyState = container.querySelector<HTMLElement>('.empty-state')!
  let activeSection = ''
  let editingSearch = false

  const groups = sections.map((element) => {
    const section = element.dataset.section!
    const sectionLabel = element.querySelector('h3')!.textContent
    const list = element.querySelector('.example-grid')!
    const cards = [
      ...list.querySelectorAll<HTMLElement>('[data-example-id]')
    ].map((card) => {
      const features = [...card.querySelectorAll<HTMLElement>('[data-feature]')]
      const featureIds = features.map((item) => item.dataset.feature!)
      const content = card.querySelector('.example-content')!
      const searchableText = [
        content.querySelector('h4')!.textContent,
        content.querySelector('p')!.textContent,
        card.dataset.prompt,
        section,
        sectionLabel,
        card.dataset.task,
        ...featureIds,
        ...features.map((item) => item.textContent)
      ]
        .join(' ')
        .toLowerCase()
      attachPreview(card)
      return { element: card, featureIds, searchableText }
    })
    return { section, element, list, cards }
  })

  const buttons = [
    ...filters.querySelectorAll<HTMLButtonElement>('button[data-section]')
  ].map((button) => {
    const section = button.dataset.section!
    button.addEventListener('click', () => {
      activeSection = section
      editingSearch = false
      commitFilters('push')
    })
    button.disabled = false
    return { section, button }
  })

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
  search.disabled = false
  featureSelect.disabled = false
  reset.disabled = false

  function restoreFilters(): void {
    const params = new URLSearchParams(location.search)
    search.value = params.get('q')?.trim() ?? ''
    const section = params.get('section') ?? ''
    activeSection = sectionIds.includes(section) ? section : ''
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
          (!feature || card.featureIds.includes(feature)) &&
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
    if (resultCount.textContent?.trim() !== message)
      resultCount.textContent = message
  }
}

function attachPreview(card: HTMLElement): void {
  const preview = card.querySelector('.example-preview')!
  const template = preview.querySelector('template')
  if (!template) return

  const image = template.content.querySelector('img')!
  const fallback = preview.querySelector('p')!
  image.addEventListener(
    'error',
    () => {
      image.remove()
      fallback.hidden = false
    },
    { once: true }
  )
  fallback.hidden = true
  template.replaceWith(template.content)
}

export {}
