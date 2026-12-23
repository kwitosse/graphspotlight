import type { RawGraph } from '@graphspotlight/core'
import { createTreeLayout } from '@graphspotlight/layouts'
import {
  getGraphEngine,
  Graph,
  GraphControls,
  GraphMinimap,
  GraphPanel,
  type GraphControlsProps,
  type GraphEngineContext,
  type GraphMinimapProps,
  type GraphPanelPosition,
  type GraphPanelProps,
  type GraphProps
} from '@graphspotlight/svelte'

export const parts = { Graph, GraphControls, GraphMinimap, GraphPanel }

const services: RawGraph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' },
    { id: 'orders-db', label: 'Orders data' },
    { id: 'payments-db', label: 'Payments data' }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' },
    { id: 'orders-data', source: 'orders', target: 'orders-db' },
    { id: 'payments-data', source: 'payments', target: 'payments-db' }
  ]
}

const groups: NonNullable<GraphProps['groups']> = [
  { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] },
  {
    id: 'data',
    label: 'Databases',
    parentId: 'shop',
    nodeIds: ['orders-db', 'payments-db']
  }
]

const reports: Record<string, string[]> = {
  Ada: ['Ben', 'Cleo'],
  Ben: ['Dana', 'Emil', 'Fay'],
  Cleo: ['Gus', 'Hana'],
  Emil: ['Ida', 'Jon']
}
const team: RawGraph = {
  nodes: ['Ada', ...Object.values(reports).flat()].map((name) => ({
    id: name,
    label: name
  })),
  edges: Object.entries(reports).flatMap(([lead, people]) =>
    people.map((name) => ({ id: name, source: lead, target: name }))
  )
}

type Change<Name extends keyof GraphProps> = NonNullable<GraphProps[Name]>

export function serviceMap(
  collapsedGroupIds: Change<'collapsedGroupIds'>,
  oncollapsedGroupsChange: Change<'oncollapsedGroupsChange'>
): GraphProps {
  return {
    graph: services,
    groups,
    collapsedGroupIds,
    oncollapsedGroupsChange,
    ariaLabel: 'Grouped services'
  }
}

export function orgChart(
  collapsedNodeIds: Change<'collapsedNodeIds'>,
  oncollapsedNodesChange: Change<'oncollapsedNodesChange'>,
  onready: Change<'onready'>
): GraphProps {
  return {
    graph: team,
    createLayout: () => createTreeLayout({ nodeGap: 60, levelGap: 80 }),
    fitToViewOnLayout: { padding: 32, extent: 'rendered', maxZoom: 1.25 },
    collapsible: true,
    collapsedNodeIds,
    oncollapsedNodesChange,
    onready,
    ariaLabel: 'Org chart'
  }
}

export const overview: GraphMinimapProps = { label: 'Service overview' }
export const panel: GraphPanelProps = { position: 'top-left' }

const corner: GraphPanelPosition = 'top-right'
export const outsideControls: GraphControlsProps = {
  position: corner,
  orientation: 'horizontal',
  labels: { group: 'Zoom the org chart' }
}

/** Your own component inside the graph reaches the engine around it. */
export function centerOnWeb(): () => void {
  const engine: GraphEngineContext = getGraphEngine()
  return () => {
    const web = engine.current?.store.getNode('web')
    if (web?.position)
      engine.current?.animateViewport(
        { center: web.position },
        { durationMs: 200 }
      )
  }
}
