import { watchColorMode } from '../../../examples/shared/product-appearance'
import '../../../examples/shared/product.css'
import './style.css'
import { createView, flows, names } from './view'
import type { LayoutName } from './view'

const container = document.querySelector<HTMLElement>('#graph')!
const status = document.querySelector<HTMLElement>('#status')!
const select = document.querySelector<HTMLSelectElement>('#marked')!
const choices = document.querySelectorAll<HTMLInputElement>('[name=layout]')
const still = matchMedia('(prefers-reduced-motion: reduce)')

let view = createView(container)
let layout: LayoutName = 'hierarchy'

/** Every node that can be reached along the arrows (1) or against them (-1). */
function reach(start: string, step: 1 | -1): number {
  const seen = new Set([start])
  for (const name of seen)
    for (const flow of flows) {
      const [from, to] = step === 1 ? flow : [flow[1], flow[0]]
      if (from === name) seen.add(to)
    }
  return seen.size - 1
}

/** How many nodes are 1, 2, 3 ... links away, whatever their direction. */
function distances(start: string): number[] {
  const seen = new Set([start])
  const counts: number[] = []
  for (let ring = [start]; ring.length;) {
    const next = names.filter(
      (name) =>
        !seen.has(name) &&
        flows.some(
          ([a, b]) =>
            (a === name && ring.includes(b)) || (b === name && ring.includes(a))
        )
    )
    for (const name of next) seen.add(name)
    if (next.length) counts.push(next.length)
    ring = next
  }
  return counts
}

const count = (nodes: number): string =>
  nodes === 0 ? 'no nodes' : nodes === 1 ? '1 node' : `${nodes} nodes`

function describe(marked: string): string {
  if (layout === 'hierarchy') {
    const left = reach(marked, -1)
    const right = reach(marked, 1)
    return `${marked} needs ${count(left)}, and ${count(right)} ${right === 1 ? 'needs' : 'need'} ${marked}. Data flows from left to right.`
  }
  if (layout === 'force')
    return `Linked nodes pull together. Left, right, up and down have no meaning.`
  if (layout === 'rings')
    return `Nodes on each ring from ${marked} outward: ${distances(marked).join(', ')}. Only the arrows show direction.`
  if (layout === 'circle')
    return `All nodes are equal, in the order of the list. Closeness does not mean a link.`
  return `Rows in the order of the list. Names are easy to find, but lines run behind other nodes.`
}

function show(durationMs: number): void {
  const marked = select.value
  status.textContent = describe(marked)
  container.setAttribute(
    'aria-label',
    `Reporting pipeline with ${names.length} nodes and ${flows.length} links, ${marked} marked. ${status.textContent}`
  )
  void view.show(layout, marked, still.matches ? 0 : durationMs)
}

for (const name of names) select.add(new Option(name))
select.value = 'Orders'
select.addEventListener('change', () => show(900))
for (const choice of choices) {
  // A reload can restore the reader's last choice.
  if (choice.checked) layout = choice.value as LayoutName
  choice.addEventListener('change', () => {
    layout = choice.value as LayoutName
    show(900)
  })
}
container.addEventListener('click', (event) => {
  const name = view.nodeAt(event)
  if (name === null || name === select.value) return
  select.value = name
  show(900)
})
container.addEventListener('pointermove', (event) => {
  container.style.cursor = view.nodeAt(event) === null ? '' : 'pointer'
})
watchColorMode(document.documentElement, () => {
  view.destroy()
  view = createView(container)
  show(0)
})
show(0)
