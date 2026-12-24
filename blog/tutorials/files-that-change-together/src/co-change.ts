import { detectCommunities } from '@graphspotlight/analytics'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  createSelectionState,
  type SelectionStateInput
} from '@graphspotlight/interactions'
import { createForceLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, createAtlasTheme } from '@graphspotlight/renderer'
import graph from './graph.json'

interface Pair {
  id: string
  source: string
  target: string
  commits: string[]
  score: number
}
const pairs: Pair[] = graph.pairs
const subjects: Record<string, string> = graph.subjects
const paths = [...new Set(pairs.flatMap((pair) => [pair.source, pair.target]))]

// Use the file name, or 'folder/index.ts' if several files are called index.ts.
const lastParts = (path: string, count: number) =>
  path.split('/').slice(-count).join('/')
const names = paths.map((path) => lastParts(path, 1))
const labelOf = (path: string) => {
  const name = lastParts(path, 1)
  const isUnique = names.indexOf(name) === names.lastIndexOf(name)
  return isUnique ? name : lastParts(path, 2)
}

const find = <T extends HTMLElement>(id: string) =>
  document.querySelector<T>(`#${id}`)!
const groupColors = {
  light: ['#257de0', '#f47230', '#00b894'],
  dark: ['#338ced', '#e76624', '#00a888']
}

const renderer = new CanvasGraphRenderer<unknown, Pair>({
  labels: { avoidNodeOverlap: true, minZoom: 0 }
})
const engine = createGraphEngine<unknown, Pair>({
  graph: {
    nodes: paths.map((path) => ({ id: path, label: labelOf(path) })),
    edges: pairs.map((pair) => ({ ...pair, directed: false, data: pair }))
  },
  renderer,
  layout: createForceLayout({ spacing: 'labels' })
})
engine.mount(find('graph'))

// Color the groups of four or more files, always over all pairs.
const groups = detectCommunities(engine.snapshot(), {
  projection: 'undirected',
  weight: (edge) => edge.data?.score ?? 0
})
  .communities.filter(({ nodeIds }) => nodeIds.length >= 4)
  .sort((a, b) => b.nodeIds.length - a.nodeIds.length)

export function setMode(mode: 'light' | 'dark') {
  const { theme, interactionStyles } = createAtlasTheme(mode)
  engine.setTheme({ ...theme, node: { ...theme.node, radius: 9 } })
  engine.setInteractionStyles(interactionStyles)
  engine.setStyleRules({
    nodes: groups.slice(0, 3).map(({ nodeIds }, i) => ({
      id: `group-${i}`,
      when: (node) => nodeIds.includes(node.id),
      appearance: { node: { fill: groupColors[mode][i] } }
    })),
    edges: [
      {
        id: 'strength',
        appearance: (edge) => ({
          edge: { strokeWidth: 1 + 8 * (edge.data?.score ?? 0) }
        })
      }
    ]
  })
}

// The list next to the graph has one row per pair, strongest first.
const rows = pairs.map((pair) => {
  const row = document.createElement('details')
  const title = document.createElement('summary')
  title.textContent = `${pair.source} and ${pair.target}: ${pair.commits.length} commits, ${Math.round(pair.score * 100)}%`
  title.addEventListener('click', (event) => {
    event.preventDefault()
    select({ selectedEdgeIds: row.open ? [] : [pair.id] })
  })
  const list = document.createElement('ul')
  for (const hash of pair.commits) {
    const item = document.createElement('li')
    item.textContent = `${hash} ${subjects[hash]}`
    list.append(item)
  }
  row.append(title, list)
  return { pair, row }
})
find('pairs').append(...rows.map(({ row }) => row))

const strength = find<HTMLInputElement>('strength')
const minimum = () => Number(strength.value) / 100

let selection = createSelectionState()
function select(next: SelectionStateInput) {
  selection = createSelectionState(next)
  const [fileId] = selection.selectedNodeIds
  const [pairId] = selection.selectedEdgeIds
  const active = pairs.filter(({ id, source, target }) =>
    [id, source, target].some((key) => key === fileId || key === pairId)
  )
  engine.setInteractionState({
    ...selection,
    highlightedNodeIds: active.flatMap((pair) => [pair.source, pair.target]),
    highlightedEdgeIds: active.map(({ id }) => id)
  })
  for (const { pair, row } of rows) {
    const matches = !fileId || active.includes(pair)
    row.hidden = pair.score < minimum() || !matches
    row.open = pair.id === pairId
  }
}

attachGraphInput(find('graph'), engine, renderer, {
  tooltip: true,
  onSelectionChange(next) {
    select(next)
    const open = rows.find(({ row }) => row.open)
    find('pairs').scrollTop = open?.row.offsetTop ?? 0
  }
})

function filter() {
  const shown = pairs.filter(({ score }) => score >= minimum())
  const ids = new Set<unknown>(
    shown.flatMap(({ id, source, target }) => [id, source, target])
  )
  const predicate = ({ id }: { id: unknown }) => ids.has(id)
  engine.setViewFilters([
    { id: 'files', kind: 'node-filter', predicate },
    { id: 'pairs', kind: 'edge-filter', predicate }
  ])
  find('count').textContent = `${strength.value}%, ${shown.length} pairs`
  select({
    selectedNodeIds: selection.selectedNodeIds.filter((id) => ids.has(id)),
    selectedEdgeIds: selection.selectedEdgeIds.filter((id) => ids.has(id))
  })
}
strength.addEventListener('input', filter)
filter()

// Arrange the files once. The slider only hides and shows them.
void engine.runLayout({ fitToView: { padding: 48 } })
