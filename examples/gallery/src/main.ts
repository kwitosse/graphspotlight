import '../../shared/product.css'
import './style.css'
import { mountAppearance } from '../../shared/product-appearance.js'

const heroGraph = document.querySelector<HTMLDivElement>('#hero-graph')
const runtimeStatus = document.querySelector('#runtime-status')
const appearance = document.querySelector<HTMLSelectElement>('#appearance')
if (heroGraph === null || runtimeStatus === null || appearance === null) {
  throw new Error(
    'GraphSpotlight landing page shell is missing required DOM nodes.'
  )
}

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
    window.removeEventListener('hashchange', onFragmentChange)
    document.removeEventListener('scroll', trackCatalogArrival)
    heroPanel.removeEventListener('focusin', watchHero)
  }

  function watchHero(): void {
    stopWatchingInitialFragment()
    observer?.observe(heroPanel)
  }

  // The shorter introduction can share a viewport with the catalog heading.
  // Arm lazy loading once the map has left view, or when the visitor turns back.
  let lastScrollY = window.scrollY
  function trackCatalogArrival(): void {
    const y = window.scrollY
    if (heroPanel.getBoundingClientRect().bottom <= 0 || y < lastScrollY)
      watchHero()
    lastScrollY = y
  }

  function onFragmentChange(): void {
    if (location.hash !== '#examples') watchHero()
  }

  function observeHero(): void {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) void startHero()
      }
    })
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined
    if (location.hash !== '#examples' || navigation?.type === 'back_forward') {
      watchHero()
      return
    }
    window.addEventListener('hashchange', onFragmentChange)
    document.addEventListener('scroll', trackCatalogArrival, { passive: true })
    heroPanel.addEventListener('focusin', watchHero)
    lastScrollY = window.scrollY
    trackCatalogArrival()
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
