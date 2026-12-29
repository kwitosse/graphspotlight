import chapterAliases from '../chapter-aliases.json'

const examplesList = document.querySelector('#examples-list')
const gallery = document.querySelector<HTMLElement>('#examples')
const exampleSearch =
  document.querySelector<HTMLInputElement>('#example-search')
const exampleFilters = document.querySelector('#example-filters')
const exampleTasks = document.querySelector('#example-tasks')
const exampleFeature =
  document.querySelector<HTMLSelectElement>('#example-feature')
const exampleReset = document.querySelector<HTMLButtonElement>('#example-reset')
const examplesResultCount = document.querySelector('#examples-result-count')

if (
  examplesList === null ||
  gallery === null ||
  exampleSearch === null ||
  exampleFilters === null ||
  exampleTasks === null ||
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
  exampleTasks,
  exampleFeature,
  exampleReset,
  examplesResultCount,
  gallery
)
// Browsers can reapply the catalog fragment after restoring the saved offset.
// Remember the card in view too: line breaks above it can still change while
// the web font loads, and scroll anchoring then keeps that card in place.
type CatalogPosition = { y: number; card?: string; top?: number }

// Save while the visitor reads, not on pagehide: when leaving with Back, WebKit
// has already moved on, and the write would replace the other page's state.
let positionTimer = 0
function rememberPosition(): void {
  clearTimeout(positionTimer)
  if (!location.hash) return
  const position: CatalogPosition = { y: scrollY }
  for (const card of document.querySelectorAll<HTMLElement>(
    '[data-example-id]'
  )) {
    const { top, bottom } = card.getBoundingClientRect()
    if (bottom <= innerHeight / 2) continue
    if (top < innerHeight) {
      position.card = card.dataset.exampleId
      position.top = top
    }
    break
  }
  history.replaceState({ ...history.state, galleryPosition: position }, '')
}
addEventListener(
  'scroll',
  () => {
    clearTimeout(positionTimer)
    positionTimer = window.setTimeout(rememberPosition, 150)
  },
  { passive: true }
)
addEventListener(
  'click',
  ({ target }) => {
    if (target instanceof Element && target.closest('a')) rememberPosition()
  },
  { capture: true }
)
addEventListener('pagehide', () => clearTimeout(positionTimer))

window.addEventListener('pageshow', (event) => {
  const navigation = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined
  const saved = history.state?.galleryPosition as CatalogPosition | undefined
  if (
    !location.hash ||
    !(event.persisted || navigation?.type === 'back_forward') ||
    !saved
  )
    return
  const restore = () => {
    const card =
      saved.card &&
      document.querySelector(`[data-example-id="${CSS.escape(saved.card)}"]`)
    const top = card
      ? scrollY + card.getBoundingClientRect().top - saved.top!
      : saved.y
    if (Math.abs(scrollY - top) >= 1) scrollTo({ top, behavior: 'instant' })
  }
  requestAnimationFrame(restore)
  // The web font can still change text heights, so align the card once more
  // unless the reader has already moved on.
  const moved = new AbortController()
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    addEventListener(type, () => moved.abort(), {
      once: true,
      passive: true,
      signal: moved.signal
    })
  void document.fonts.ready.then(() => {
    if (!moved.signal.aborted) requestAnimationFrame(restore)
    moved.abort()
  })
})

function setupExampleCatalog(
  container: Element,
  search: HTMLInputElement,
  filters: Element,
  taskButtons: Element,
  featureSelect: HTMLSelectElement,
  reset: HTMLButtonElement,
  resultCount: Element,
  gallery: HTMLElement
): void {
  const sections = [
    ...container.querySelectorAll<HTMLElement>('.example-section')
  ]
  const taskIds = sections.map((element) => element.dataset.task!)
  const main = container.closest<HTMLElement>('.catalog-main')!
  const sectionIds = Array.from(
    filters.querySelectorAll<HTMLElement>('[data-section]'),
    (button) => button.dataset.section!
  )
  const features = Array.from(featureSelect.options, (option) => option.value)
  // Apps, templates and the tour step aside while a filter is active.
  const introduction = [...gallery.querySelectorAll<HTMLElement>('.unfiltered')]
  const templates = gallery.querySelector<HTMLElement>('#templates')
  const templateCards = [
    ...gallery.querySelectorAll<HTMLElement>('[data-template]')
  ].map((element) => ({
    element,
    searchableText: element.textContent!.toLowerCase()
  }))
  const stories = gallery.querySelector<HTMLElement>('#stories')!
  const storiesCount = stories.querySelector('#stories-count')!
  const storyLinks = [
    ...stories.querySelectorAll<HTMLElement>('[data-story]')
  ].map((element) => ({
    element,
    task: element.dataset.task!,
    searchableText: (
      element.textContent +
      ' ' +
      element.dataset.keywords
    ).toLowerCase()
  }))
  const emptyState = container.querySelector<HTMLElement>('.empty-state')!
  let activeSection = ''
  let activeTask = ''
  let editingSearch = false
  let restoring = false

  const groups = sections.map((element) => {
    const task = element.dataset.task!
    const heading = element.querySelector('h2')!
    const taskLabel = heading.textContent
    const list = element.querySelector('.example-grid')!
    const cards = [
      ...list.querySelectorAll<HTMLElement>('[data-example-id]')
    ].map((card) => {
      const section = card.dataset.section!
      const featureIds = card.dataset.features!.split(' ')
      const content = card.querySelector('.example-content')!
      const searchableText = [
        content.querySelector('h3')!.textContent,
        content.querySelector('p')!.textContent,
        card.dataset.prompt,
        card.dataset.keywords,
        card.dataset.exampleId!.replaceAll('-', ' '),
        section,
        taskLabel,
        ...featureIds,
        ...featureIds.map((feature) => feature.replaceAll('-', ' '))
      ]
        .join(' ')
        .toLowerCase()
      attachPreview(card)
      return { element: card, section, featureIds, searchableText }
    })
    return { task, element, list, cards }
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

  const categories = [
    ...taskButtons.querySelectorAll<HTMLButtonElement>('button[data-task]')
  ].map((button) => {
    const task = button.dataset.task!
    button.addEventListener('click', () => {
      activeTask = task
      editingSearch = false
      commitFilters('push')
      // A long list can shrink above the viewport. Show the new results.
      if (main.getBoundingClientRect().top < 0)
        main.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
    button.disabled = false
    return { task, button }
  })

  featureSelect.addEventListener('change', () => {
    editingSearch = false
    commitFilters('push')
  })
  reset.addEventListener('click', () => {
    search.value = ''
    activeSection = ''
    activeTask = ''
    featureSelect.value = ''
    editingSearch = false
    commitFilters('push')
    // The button hides itself, so keep keyboard focus in the filters.
    search.focus()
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
    const requested = params.get('task') ?? ''
    const task = currentTask(requested)
    activeTask = taskIds.includes(task) ? task : ''
    const feature = params.get('feature') ?? ''
    featureSelect.value = features.includes(feature) ? feature : ''
    editingSearch = false
    restoring = true
    commitFilters('replace')
    restoring = false
  }

  let settling = 0
  function commitFilters(mode: 'push' | 'replace'): boolean {
    const url = new URL(location.href)
    for (const [key, value] of [
      ['q', search.value.trim()],
      ['section', activeSection],
      ['feature', featureSelect.value],
      ['task', activeTask]
    ] as const) {
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    const changed = url.href !== location.href
    // Hiding the apps moves the catalog up. Keep it under the reader's eyes,
    // except on a restored entry, where the browser sets the position.
    const top = main.getBoundingClientRect().top
    if (changed) {
      if (mode === 'push') history.pushState(history.state, '', url)
      else history.replaceState(history.state, '', url)
    }
    if (restoring) {
      updateCatalog()
      return changed
    }
    // The browser's own scroll anchoring would move the page a second time.
    const root = document.documentElement
    root.style.setProperty('overflow-anchor', 'none')
    updateCatalog()
    const moved = Math.round(main.getBoundingClientRect().top - top)
    if (moved) scrollBy({ top: moved, behavior: 'instant' })
    // The caller can still scroll to the results or move the focus.
    let settled = top
    queueMicrotask(() => {
      settled = main.getBoundingClientRect().top
    })
    cancelAnimationFrame(settling)
    settling = requestAnimationFrame(() => {
      settling = requestAnimationFrame(() => {
        // WebKit can still do it. Undo a jump of that size, not a small scroll.
        const extra = Math.round(main.getBoundingClientRect().top - settled)
        if (moved && Math.abs(extra) > Math.abs(moved) / 2)
          scrollBy({ top: extra, behavior: 'instant' })
        root.style.removeProperty('overflow-anchor')
      })
    })
    return changed
  }

  function updateCatalog(): void {
    for (const { section, button } of buttons) {
      button.setAttribute('aria-pressed', String(section === activeSection))
    }

    for (const { task, button } of categories) {
      button.setAttribute('aria-pressed', String(task === activeTask))
      // On phones the categories are a rail. Bring the active one into view.
      if (task === activeTask)
        taskButtons.scrollLeft =
          button.offsetLeft - (taskButtons.clientWidth - button.offsetWidth) / 2
    }

    // Every word has to appear, in any order.
    const words = search.value.trim().toLowerCase().split(/\s+/)
    const matches = (text: string) => words.every((word) => text.includes(word))
    const query = search.value.trim()
    const feature = featureSelect.value
    const filtered = Boolean(query || activeSection || feature || activeTask)
    gallery.toggleAttribute('data-filtered', filtered)
    for (const element of introduction) element.hidden = filtered
    reset.hidden = !filtered
    let count = 0
    for (const { task, element, list, cards } of groups) {
      const visibleCards = cards.filter((card) => {
        const visible =
          (!activeTask || activeTask === task) &&
          (!activeSection || activeSection === card.section) &&
          (!feature || card.featureIds.includes(feature)) &&
          matches(card.searchableText)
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
    // Templates have no platform, category or feature, so only text finds them.
    const searchable = !activeSection && !feature && !activeTask
    let templateCount = 0
    for (const { element, searchableText } of templateCards) {
      const visible = searchable && matches(searchableText)
      element.hidden = !visible
      if (visible) templateCount += 1
    }
    if (templates) templates.hidden = templateCount === 0
    // Stories have a category, but no platform or feature.
    let storyCount = 0
    for (const { element, task, searchableText } of storyLinks) {
      const visible =
        filtered &&
        !activeSection &&
        !feature &&
        (!activeTask || activeTask === task) &&
        matches(searchableText)
      element.hidden = !visible
      if (visible) storyCount += 1
    }
    stories.hidden = storyCount === 0
    const found = `${storyCount} ${storyCount === 1 ? 'example' : 'examples'}`
    if (storiesCount.textContent !== found) storiesCount.textContent = found
    emptyState.hidden = count + templateCount + storyCount > 0
    const message = `${count} ${count === 1 ? 'example' : 'examples'}`
    if (resultCount.textContent?.trim() !== message)
      resultCount.textContent = message
  }
}

// Categories were renamed. Links shared under an earlier name still resolve.
function currentTask(task: string): string {
  const renamed: Record<string, string> = chapterAliases
  return Object.hasOwn(renamed, task) ? renamed[task] : task
}

function attachPreview(card: HTMLElement): void {
  const preview = card.querySelector('.example-preview')!
  const fallback = preview.querySelector('p')!
  for (const image of preview.querySelectorAll('img')) {
    const fail = () => {
      image.remove()
      fallback.hidden = false
    }
    if (image.complete && image.currentSrc && !image.naturalWidth) fail()
    else image.addEventListener('error', fail, { once: true })
  }
}
