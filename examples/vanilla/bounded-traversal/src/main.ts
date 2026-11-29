import {
  weightedShortestPath,
  analyzeDependencies,
  analyzeUndirectedConnectivity,
  minimumSpanningForest,
  detectCommunities,
  pageRank,
  reduceTransitiveEdges,
  getTraversalPath,
  traverseNeighborhood,
  type NeighborhoodTraversalOptions,
  type TraversalLimitReason
} from '@graphspotlight/analytics'
import { type GraphBatchOperation } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  fitBounds
} from '@graphspotlight/renderer'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element === null)
    throw new Error(`Missing traversal element: ${selector}`)
  return element
}
const container = required<HTMLDivElement>('#graph')
const form = required<HTMLFormElement>('#controls')
const root = required<HTMLSelectElement>('#root')
const direction = required<HTMLSelectElement>('#direction')
const depth = required<HTMLInputElement>('#depth')
const budget = required<HTMLInputElement>('#budget')
const status = required<HTMLOutputElement>('#status')
const rows = required<HTMLTableSectionElement>('#visits')

const engine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'client', label: 'Client', position: { x: -290, y: 0 } },
      { id: 'api', label: 'API', position: { x: -150, y: 0 } },
      { id: 'worker', label: 'Worker', position: { x: -10, y: -70 } },
      { id: 'cache', label: 'Cache', position: { x: -10, y: 90 } },
      { id: 'db', label: 'Database', position: { x: 130, y: -70 } },
      { id: 'archive', label: 'Archive', position: { x: 270, y: -70 } },
      { id: 'isolated', label: 'Isolated', position: { x: 270, y: 100 } }
    ],
    edges: [
      { id: 'api-worker', source: 'api', target: 'worker' },
      { id: 'api-cache', source: 'api', target: 'cache' },
      { id: 'worker-db', source: 'worker', target: 'db' },
      { id: 'db-archive', source: 'db', target: 'archive' },
      { id: 'cache-api', source: 'cache', target: 'api' },
      { id: 'client-api', source: 'client', target: 'api' },
      { id: 'cache-db', source: 'cache', target: 'db', directed: false },
      { id: 'retry', source: 'api', target: 'worker' }
    ]
  },
  renderer: new DemoShellRenderer(),
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: {
    backgroundColor: '#f8fafc',
    node: { radius: 19, stroke: '#ffffff', strokeWidth: 2 },
    edge: { strokeWidth: 1 },
    label: { fontSize: 12 }
  }
})
engine.mount(container)

const reasons: Record<TraversalLimitReason, string> = {
  depth: 'maximum hop distance reached',
  nodes: 'maximum service count reached',
  edges: 'inspection budget reached; further reachability was not checked'
}

function explore(): void {
  required<HTMLUListElement>('#forest-edges').replaceChildren()
  const source = engine.store.snapshot()
  const result = traverseNeighborhood(source, root.value, {
    direction: direction.value as NeighborhoodTraversalOptions['direction'],
    maxDepth: depth.valueAsNumber,
    maxNodes: budget.valueAsNumber
  })
  const reached = new Set(result.visits.map((visit) => String(visit.nodeId)))
  const treeEdges = new Set(
    result.visits.flatMap((visit) =>
      visit.parentEdgeId === null ? [] : [String(visit.parentEdgeId)]
    )
  )
  const operations: GraphBatchOperation[] = [
    ...source.nodes.map((node): GraphBatchOperation => ({
      type: 'update-node-attributes',
      id: node.id,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill:
            node.id === result.rootId
              ? '#2563eb'
              : reached.has(node.key)
                ? '#d97706'
                : '#cbd5e1'
        }
      }
    })),
    ...source.edges.map((edge): GraphBatchOperation => ({
      type: 'update-edge-attributes',
      id: edge.id,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          stroke: treeEdges.has(edge.key) ? '#2563eb' : '#cbd5e1',
          strokeWidth: treeEdges.has(edge.key) ? 3 : 1
        }
      }
    }))
  ]
  engine.store.applyBatch(operations)
  status.value = `${result.visits.length} ${result.visits.length === 1 ? 'service' : 'services'} reached. ${result.truncated ? `Limited result: ${result.limitReasons.map((reason) => reasons[reason]).join('; ')}.` : 'Complete reachable neighborhood.'}`
  rows.replaceChildren(
    ...result.visits.map((visit) => {
      const row = document.createElement('tr')
      row.dataset.nodeId = String(visit.nodeId)
      const node = document.createElement('td')
      node.textContent =
        source.nodes.find((item) => item.id === visit.nodeId)?.label ??
        String(visit.nodeId)
      const distance = document.createElement('td')
      distance.textContent = String(visit.depth)
      const route = document.createElement('td')
      const path = getTraversalPath(result, visit.nodeId)!
      route.textContent = path.nodeIds.join(' → ')
      const edges = document.createElement('small')
      edges.textContent = path.edgeIds.length
        ? `via ${path.edgeIds.join(', ')}`
        : 'Starting service'
      route.append(edges)
      row.append(node, distance, route)
      return row
    })
  )
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  explore()
})
const resize = (): void => {
  engine.resize({
    width: container.clientWidth,
    height: container.clientHeight
  })
  engine.setViewport(
    fitBounds(engine.getViewport(), engine.store.getBounds(), { padding: 52 })
  )
}

const diagnostics = required<HTMLOutputElement>('#diagnostics')
function showAnalysis(
  nodeIds: readonly (string | number)[],
  edgeIds: readonly (string | number)[],
  message: string
): void {
  required<HTMLUListElement>('#forest-edges').replaceChildren()
  const nodes = new Set(nodeIds.map(String)),
    edges = new Set(edgeIds.map(String))
  const source = engine.store.snapshot()
  engine.store.applyBatch([
    ...source.nodes.map((node): GraphBatchOperation => ({
      type: 'update-node-attributes',
      id: node.id,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: nodes.has(node.key) ? '#d97706' : '#cbd5e1'
        }
      }
    })),
    ...source.edges.map((edge): GraphBatchOperation => ({
      type: 'update-edge-attributes',
      id: edge.id,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          stroke: edges.has(edge.key) ? '#2563eb' : '#cbd5e1',
          strokeWidth: edges.has(edge.key) ? 4 : 1
        }
      }
    }))
  ])
  diagnostics.value = message
}
required<HTMLButtonElement>('#weighted').addEventListener('click', () => {
  const result = weightedShortestPath(
    engine.store.snapshot(),
    root.value,
    'archive',
    {
      direction: direction.value as NeighborhoodTraversalOptions['direction'],
      weight: (edge) => (edge.id === 'retry' ? 0.25 : 1)
    }
  )
  showAnalysis(
    result?.nodeIds ?? [],
    result?.edgeIds ?? [],
    result
      ? `Cost ${result.totalWeight}: ${result.nodeIds.join(' → ')}. Exact edges: ${result.edgeIds.join(', ') || 'none'}.`
      : 'No route to Archive in this direction.'
  )
})
required<HTMLButtonElement>('#cycles').addEventListener('click', () => {
  const result = analyzeDependencies(engine.store.snapshot())
  showAnalysis(
    result.cyclicComponents.flat(),
    result.cyclicEdgeIds,
    `Cycle components: ${result.cyclicComponents.map((nodes) => nodes.join(', ')).join('; ') || 'none'}. Blocked topological nodes: ${result.blockedNodeIds.join(', ') || 'none'}. Undirected links project to reciprocal arcs; highlighted edges are internal to cyclic components, not an enumeration of simple cycles.`
  )
})
required<HTMLButtonElement>('#bridges').addEventListener('click', () => {
  const result = analyzeUndirectedConnectivity(engine.store.snapshot(), {
    projection: 'undirected'
  })
  showAnalysis(
    result.articulationNodeIds,
    result.bridgeEdgeIds,
    `Undirected projection — bridges: ${result.bridgeEdgeIds.join(', ') || 'none'}; articulation services: ${result.articulationNodeIds.join(', ') || 'none'}. Original direction is ignored.`
  )
})
const observer = new ResizeObserver(resize)
required<HTMLButtonElement>('#forest').addEventListener('click', () => {
  const source = engine.store.snapshot()
  const result = minimumSpanningForest(source, {
    projection: 'undirected',
    weight: (edge) => (edge.id === 'retry' ? 0.25 : 1)
  })
  showAnalysis(
    result.nodeIds,
    result.edgeIds,
    `Minimum-cost undirected backbone: ${result.totalWeight}; ${result.components.length} components, including isolated services. Original edge directions are retained; this is not a directed reachability or redundancy guarantee.`
  )
  const list = required<HTMLUListElement>('#forest-edges')
  list.replaceChildren(
    ...result.edgeIds.map((id) => {
      const edge = source.edges.find((item) => item.id === id)!
      const row = document.createElement('li')
      row.dataset.edgeId = String(id)
      row.textContent = `${id}: ${edge.source} ${edge.directed ? '→' : '↔'} ${edge.target}`
      return row
    })
  )
})
required<HTMLButtonElement>('#communities').addEventListener('click', () => {
  const source = engine.store.snapshot()
  const result = detectCommunities(source, {
    projection: 'undirected',
    seed: 42
  })
  const palette = ['#2563eb', '#d97706', '#15803d', '#9333ea', '#be123c']
  const operations: GraphBatchOperation[] = []
  result.communities.forEach((community, index) => {
    for (const id of community.nodeIds)
      operations.push({
        type: 'update-node-attributes',
        id,
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: { fill: palette[index % palette.length] }
        }
      })
  })
  engine.store.applyBatch(operations)
  diagnostics.value = `Communities (seed ${result.seed}, undirected projection): ${result.communities.map((group) => group.nodeIds.join(', ')).join(' | ')}. Status: ${result.status}; ${result.iterations} sweeps, ${result.edgeVisits} adjacency visits. Heuristic partition, not a guaranteed optimum.`
})
required<HTMLButtonElement>('#ranking').addEventListener('click', () => {
  const source = engine.store.snapshot()
  const result = pageRank(source, { maxIterations: 200 })
  engine.store.applyBatch(
    result.scores.map(({ nodeId, score }): GraphBatchOperation => ({
      type: 'update-node-attributes',
      id: nodeId,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 12 + score * 60, fill: '#2563eb' }
      }
    }))
  )
  const ranked = [...result.scores].sort((a, b) => b.score - a.score)
  diagnostics.value = `PageRank: ${ranked.map((node) => `${node.nodeId} ${node.score.toFixed(4)}`).join('; ')}. Status: ${result.status}; ${result.iterations} sweeps, residual ${result.residual === null ? 'unmeasured' : result.residual.toExponential(2)}. Scores sum to one.`
})
observer.observe(container)
resize()
explore()
window.addEventListener(
  'pagehide',
  () => {
    observer.disconnect()
    engine.destroy()
  },
  { once: true }
)

// Transitive reduction recipe: analytics result applied as an ordinary edge view filter.
const packageEdges = [
  { id: 'app-api', source: 'app', target: 'api' },
  { id: 'app-ui', source: 'app', target: 'ui' },
  { id: 'api-core', source: 'api', target: 'core' },
  { id: 'ui-core', source: 'ui', target: 'core' },
  { id: 'core-logger', source: 'core', target: 'logger' },
  { id: 'app-core', source: 'app', target: 'core' },
  { id: 'app-logger', source: 'app', target: 'logger' },
  { id: 'api-logger', source: 'api', target: 'logger' },
  { id: 'api-core-2', source: 'api', target: 'core' }
]
const reductionContainer = required<HTMLDivElement>('#reduction-graph')
const reductionEngine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'app', label: 'app', position: { x: -240, y: 0 } },
      { id: 'api', label: 'api', position: { x: -80, y: -80 } },
      { id: 'ui', label: 'ui', position: { x: -80, y: 80 } },
      { id: 'core', label: 'core', position: { x: 80, y: 0 } },
      { id: 'logger', label: 'logger', position: { x: 240, y: 0 } },
      { id: 'docs', label: 'docs', position: { x: 240, y: 110 } }
    ],
    edges: packageEdges
  },
  renderer: new DemoShellRenderer(),
  viewport: createViewport({
    width: reductionContainer.clientWidth,
    height: reductionContainer.clientHeight
  }),
  theme: {
    backgroundColor: '#f8fafc',
    node: { radius: 17, stroke: '#ffffff', strokeWidth: 2 },
    edge: { strokeWidth: 1.5 },
    label: { fontSize: 12 }
  }
})
reductionEngine.mount(reductionContainer)
const reduceInput = required<HTMLInputElement>('#reduce')
const protectInput = required<HTMLInputElement>('#protect')
const cycleInput = required<HTMLInputElement>('#add-cycle')
const selectionInput = required<HTMLSelectElement>('#reduction-selection')
const reductionStatus = required<HTMLOutputElement>('#reduction-status')
const evidenceList = required<HTMLUListElement>('#reduction-evidence')
for (const edge of packageEdges) {
  const option = document.createElement('option')
  option.value = edge.id
  option.textContent = `${edge.id}: ${edge.source} → ${edge.target}`
  selectionInput.append(option)
}
let hiddenEdges = new Set<string>()
reductionEngine.setViewFilters([
  {
    id: 'transitive-reduction',
    kind: 'edge-filter',
    predicate: (edge) => !hiddenEdges.has(String(edge.id))
  }
])
reductionEngine.setViewFilterEnabled('transitive-reduction', false)

function updateReduction(): void {
  const source = reductionEngine.store.snapshot()
  const hasCycle = source.edges.some((edge) => edge.id === 'logger-app')
  if (cycleInput.checked !== hasCycle)
    reductionEngine.store.applyBatch([
      cycleInput.checked
        ? {
            type: 'add-edge',
            edge: { id: 'logger-app', source: 'logger', target: 'app' }
          }
        : { type: 'remove-edge', id: 'logger-app' }
    ])
  const result = reduceTransitiveEdges(reductionEngine.store.snapshot(), {
    protectEdge: (edge) => protectInput.checked && edge.id === 'app-logger'
  })
  hiddenEdges = new Set(
    reduceInput.checked ? result.removedEdgeIds.map(String) : []
  )
  reductionEngine.refreshView()
  reductionEngine.setViewFilterEnabled(
    'transitive-reduction',
    reduceInput.checked && result.complete
  )
  const selected = selectionInput.value
  reductionEngine.setInteractionState({
    selectedEdgeIds: selected ? [selected] : []
  })
  const visible = reductionEngine.viewSnapshot().edges.length
  if (!result.complete) {
    reductionStatus.value = `Full view: ${result.explanation} Blocking edges: ${result.blockingEdgeIds.join(', ')}.`
  } else if (!reduceInput.checked) {
    reductionStatus.value = `Full view: ${visible} dependencies. ${result.removedEdgeIds.length} are redundant.`
  } else {
    reductionStatus.value = `Reduced view: ${visible} of ${source.edges.length} dependencies visible; reachability is unchanged.`
  }
  evidenceList.replaceChildren(
    ...(reduceInput.checked ? result.evidence : []).map((item) => {
      const row = document.createElement('li')
      row.dataset.edgeId = String(item.edgeId)
      row.textContent = `${item.edgeId} (${item.reason}) hidden: ${item.pathNodeIds.join(' → ')} via ${item.pathEdgeIds.join(', ')}${String(item.edgeId) === selected ? ' (selected, hidden in graph)' : ''}`
      return row
    })
  )
}
required<HTMLFormElement>('#reduction-controls').addEventListener(
  'change',
  updateReduction
)
const fitReduction = (): void => {
  reductionEngine.resize({
    width: reductionContainer.clientWidth,
    height: reductionContainer.clientHeight
  })
  reductionEngine.setViewport(
    fitBounds(
      reductionEngine.getViewport(),
      reductionEngine.store.getBounds(),
      {
        padding: 40
      }
    )
  )
}
const reductionObserver = new ResizeObserver(fitReduction)
reductionObserver.observe(reductionContainer)
fitReduction()
updateReduction()
Object.assign(window, { graphoraReductionEngine: reductionEngine })
window.addEventListener(
  'pagehide',
  () => {
    reductionObserver.disconnect()
    reductionEngine.destroy()
  },
  { once: true }
)
