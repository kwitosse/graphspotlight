import {
  analyzeMandatoryIntermediates,
  getMandatoryIntermediatesStaleness,
  type InvestigationScope,
  type MandatoryIntermediatesOptions,
  type MandatoryIntermediatesResult
} from '@graphspotlight/analytics'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

export const stations = [
  { id: 'S', label: 'Start', position: { x: -155, y: 0 } },
  { id: 'A', label: 'Branch A', position: { x: -70, y: -70 } },
  { id: 'B', label: 'Branch B', position: { x: -70, y: 70 } },
  { id: 'G', label: 'Transfer hub', position: { x: 40, y: 0 } },
  { id: 'T', label: 'Target', position: { x: 155, y: 0 } }
] as const

const defaults = { from: 'S', to: 'T', scope: 'visible' } as const
const edges = [
  { id: 'S-A', source: 'S', target: 'A' },
  { id: 'S-B', source: 'S', target: 'B' },
  { id: 'A-G', source: 'A', target: 'G' },
  { id: 'B-G', source: 'B', target: 'G' },
  { id: 'G-T', source: 'G', target: 'T' },
  { id: 'T-S', source: 'T', target: 'S' }
]

export interface MandatoryIntermediatesDemo {
  from: GraphId
  to: GraphId
  scope: InvestigationScope
  bypass: boolean
  gateHidden: boolean
  message: string
  rows: readonly { id: GraphId; label: string; visible: boolean }[]
  evidence: {
    positions: readonly { id: GraphId; x: number | null; y: number | null }[]
    highlighted: readonly GraphId[]
    edges: readonly GraphId[]
  }
}

function describe(
  result: MandatoryIntermediatesResult,
  scope: InvestigationScope
) {
  switch (result.status) {
    case 'complete':
      return result.mandatoryNodeIds.length
        ? `${result.mandatoryNodeIds.length} mandatory intermediate ${result.mandatoryNodeIds.length === 1 ? 'node' : 'nodes'} in the ${scope} graph.`
        : `No mandatory intermediate nodes in the ${scope} graph.`
    case 'missing-endpoint':
      return 'A selected endpoint is missing from the analyzed graph.'
    case 'same-endpoint':
      return 'Choose two different endpoints.'
    case 'unreachable':
      return 'The target is unreachable from this start.'
    case 'undirected':
      return 'This analysis needs directed links.'
    case 'budget-exceeded':
      return 'Work limit reached. No intermediate nodes were reported.'
  }
}

export function mountMandatoryIntermediates(
  surface: HTMLElement,
  report: (state: MandatoryIntermediatesDemo) => void
) {
  const store = createGraphStore({ nodes: [...stations], edges })
  const engine = createGraphEngine({
    store,
    renderer: new CanvasGraphRenderer({ labels: { mode: 'all' } }),
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    theme: {
      node: { radius: 17, strokeWidth: 2 },
      edge: { arrow: { end: true } }
    },
    interactionStyles: {
      highlight: { node: { strokeWidth: 6, stroke: '#075985' } }
    },
    styleRules: {
      edges: [
        {
          id: 'return-arc',
          when: (edge) => edge.id === 'T-S',
          appearance: { edge: { shape: 'curve', opacity: 0.54 } }
        }
      ]
    }
  })
  engine.mount(surface)
  engine.fitToView({ padding: 60 })

  let from: GraphId = defaults.from
  let to: GraphId = defaults.to
  let scope: InvestigationScope = defaults.scope
  let bypass = false
  let gateHidden = false
  let captured: {
    sourceVersion: number
    gateHidden: boolean
    result: MandatoryIntermediatesResult
  }
  const options: MandatoryIntermediatesOptions = { maxWork: 100_000 }

  function project() {
    const source = engine.snapshot()
    const visible = engine.viewSnapshot()
    const graph = scope === 'source' ? source : visible
    const { result, sourceVersion } = captured
    const stale =
      sourceVersion !== source.version ||
      (scope === 'visible' && captured.gateHidden !== gateHidden) ||
      (result.status === 'complete' &&
        getMandatoryIntermediatesStaleness(result, graph) === 'stale')
    const visibleKeys = new Set(visible.nodes.map(({ key }) => key))
    const labels = new Map(graph.nodes.map(({ id, label }) => [id, label]))
    const rows =
      !stale && result.status === 'complete'
        ? result.mandatoryNodeIds.map((id) => ({
            id,
            label: labels.get(id) ?? String(id),
            visible: visibleKeys.has(String(id))
          }))
        : []
    const highlighted = rows
      .filter(({ visible }) => visible)
      .map(({ id }) => id)
    engine.setInteractionState({
      ...engine.getInteractionState(),
      highlightedNodeIds: highlighted
    })
    engine.render()
    report({
      from,
      to,
      scope,
      bypass,
      gateHidden,
      rows,
      message: stale
        ? 'The graph changed. Run analysis to refresh this result.'
        : describe(result, scope),
      evidence: {
        positions: source.nodes.map(({ id, position }) => ({
          id,
          x: position?.x ?? null,
          y: position?.y ?? null
        })),
        highlighted,
        edges: visible.edges.map(({ id }) => id)
      }
    })
  }

  function run() {
    const source = engine.snapshot()
    const graph = scope === 'source' ? source : engine.viewSnapshot()
    captured = {
      sourceVersion: source.version,
      gateHidden,
      result: analyzeMandatoryIntermediates(graph, from, to, options)
    }
    project()
  }

  run()
  return {
    setStart(id: GraphId) {
      from = id
      run()
    },
    setTarget(id: GraphId) {
      to = id
      run()
    },
    setScope(value: InvestigationScope) {
      scope = value
      run()
    },
    addBypass() {
      if (!bypass) store.addEdge({ id: 'B-T', source: 'B', target: 'T' })
      bypass = true
      run()
    },
    hideGate(hidden: boolean) {
      gateHidden = hidden
      engine.setViewFilters(
        hidden
          ? [
              {
                id: 'hide-gate',
                kind: 'node-filter',
                predicate: (node) => node.key !== 'G'
              }
            ]
          : []
      )
      project()
    },
    run,
    reset() {
      if (bypass) store.removeEdge('B-T')
      bypass = false
      gateHidden = false
      from = defaults.from
      to = defaults.to
      scope = defaults.scope
      engine.setViewFilters([])
      run()
    },
    destroy() {
      engine.destroy()
    }
  }
}
