import '../../shared/product.css'
import './style.css'
import { mountAppearance } from '../../shared/product-appearance.js'

const heroGraph = document.querySelector<HTMLDivElement>('#hero-graph')
const runtimeStatus = document.querySelector('#runtime-status')
const appearance = document.querySelector<HTMLSelectElement>('#appearance')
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
  heroGraph === null ||
  runtimeStatus === null ||
  appearance === null ||
  examplesList === null ||
  featuredSection === null ||
  exampleSearch === null ||
  exampleFilters === null ||
  exampleFeature === null ||
  exampleReset === null ||
  examplesResultCount === null
) {
  throw new Error('Graphora landing page shell is missing required DOM nodes.')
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
  let disposed = false
  const disposeAppearance = mountAppearance(
    document.documentElement,
    appearance,
    matchMedia('(prefers-color-scheme: dark)'),
    () => localStorage,
    () => hero?.repaint()
  )

  async function startHero(): Promise<void> {
    observer?.disconnect()
    if (disposed) return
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
