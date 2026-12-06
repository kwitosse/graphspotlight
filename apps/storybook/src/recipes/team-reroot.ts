import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createTreeLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'

export const teamNames = {
  operations: 'Operations',
  platform: 'Platform',
  runtime: 'Runtime',
  services: 'Services'
} as const

export type TeamId = keyof typeof teamNames
export const initialTeamRoot: TeamId = 'operations'
const teamIds = Object.keys(teamNames) as TeamId[]

export const teamReportingGraph = {
  nodes: teamIds.map((id) => ({ id, label: teamNames[id] })),
  edges: [
    {
      id: 'operations-platform',
      source: 'operations',
      target: 'platform',
      directed: true
    },
    {
      id: 'operations-services',
      source: 'operations',
      target: 'services',
      directed: true
    },
    {
      id: 'platform-runtime',
      source: 'platform',
      target: 'runtime',
      directed: true
    }
  ]
} satisfies RawGraph

const original = createGraphStore(teamReportingGraph).snapshot()

export function arrangeTeamView(root: TeamId) {
  const layout = createTreeLayout({
    mode: 'strict',
    traversal: 'undirected',
    direction: 'TB',
    rootIds: [root],
    nodeGap: 96,
    levelGap: 64
  })
  // Undirected traversal chooses layout levels. The original directed edges
  // remain in the Canvas graph and continue to supply its arrow direction.
  const { positions } = layout.run(original)
  const levels = layout.getDiagnostics()!.components[0].levels
  const depth = new Map(
    levels.flatMap(({ depth, nodeKeys }) =>
      nodeKeys.map((key) => [key, depth] as const)
    )
  )
  return { root, positions, depth }
}

export type TeamViewReadout = ReturnType<
  ReturnType<typeof mountTeamReroot>['readout']
>

export function mountTeamReroot(
  surface: HTMLElement,
  publish: (state: TeamViewReadout) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: teamReportingGraph,
    renderer,
    theme: {
      backgroundColor: '#f4f8fa',
      node: { radius: 15, fill: '#c8e5df', stroke: '#345563', strokeWidth: 2 },
      edge: { stroke: '#425767', strokeWidth: 2 },
      label: { fontSize: 13, fill: '#173643' }
    },
    interactionStyles: {
      selection: { node: { stroke: '#244ee0', strokeWidth: 4 } }
    }
  })
  let view = arrangeTeamView(initialTeamRoot)
  const fit = () => engine.fitToView({ extent: 'rendered', padding: 22 })

  function applyView(next: ReturnType<typeof arrangeTeamView>) {
    view = next
    engine.store.updateNodePositions(next.positions)
    engine.setStyleRules({
      nodes: [
        {
          id: 'viewing-root',
          when: ({ id }) => id === next.root,
          appearance: { node: { shape: 'diamond', fill: '#efc56d' } }
        }
      ]
    })
  }

  function readout() {
    const viewport = engine.getViewport()
    const { nodes, edges } = engine.snapshot()
    const { selectedNodeIds } = engine.getInteractionState()
    return {
      root: view.root,
      selected: selectedNodeIds[0] ?? null,
      teams: nodes.map(({ id, key, position }) => ({
        id: id as TeamId,
        depth: view.depth.get(key)!,
        point: worldToScreen(viewport, position!)
      })),
      reportingLinks: edges.map(({ id, source, target, directed }) => ({
        id,
        source: source as TeamId,
        target: target as TeamId,
        directed
      }))
    }
  }

  function selectTeam(id: TeamId) {
    const current = engine.getInteractionState()
    engine.setInteractionState({ ...current, selectedNodeIds: [id] })
    publish(readout())
  }

  applyView(view)
  engine.mount(surface)
  fit()
  const stopPaint = engine.onLifecycle('render:after', ({ reasons }) => {
    if (reasons.includes('resize')) fit()
    publish(readout())
  })
  const detach = attachGraphInput(surface, engine, renderer, {
    policy: {
      pan: false,
      zoom: false,
      hover: false,
      drag: false,
      selection: false,
      touchOwnership: 'graph'
    },
    onClick(picked) {
      if (picked?.type === 'node' && teamIds.includes(picked.nodeId as TeamId))
        selectTeam(picked.nodeId as TeamId)
    }
  })
  publish(readout())

  return {
    readout,
    selectTeam,
    setRoot(root: TeamId) {
      if (root === view.root) return
      applyView(arrangeTeamView(root))
      fit()
      publish(readout())
    },
    destroy() {
      stopPaint()
      detach()
      engine.destroy()
    }
  }
}
