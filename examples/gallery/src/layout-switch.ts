import { createView, flows } from '../../../blog/demos/layout-switch/view.js'
import type { LayoutName } from '../../../blog/demos/layout-switch/view.js'

const meaning: Record<LayoutName, string> = {
  hierarchy: 'Data flows from left to right, from the sources to the reports.',
  force:
    'Linked nodes pull together, so related parts end up next to each other.',
  rings: 'Every ring is one step further away from the marked node.',
  circle: 'All nodes are equal. Lines through the middle show who shares data.',
  grid: 'Names are easy to find in rows, and connections matter less.'
}

/** Returns a function that repaints the graph after a change of colors. */
export function mountLayoutSwitch(container: HTMLElement): () => void {
  const status = document.querySelector<HTMLElement>('#layout-meaning')!
  const choices = document.querySelectorAll<HTMLInputElement>(
    '.layout-choice input'
  )
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let layout: LayoutName = 'hierarchy'
  let marked = 'Orders'
  const colors = () => {
    const css = getComputedStyle(document.documentElement)
    return {
      paper: css.getPropertyValue('--layouts-paper').trim(),
      accent: css.getPropertyValue('--product-accent').trim(),
      onAccent: css.getPropertyValue('--product-on-accent').trim()
    }
  }
  let view = createView(container, colors())

  function show(durationMs: number): void {
    status.textContent = meaning[layout]
    const links = flows.filter((flow) => flow.includes(marked)).length
    container.setAttribute(
      'aria-label',
      `A reporting pipeline with 18 nodes and ${flows.length} links. ${marked} is marked and has ${links} links.`
    )
    void view.show(layout, marked, still.matches ? 0 : durationMs)
  }

  for (const choice of choices) {
    // A reload can restore the reader's last choice.
    if (choice.checked) layout = choice.value as LayoutName
    choice.addEventListener('change', () => {
      layout = choice.value as LayoutName
      show(1000)
    })
  }
  // Safari drops :focus-visible when the arrow keys move between the choices.
  const group = document.querySelector<HTMLElement>('.layout-choice')!
  group.addEventListener('keydown', () =>
    group.setAttribute('data-keyboard', '')
  )
  group.addEventListener('pointerdown', () =>
    group.removeAttribute('data-keyboard')
  )
  container.addEventListener('click', (event) => {
    const name = view.nodeAt(event)
    if (name === null || name === marked) return
    marked = name
    show(1000)
  })
  container.addEventListener('pointermove', (event) => {
    container.style.cursor = view.nodeAt(event) === null ? '' : 'pointer'
  })
  show(0)
  return () => {
    view.destroy()
    view = createView(container, colors())
    show(0)
  }
}
