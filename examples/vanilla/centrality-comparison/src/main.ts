import { createGraphEngine } from '@graphspotlight/engine'
import { observeDemoFit } from '../../../shared/demo-fit.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import { compareDistrictCentrality, districtRoutes } from './recipe.js'
import './style.css'

const graph = document.querySelector<HTMLDivElement>('#graph')!
const metric = document.querySelector<HTMLSelectElement>('#metric')!
const limited = document.querySelector<HTMLInputElement>('#limit-work')!
const status = document.querySelector<HTMLOutputElement>('#analysis-status')!
const explanation =
  document.querySelector<HTMLParagraphElement>('#explanation')!
const results = document.querySelector<HTMLTableSectionElement>('#results')!

const metrics = {
  degree: 'Market has the most links, counting both directions.',
  pageRank:
    'Depot is linked from other important places, so visitors end up there most often.',
  betweenness:
    'Transfer lies on most of the shortest routes, because it joins the two districts.',
  harmonicReachability:
    'Park gets to all other places in the fewest steps. No route leads out of Terminal.'
} as const
type Metric = keyof typeof metrics
const format = new Intl.NumberFormat('en', { maximumFractionDigits: 3 })

// Phones are tall, so the same map runs from top to bottom there.
const tall = window.innerWidth < 700
const engine = createGraphEngine({
  graph: tall
    ? {
        ...districtRoutes,
        nodes: districtRoutes.nodes.map(({ position: { x, y }, ...node }) => ({
          ...node,
          position: { x: 280 - y * 1.25, y: x }
        }))
      }
    : districtRoutes,
  renderer: new DemoShellRenderer({ labels: { minZoom: 0 } }),
  theme: {
    node: { radius: 13, fill: '#cddbe6', stroke: '#475569', strokeWidth: 2 },
    edge: { stroke: '#64748b', strokeWidth: 1.8 },
    label: { visible: true, fontSize: 16 }
  }
})
engine.mount(graph)
const stopFit = observeDemoFit(
  graph,
  engine,
  () =>
    tall
      ? { minX: -75, minY: 80, maxX: 245, maxY: 850 }
      : { minX: 80, minY: 32, maxX: 840, maxY: 280 },
  { padding: 12, extent: 'rendered' }
)

let comparison = compareDistrictCentrality()

function displayResults(): void {
  const selected = metric.value as Metric
  const ordered = [...comparison.rows].sort(
    (a, b) =>
      (b[selected] ?? -1) - (a[selected] ?? -1) || a.name.localeCompare(b.name)
  )
  const best = ordered[0][selected]
  const leaders = new Set(
    best === null
      ? []
      : ordered.filter((row) => row[selected] === best).map((row) => row.name)
  )
  explanation.textContent =
    best === null
      ? 'This measure is unavailable for the current run.'
      : metrics[selected]
  status.value =
    comparison.centrality.status === 'complete'
      ? `Centrality complete · ${format.format(comparison.centrality.work)} work units`
      : `Centrality incomplete (${comparison.centrality.reason} limit) · scores withheld`
  if (!comparison.pageRankConverged)
    status.value += ' · PageRank did not converge'

  results.replaceChildren(
    ...ordered.map((row) => {
      const entry = document.createElement('tr')
      if (leaders.has(row.name)) entry.dataset.leader = 'true'
      const name = document.createElement('th')
      name.scope = 'row'
      name.textContent = row.name
      entry.append(name)
      for (const key of Object.keys(metrics) as Metric[]) {
        const cell = entry.insertCell()
        const score = row[key]
        cell.textContent = score === null ? 'Unavailable' : format.format(score)
      }
      return entry
    })
  )
  document
    .querySelectorAll<HTMLTableCellElement>('th[data-metric]')
    .forEach((header) => {
      if (header.dataset.metric === selected)
        header.setAttribute('aria-sort', 'descending')
      else header.removeAttribute('aria-sort')
    })
  engine.setStyleRules({
    edges: [
      {
        id: 'one-way',
        when: (edge) => edge.directed,
        appearance: { edge: { arrow: { end: true } } }
      }
    ],
    nodes: [
      {
        // The higher the score, the larger the place.
        id: 'score',
        appearance: (node) => {
          const score =
            comparison.rows.find(({ name }) => name === node.id)?.[selected] ??
            0
          return { node: { radius: best ? 11 + (11 * score) / best : 13 } }
        }
      },
      {
        id: 'leader',
        when: (node) => leaders.has(String(node.id)),
        appearance: {
          node: { fill: '#f5bf59', stroke: '#854d0e' }
        }
      }
    ]
  })
}

metric.addEventListener('change', displayResults)
limited.addEventListener('change', () => {
  comparison = compareDistrictCentrality(limited.checked ? 50 : 10000)
  displayResults()
})
displayResults()
window.addEventListener(
  'pagehide',
  () => {
    stopFit()
    engine.destroy()
  },
  { once: true }
)
