import '../../shared/product.css'
import './style.css'
import { mountAppearance } from '../../shared/product-appearance.js'

const appearance = document.querySelector<HTMLSelectElement>('#appearance')
if (appearance === null)
  throw new Error('GraphSpotlight page shell is missing its appearance control')

// Home has the interactive graph. The examples page shares this shell without it.
const heroGraph = document.querySelector<HTMLDivElement>('#hero-graph')
let repaintHero = () => {}
const disposeAppearance = mountAppearance(
  document.documentElement,
  appearance,
  matchMedia('(prefers-color-scheme: dark)'),
  () => localStorage,
  () => repaintHero()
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
  const status = document.querySelector('#runtime-status')!
  const fallback = container.querySelector<HTMLElement>('#hero-fallback')!
  const message = fallback.querySelector<HTMLElement>('p')!
  const companion = document.querySelector<HTMLElement>('#hero-items')!
  const companionStatus =
    document.querySelector<HTMLElement>('#hero-items-status')!
  let hero: ReturnType<typeof import('./hero.js').mountHeroGraph> | undefined
  let disposed = false
  repaintHero = () => hero?.repaint()

  async function startHero(): Promise<void> {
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

  function onHide(event: PageTransitionEvent): void {
    if (event.persisted || disposed) return
    disposed = true
    window.removeEventListener('pagehide', onHide)
    hero?.dispose()
    hero = undefined
    companionStatus.textContent =
      'The sample has been released. Reload this page to explore its graph items.'
  }

  window.addEventListener('pagehide', onHide)
  void startHero()
}
