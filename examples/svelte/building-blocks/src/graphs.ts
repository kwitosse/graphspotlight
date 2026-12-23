import type { Snippet } from 'svelte'
import type { RawGraph } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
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

const teams: NonNullable<GraphProps['groups']> = [
  { id: 'ben', label: "Ben's team", nodeIds: ['Dana', 'Emil', 'Fay'] },
  { id: 'cleo', label: "Cleo's team", nodeIds: ['Gus', 'Hana'] }
]

/** The graph keeps track of what is closed. Without buttons it stays so. */
export function fixedChart(
  children: Snippet,
  onready: Change<'onready'>
): GraphProps {
  return {
    graph: team,
    createLayout: () => createTreeLayout({ nodeGap: 100, levelGap: 80 }),
    fitToViewOnLayout: { padding: 40, extent: 'rendered', maxZoom: 1.25 },
    groups: teams,
    groupBackground: { padding: 30, fill: '#0ea5e91f', stroke: '#0ea5e9' },
    defaultCollapsedGroupIds: ['cleo'],
    collapsible: true,
    defaultCollapsedNodeIds: ['Emil'],
    collapseControls: false,
    children,
    onready,
    ariaLabel: 'Fixed org chart'
  }
}

/** A panel takes your own class, style and content. */
export function caption(children: Snippet): GraphPanelProps {
  return {
    position: 'bottom-left',
    class: 'caption',
    style: 'font-size: 0.875rem',
    children
  }
}

/** Outside the graph, the minimap needs its engine. */
export function outsideOverview(engine: GraphEngine | null): GraphMinimapProps {
  return {
    engine,
    position: 'top-left',
    width: 240,
    height: 100,
    label: 'Fixed chart overview',
    appearance: { nodeMode: 'graph' }
  }
}

export const overview: GraphMinimapProps = { label: 'Service overview' }
export const panel: GraphPanelProps = { position: 'top-left' }

const corner: GraphPanelPosition = 'top-right'
export function outsideControls(
  engine: GraphEngine | null
): GraphControlsProps {
  return {
    engine,
    position: corner,
    orientation: 'horizontal',
    labels: { group: 'Zoom the org chart' }
  }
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
