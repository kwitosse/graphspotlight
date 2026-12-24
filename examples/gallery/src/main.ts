import '../../shared/product.css'
import './shell.css'
import './home.css'
import './catalog.css'
import { mountAppearance } from '../../shared/product-appearance.js'

const appearance = document.querySelector<HTMLSelectElement>('#appearance')
if (appearance === null)
  throw new Error('GraphSpotlight page shell is missing its appearance control')

// Home has the interactive graph. The examples page shares this shell without it.
const heroGraph = document.querySelector<HTMLDivElement>('#hero-graph')
let repaintHero = () => {}
let repaintLayouts = () => {}
const disposeAppearance = mountAppearance(
  document.documentElement,
  appearance,
  matchMedia('(prefers-color-scheme: dark)'),
  () => localStorage,
  () => {
    repaintHero()
    repaintLayouts()
  }
)
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) disposeAppearance()
})
if (heroGraph) setupHero(heroGraph)

const copyInstall = document.querySelector<HTMLButtonElement>('#install-copy')
const installCommand = document.querySelector('#install-command')
// Browsers offer the clipboard only on secure pages.
if (copyInstall && installCommand && navigator.clipboard) {
  const label = copyInstall.firstChild!
  let reset: ReturnType<typeof setTimeout> | undefined
  copyInstall.hidden = false
  copyInstall.addEventListener('click', async () => {
    clearTimeout(reset)
    try {
      await navigator.clipboard.writeText(installCommand.textContent!.trim())
      label.nodeValue = 'Copied'
    } catch {
      label.nodeValue = 'Copy failed'
    }
    reset = setTimeout(() => (label.nodeValue = 'Copy'), 2000)
  })
}

function setupHero(container: HTMLDivElement): void {
  const byId = <T extends HTMLElement>(id: string): T => {
    const element = document.getElementById(id)
    if (!element) throw new Error(`Home is missing #${id}`)
    return element as T
  }
  const fallback = byId('hero-fallback')
  const message = fallback.querySelector<HTMLElement>('p')!
  const facts = byId('hero-facts')
  const elements = {
    container,
    find: byId<HTMLInputElement>('hero-find'),
    options: byId<HTMLDataListElement>('hero-packages'),
    name: byId('hero-name'),
    way: byId('hero-way'),
    facts,
    open: byId<HTMLAnchorElement>('hero-open'),
    tour: byId<HTMLButtonElement>('hero-tour')
  }
  let hero: ReturnType<typeof import('./hero.js').mountHeroGraph> | undefined
  let disposed = false
  repaintHero = () => hero?.repaint()

  async function startHero(): Promise<void> {
    try {
      const { mountHeroGraph } = await import('./hero.js')
      if (disposed) return
      hero = mountHeroGraph(elements)
      await hero.ready
      if (disposed) return
      container.dataset.ready = 'true'
      fallback.hidden = true
    } catch {
      if (disposed) return
      hero?.dispose()
      hero = undefined
      container.dataset.ready = 'false'
      message.textContent =
        'The interactive sample could not start. You can still open the npm explorer or read the getting started guide.'
      elements.way.textContent = 'The sample is not available.'
      fallback.hidden = false
    }
  }

  function onHide(event: PageTransitionEvent): void {
    if (event.persisted || disposed) return
    disposed = true
    window.removeEventListener('pagehide', onHide)
    hero?.dispose()
    hero = undefined
    facts.textContent = 'Reload this page to explore the packages.'
  }

  window.addEventListener('pagehide', onHide)
  void startHero()
}

// The layout switch loads when it comes near the screen.
const layoutGraph = document.querySelector<HTMLElement>('#layout-graph')
if (layoutGraph) {
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      near.disconnect()
      void import('./layout-switch.js').then(({ mountLayoutSwitch }) => {
        repaintLayouts = mountLayoutSwitch(layoutGraph)
      })
    },
    { rootMargin: '500px' }
  )
  near.observe(layoutGraph)
}
