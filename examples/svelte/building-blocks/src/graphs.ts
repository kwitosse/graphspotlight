import {
  connectNodes,
  createConnectionsQuestion,
  createConnectorsQuestion,
  createStarSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import type { Snippet } from 'svelte'
import type { GraphNode, RawGraph } from '@graphspotlight/core'
import type { GraphStyleRules } from '@graphspotlight/engine'
import {
  createCircularLayout,
  createTreeLayout,
  type CustomGraphLayout
} from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createDoubleEdgeVisual
} from '@graphspotlight/renderer'
import {
  getGraphEngine,
  getExpandMenuItems,
  getMergeMenuItems,
  getDownloadMenuItems,
  getSelectMenuItems,
  getGroupMenuItems,
  getHideMenuItems,
  Graph,
  GraphAnalysis,
  GraphResultList,
  GraphContextMenu,
  GraphControls,
  GraphLegend,
  GraphDescription,
  GraphDetails,
  GraphExpand,
  GraphEventTimeline,
  GraphFilter,
  GraphGroupPicker,
  GraphHiddenNote,
  GraphHistory,
  GraphGrid,
  GraphLoading,
  GraphMergedEdges,
  GraphMinimap,
  GraphNeighborhood,
  GraphNotes,
  GraphLayoutPicker,
  GraphSavedViews,
  GraphPanel,
  GraphChanges,
  GraphPathFinder,
  GraphEdgeContent,
  GraphEdgeLine,
  GraphPatternFinder,
  GraphPopover,
  GraphSearch,
  GraphStylePicker,
  GraphTable,
  GraphTimeline,
  GraphToolbar,
  type GraphContextMenuExports,
  type GraphContextMenuProps,
  type GraphControlsProps,
  type GraphDescriptionProps,
  type GraphDetailsProps,
  type GraphEngineContext,
  type GraphLegendItem,
  type GraphLegendProps,
  type GraphLegendScale,
  type GraphLegendSection,
  type GraphExpandExports,
  type GraphExpandProps,
  type GraphMergedEdge,
  type GraphMergedEdgesExports,
  type GraphMergedEdgesProps,
  type GraphFilterExports,
  type GraphFilterProps,
  type GraphGridProps,
  type GraphGroupPickerExports,
  type GraphGroupPickerProps,
  type GraphHiddenNoteProps,
  type GraphHistoryExports,
  type GraphHistoryProps,
  type GraphId,
  type GraphItem,
  type GraphLoadingProps,
  type GraphMenuItem,
  type GraphMenuTarget,
  type GraphSubmenu,
  type GraphMinimapProps,
  type GraphNeighborRequest,
  type GraphNeighbors,
  type GraphNeighborhoodProps,
  type GraphPanelPosition,
  type GraphPanelProps,
  type GraphChangeSet,
  type GraphChangesExports,
  type GraphChangesProps,
  type GraphPathFinderExports,
  type GraphPathFinderProps,
  type GraphEdgeContentProps,
  type GraphEdgeLineProps,
  type GraphPopoverProps,
  type GraphToolbarProps,
  type GraphSearchExports,
  createGraphAnnotations,
  type GraphAnalysisExports,
  type ExplorationTarget,
  type GraphNodeDragLifecycleEvent,
  type GraphResultListProps,
  type GraphResultListRow,
  type GraphResultListState,
  type GraphNotesExports,
  type GraphLayoutPickerExports,
  type GraphLayoutPickerProps,
  type GraphSavedViewsExports,
  type GraphSavedViewsProps,
  type GraphNotesProps,
  type GraphAnalysisProps,
  type GraphPatternFinderExports,
  type GraphPatternFinderProps,
  type GraphSearchProps,
  type GraphProps,
  type GraphStylePickerExports,
  type GraphStylePickerProps,
  type GraphEventTimelineExports,
  type GraphEventTimelineProps,
  type GraphTableProps,
  type GraphTimelineExports,
  type GraphTimelineProps,
  type GraphEngine
} from '@graphspotlight/svelte'

export const parts = {
  Graph,
  GraphAnalysis,
  GraphDescription,
  GraphHistory,
  GraphChanges,
  GraphPathFinder,
  GraphPatternFinder,
  GraphContextMenu,
  GraphControls,
  GraphLegend,
  GraphDetails,
  GraphExpand,
  GraphEventTimeline,
  GraphFilter,
  GraphGroupPicker,
  GraphHiddenNote,
  GraphGrid,
  GraphLoading,
  GraphMergedEdges,
  GraphMinimap,
  GraphNeighborhood,
  GraphNotes,
  GraphLayoutPicker,
  GraphSavedViews,
  GraphPanel,
  GraphEdgeContent,
  GraphEdgeLine,
  GraphPopover,
  GraphResultList,
  GraphSearch,
  GraphStylePicker,
  GraphTable,
  GraphTimeline,
  GraphToolbar
}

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

const doubleLine = createDoubleEdgeVisual()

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
    labels: { mode: 'all' },
    visuals: { edge: () => doubleLine },
    children,
    onready,
    ariaLabel: 'Fixed org chart'
  }
}

export const orders: RawGraph = {
  nodes: [
    { id: 'shop', label: 'Shop' },
    { id: 'orders', label: 'Orders' },
    { id: 'stock', label: 'Stock' }
  ],
  edges: [
    { id: 'buy', source: 'shop', target: 'orders' },
    { id: 'reserve', source: 'orders', target: 'stock' }
  ]
}
export const withMail: RawGraph = {
  nodes: [...orders.nodes, { id: 'mail', label: 'Mail' }],
  edges: [
    ...(orders.edges ?? []),
    { id: 'confirm', source: 'stock', target: 'mail' }
  ]
}

// Your own layout and renderer factory stay the same object between updates.
const ring = createCircularLayout({ radius: 90 })
const createRenderer: Change<'rendererFactory'> = () =>
  new CanvasGraphRenderer({ labels: { mode: 'placement' } })

type LiveProps = Pick<
  GraphProps,
  'graph' | 'selection' | 'viewport' | 'onselectionChange'
>

/** New data keeps every position. The app hears about each action. */
export function liveOrders(
  { graph, selection, viewport, onselectionChange }: LiveProps,
  report: (action: string) => void
): GraphProps {
  return {
    graph,
    // An edge to a missing node does not keep the rest from the screen.
    invalidEdges: 'skip',
    onedgesSkipped: (edges) => report(`Left out ${edges.length} edges`),
    graphUpdatePolicy: 'preserve',
    makeRoom: true,
    // With more than 200 orders, people see groups of them first.
    overview: true,
    pinnedNodeIds: ['shop'],
    pinOnDrag: true,
    rerouteOnDrag: true,
    onpinnedNodesChange: (ids) => report(`Pinned ${ids.join(', ')}`),
    layout: ring,
    rendererFactory: createRenderer,
    selection,
    defaultSelection: { selectedNodeIds: ['shop'] },
    onselectionChange,
    viewport,
    defaultViewport: { zoom: 1 },
    followNewNodes: true,
    highlight: {
      highlightedNodeIds: ['shop', 'orders'],
      highlightedEdgeIds: ['buy']
    },
    theme: {
      node: { fill: '#0f766e', stroke: '#134e4a' },
      pin: { position: 'top-right', color: '#b45309' }
    },
    interactionStyles: { selection: { node: { stroke: '#f59e0b' } } },
    interactionStyleMode: 'merge',
    onnodeClick: ({ nodeId }) => report(`Clicked ${nodeId}`),
    onedgeClick: ({ edgeId }) => report(`Clicked connection ${edgeId}`),
    oncanvasClick: () => report('Clicked the background'),
    onhoverChange: (target) => {
      if (target?.type === 'node') report(`Over ${target.nodeId}`)
    },
    onnodeDragStart: ({ nodeId }) => report(`Picked up ${nodeId}`),
    onnodeDrag: ({ nodeId }) => report(`Dragging ${nodeId}`),
    onnodeDragEnd: ({ nodeId }) => report(`Dropped ${nodeId}`),
    onlongPress: ({ target }) => report(`Held ${target?.type ?? 'background'}`),
    onregionChange: ({ phase }) => report(`Region ${phase}`),
    ondragGroupReject: (reason) => report(`Too many to drag: ${reason}`),
    oncontextMenu: (event) => {
      event.nativeEvent.preventDefault()
      report(
        event.type === 'node:context-menu'
          ? `Menu for ${event.nodeId}`
          : 'Menu opened'
      )
    },
    ariaLabel: 'Live orders'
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

const history: RawGraph = {
  nodes: [
    { id: 'site', label: 'Website', data: { year: 2019 } },
    { id: 'search', label: 'Search', data: { year: 2021 } },
    { id: 'chat', label: 'Chat', data: { year: 2024 } }
  ],
  edges: [
    { id: 'site-search', source: 'site', target: 'search' },
    { id: 'site-chat', source: 'site', target: 'chat' }
  ]
}
export function historyGraph(onready: Change<'onready'>): GraphProps {
  return { graph: history, onready, ariaLabel: 'Services over time' }
}

/** Outside the graph, the timeline needs its engine. */
export function timeline(
  engine: GraphEngine | null,
  ontimeChange: GraphTimelineProps['ontimeChange'],
  onplayingChange: GraphTimelineProps['onplayingChange']
): GraphTimelineProps {
  return {
    engine,
    class: 'timeline',
    style: 'margin-top: 0.5rem',
    nodeTime: (node: GraphNode<{ year: number }>) => node.data?.year,
    ontimeChange,
    onplayingChange
  }
}

/** Your own buttons can move the timeline too. */
export function goBack(timeline: GraphTimelineExports): void {
  timeline.setTime((timeline.getTime() ?? 2024) - 1)
}
export function togglePlaying(timeline: GraphTimelineExports): void {
  if (timeline.isPlaying()) timeline.pause()
  else timeline.play()
}

// The colors of the graph and its legend. Scales of the renderer package fit too.
const colors: GraphLegendScale = {
  legend: [
    { kind: 'value', input: 'app', output: '#2563eb' },
    { kind: 'value', input: 'service', output: '#d97706' },
    { kind: 'missing', input: null, output: '#64748b' }
  ]
}
const colorOf = (kind?: string) =>
  String(colors.legend.find(({ input }) => input === (kind ?? null))?.output)
const network: RawGraph = {
  nodes: [
    { id: 'web', label: 'Web', data: { kind: 'app' } },
    { id: 'search', label: 'Search', data: { kind: 'service' } },
    { id: 'chat', label: 'Chat', data: { kind: 'service' } },
    { id: 'mail', label: 'Mail' }
  ],
  edges: [
    { id: 'web-search', source: 'web', target: 'search' },
    { id: 'web-chat', source: 'web', target: 'chat' },
    { id: 'chat-mail', source: 'chat', target: 'mail', label: 'planned' }
  ]
}
const networkStyles: GraphStyleRules<{ kind: string }> = {
  nodes: [
    {
      id: 'kind',
      appearance: ({ data }) => ({ node: { fill: colorOf(data?.kind) } })
    }
  ],
  edges: [
    {
      id: 'planned',
      when: ({ label }) => label === 'planned',
      appearance: { edge: { strokeDash: [6, 4] } }
    }
  ]
}
export function networkGraph(onready: Change<'onready'>): GraphProps {
  return {
    graph: network,
    styleRules: networkStyles,
    onready,
    ariaLabel: 'Services by kind'
  }
}

const planned: GraphLegendItem = {
  label: 'Planned',
  color: '#64748b',
  size: 2,
  dashed: true,
  edge: (edge) => edge.label === 'planned'
}
const web: GraphLegendItem = { label: 'Start', node: ({ id }) => id === 'web' }
const kinds: Record<string, string> = { app: 'App', service: 'Service' }
const kindSection: GraphLegendSection<{ kind: string }> = {
  title: 'Kind',
  scale: colors,
  nodeValue: (node) => node.data?.kind,
  format: (kind) => (kind === null ? 'Unknown' : kinds[kind]!),
  items: [web]
}
const lineSection: GraphLegendSection = {
  title: 'Lines',
  scale: { legend: [{ kind: 'value', input: 'used', output: '#94a3b8' }] },
  edgeValue: (edge) => (edge.label === 'planned' ? undefined : 'used'),
  format: () => 'In use',
  items: [planned]
}
export const kindLegend: GraphLegendProps = {
  sections: [kindSection],
  position: 'top-left'
}
/** Outside the graph, the legend needs its engine. */
export function lineLegend(engine: GraphEngine | null): GraphLegendProps {
  return { engine, label: 'Line legend', sections: [lineSection] }
}

export const periodGraph: GraphProps = {
  graph: history,
  ariaLabel: 'Services that started in a period'
}
export const firstPeriod = [2020, 2022] as const
export function period(
  onspanChange: GraphTimelineProps['onspanChange']
): GraphTimelineProps {
  return {
    nodeTime: (node: GraphNode<{ year: number }>) => node.data?.year,
    labels: { group: 'Period' },
    selectSpan: true,
    defaultSpan: firstPeriod,
    compareSelection: true,
    onspanChange
  }
}
export function moveOn(timeline: GraphTimelineExports): void {
  const span = timeline.getSpan()
  if (span) timeline.setSpan([span[0] + 1, span[1] + 1])
}

interface Owned {
  team: string
}
export const ownedGraph: GraphProps = {
  ariaLabel: 'Services and their teams',
  graph: {
    nodes: [
      { id: 'web', label: 'Web', data: { team: 'Shop' } },
      { id: 'orders', label: 'Orders', data: { team: 'Shop' } },
      { id: 'payments', label: 'Payments', data: { team: 'Finance' } },
      { id: 'ledger', label: 'Ledger', data: { team: 'Finance' } }
    ],
    edges: [
      { id: 'web-orders', source: 'web', target: 'orders', directed: true },
      {
        id: 'orders-payments',
        source: 'orders',
        target: 'payments',
        directed: true
      },
      {
        id: 'payments-ledger',
        source: 'payments',
        target: 'ledger',
        directed: true
      }
    ]
  }
}
const facets: GraphFilterProps['facets'] = [
  { label: 'Team', nodeValue: ({ data }: GraphNode<Owned>) => data?.team }
]
export const advice = (item: GraphItem<Owned>): string =>
  item.type === 'node'
    ? `Ask the ${item.node.data?.team} team`
    : 'A call between two services'

type Report = (text: string) => void
export const ownedSearch = (report: Report): GraphSearchProps => ({
  position: 'top-left',
  onresult: (item) => report(advice(item))
})
export const ownedFilter = (report: Report): GraphFilterProps => ({
  position: 'top-right',
  facets,
  onhiddenChange: ({ Team = [] }) => report(`Hidden: ${Team.join(', ')}`)
})
export const ownedDetails = (
  children: GraphDetailsProps['children']
): GraphDetailsProps => ({ children })
export const book = 'M6 3h12v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m2 4v2h7V7z'
export const openMenuAt = (
  menu: GraphContextMenuExports,
  button: EventTarget
): boolean => menu.open({ type: 'node', id: 'payments' }, button as Element)
/** Your app can close the menu too, for example before it opens a dialog. */
export const closeMenu = (menu: GraphContextMenuExports): void => menu.close()
export function runbookMenu(report: Report): GraphContextMenuProps {
  return {
    items: (target: GraphMenuTarget<Owned>) => [
      target.type === 'node' && {
        label: 'Open runbook',
        icon: book,
        shortcut: 'r',
        onSelect: () => report(`Runbook of ${target.node.label}`)
      },
      {
        label: 'Tell',
        items: () =>
          Promise.resolve(
            ['Team', 'Customers'].map((name) => ({
              label: name,
              onSelect: () => report(`Told ${name}`)
            }))
          )
      }
    ]
  }
}

/** Your own buttons can use the controls too. */
export const find = (search: GraphSearchExports): void => search.focus()
export function toggleShop(filter: GraphFilterExports): void {
  const isHidden = filter.getHidden().Team !== undefined
  filter.setHidden(isHidden ? {} : { Team: ['Shop'] })
}

/** Next to the graph, each part needs its engine. */
export const sideDetails = (
  engine: GraphEngine | null,
  onitemChange: GraphDetailsProps['onitemChange']
): GraphDetailsProps => ({
  engine,
  class: 'details',
  style: 'max-width: 20rem',
  onitemChange
})
export const sideSearch = (engine: GraphEngine | null): GraphSearchProps => ({
  engine
})
export const sideFilter = (engine: GraphEngine | null): GraphFilterProps => ({
  engine,
  facets
})
export const sideMenu = (
  engine: GraphEngine | null
): GraphContextMenuProps => ({
  engine,
  items: () => {
    const wait: GraphMenuItem = {
      label: 'Nothing to do',
      description: 'All services run',
      disabled: true,
      onSelect() {}
    }
    const more: GraphSubmenu = {
      label: 'More',
      description: 'Needs a login',
      icon: book,
      disabled: true,
      items: []
    }
    return [wait, more]
  }
})
export const aroundPayments: GraphNeighborhoodProps = {
  nodeId: 'payments',
  steps: 2,
  direction: 'in'
}
export const sideGrid = (engine: GraphEngine | null): GraphGridProps => ({
  engine,
  pattern: 'lines',
  size: 40
})
export const sideNeighborhood = (
  engine: GraphEngine | null,
  isOpen: boolean
): GraphNeighborhoodProps => ({
  engine,
  nodeId: isOpen ? 'orders' : null,
  others: 'fade',
  fitToView: false
})

const inShort: GraphDescriptionProps['text'] = ({ nodeCount, edgeCount }) =>
  `${nodeCount} services with ${edgeCount} calls`
export const connectedGraph = (onready: GraphProps['onready']): GraphProps => ({
  graph: services,
  groups,
  defaultCollapsedGroupIds: ['data'],
  description: { text: inShort },
  ariaLabel: 'Connected services',
  onready
})
/** How the services were, before Mail went and the payments got their data. */
const earlier: RawGraph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'orders', label: 'Shop' },
    { id: 'payments', label: 'Payments' },
    { id: 'orders-db', label: 'Orders data' },
    { id: 'mail', label: 'Mail' }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' },
    { id: 'orders-data', source: 'orders', target: 'orders-db' },
    { id: 'orders-mail', source: 'orders', target: 'mail' }
  ]
}
const countChanges = (changes: GraphChangeSet | null) =>
  changes
    ? `${changes.addedNodeIds.length} new, ${changes.removedNodeIds.length} removed, ${changes.changedNodeIds.length} changed`
    : 'None'
export const changedGraph: GraphProps = {
  graph: services,
  ariaLabel: 'Services with changes'
}
export const sinceLastYear = (report: Report): GraphChangesProps => ({
  position: 'top-left',
  before: earlier,
  openGroups: true,
  defaultVersion: 'both',
  defaultUnchanged: 'show',
  defaultOpen: true,
  fields: () => null,
  labels: { title: 'Since last year' },
  onchangesChange: (changes) => report(countChanges(changes))
})
export const nextChange = (changes: GraphChangesExports) => changes.next()
export const previousChange = (changes: GraphChangesExports) =>
  changes.previous()
export const lastYear = (changes: GraphChangesExports) =>
  changes.setVersion('before')
/** This one compares nothing, so it stays away. */
export const sideChanges = (engine: GraphEngine | null): GraphChangesProps => ({
  engine,
  before: null
})
export const pathFinder = (report: Report): GraphPathFinderProps => ({
  position: 'top-left',
  openGroups: true,
  connect: connectNodes,
  labels: { title: 'How are they connected?' },
  onpathChange: ({ path, connection }) =>
    report((path ?? connection)?.nodeIds.join(' > ') ?? 'None')
})
export const findPayments = (finder: GraphPathFinderExports) =>
  finder.open({ sourceId: 'web', targetId: 'payments-db' })
/** What connects more than two of them. */
export const findDatabases = (finder: GraphPathFinderExports) =>
  finder.open({
    sourceId: 'web',
    targetId: 'orders-db',
    moreIds: ['payments-db']
  })
export const closePath = (finder: GraphPathFinderExports) => finder.close()
export const steps = (report: Report): GraphHistoryProps => ({
  position: 'top',
  onhistoryChange: ({ steps, current }) =>
    report(steps[current]?.name ?? 'Start')
})
/** Goes back, or forward again from the first step. */
export function backOrForward(history: GraphHistoryExports): void {
  if (!history.back()) history.forward()
}
/** Takes the steps along, as an app does that stores them. */
export function reloadSteps(history: GraphHistoryExports): void {
  const saved = history.getState()
  history.clear()
  if (!saved) return
  history.setState(saved)
  history.goTo(saved.current)
}
export const around = (
  nodeId: GraphId | null,
  move: (nodeId: GraphId | null) => void
): GraphNeighborhoodProps => ({
  nodeId,
  onfocusChange: (focus) => move(focus.nodeId)
})
export const inWords = (engine: GraphEngine | null): GraphDescriptionProps => ({
  engine,
  position: 'static',
  text: inShort
})
// Two calls right after each other, and one a day later.
const calls: Record<string, number> = {
  'web-orders': Date.UTC(2026, 2, 2, 9),
  'orders-payments': Date.UTC(2026, 2, 2, 9, 1),
  'orders-data': Date.UTC(2026, 2, 3, 9)
}
export const callEvents = (
  engine: GraphEngine | null,
  onrangeChange: GraphEventTimelineProps['onrangeChange'],
  onpinnedChange: GraphEventTimelineProps['onpinnedChange']
): GraphEventTimelineProps => ({
  engine,
  onrangeChange,
  onpinnedChange,
  edgeTime: ({ id }) => calls[String(id)],
  groupBy: false,
  defaultSort: 'name',
  defaultPinned: ['payments'],
  class: 'events',
  style: 'font-weight: 400',
  labels: {
    timeline: 'When it was called',
    events: 'Moments',
    showAll: 'Every call'
  }
})
export const switchView = (events: GraphEventTimelineExports) => {
  const [, end] = events.getRange() ?? [0, 0]
  const last = Date.UTC(2026, 2, 2, 9, 30)
  if (end > last) events.setRange([Date.UTC(2026, 2, 2, 8, 45), last])
  else events.showAll()
}
export const inSight = (
  range: readonly [number, number] | undefined,
  pinned: readonly GraphId[]
) =>
  `${(range ?? []).map((time) => new Date(time).toISOString().slice(0, 10)).join(' to ')}, pinned: ${pinned.join()}`
export const callTable = (engine: GraphEngine | null): GraphTableProps => ({
  engine,
  openGroups: true,
  defaultItems: 'edges',
  defaultSort: { column: 'to' },
  zoom: 1.2,
  fileName: 'calls.csv',
  class: 'calls',
  style: 'font-weight: 400',
  labels: { nodes: 'Services', edges: 'Calls' }
})
export const teamGraph: GraphProps = {
  graph: team,
  ariaLabel: 'Teams with questions'
}
const questions = [
  createConnectorsQuestion({ question: 'Who connects the teams?' }),
  createConnectionsQuestion({ question: 'Who works with the most people?' })
]
export const teamQuestions = (report: Report): GraphAnalysisProps => ({
  questions,
  defaultQuestion: 'connectors',
  zoom: 1.2,
  labels: { group: 'Ask about the teams' },
  onanswerChange: ({ answer }) => report(answer?.meaning ?? 'None')
})
/** Next to a graph, in a panel of the app. */
export const sideQuestions = (
  engine: GraphEngine | null
): GraphAnalysisProps => ({ engine, position: 'static', questions })
export const mostPeople = (analysis: GraphAnalysisExports) =>
  analysis.ask(analysis.getQuestion() === 'connections' ? null : 'connections')
const shapes = [createStarSearch({ minLeaves: 2, label: 'Teams' })]
export const comparedTeams: GraphProps = {
  graph: team,
  ariaLabel: 'Teams to compare'
}
export const teamPatterns = (report: Report): GraphPatternFinderProps => ({
  find: findPatternInSlices,
  shapes,
  labels: { title: 'Find teams' },
  onmatchChange: (change) =>
    report(change ? `${change.matches.length} places` : 'None')
})
/** Next to a graph, in a panel of the app. */
export const sidePatterns = (
  engine: GraphEngine | null
): GraphPatternFinderProps => ({
  engine,
  position: 'static',
  find: findPatternInSlices
})
export const twoPeople = (finder: GraphPatternFinderExports) =>
  finder.open({ nodeIds: ['Cleo', 'Gus', 'Hana'], edgeIds: ['Gus', 'Hana'] })
export const closePatterns = (finder: GraphPatternFinderExports) =>
  finder.close()
/** The controls also work next to the graph, with its engine. */
export const sidePath = (engine: GraphEngine | null): GraphPathFinderProps => ({
  engine,
  sourceId: null
})
export const sideSteps = (engine: GraphEngine | null): GraphHistoryProps => ({
  engine
})

interface Machine {
  readonly hall: string
  readonly load: number
}
/** Invented machines with their load in percent. */
const machines: RawGraph<Machine> = {
  nodes: [
    { id: 'press', label: 'Press', data: { hall: 'A', load: 20 } },
    { id: 'saw', label: 'Saw', data: { hall: 'A', load: 45 } },
    { id: 'drill', label: 'Drill', data: { hall: 'B', load: 70 } },
    { id: 'oven', label: 'Oven', data: { hall: 'B', load: 95 } }
  ],
  edges: [
    { id: 'press-saw', source: 'press', target: 'saw' },
    { id: 'saw-drill', source: 'saw', target: 'drill' },
    { id: 'drill-oven', source: 'drill', target: 'oven' }
  ]
}
const machineFields: GraphStylePickerProps['fields'] = [
  { label: 'Load', nodeValue: ({ data }: GraphNode<Machine>) => data?.load },
  { label: 'Hall', nodeValue: ({ data }: GraphNode<Machine>) => data?.hall }
]
const machineFacets: GraphFilterProps['facets'] = [
  {
    label: 'Load',
    range: true,
    nodeValue: ({ data }: GraphNode<Machine>) => data?.load
  }
]
export const machineGraph: GraphProps = {
  graph: machines,
  ariaLabel: 'Machines'
}
export const machinePicker = (report: Report): GraphStylePickerProps => ({
  fields: machineFields,
  connections: true,
  defaultColorBy: 'Load',
  onchoiceChange: ({ colorBy }) => report(`Color: ${colorBy}`)
})
export const machineFilter = (report: Report): GraphFilterProps => ({
  position: 'top-left',
  facets: machineFacets,
  hideUnconnected: true,
  onrangesChange: ({ Load }) =>
    report(Load ? `Load from ${Load[0]}` : 'Every load')
})
export const hideMenu = (
  children: GraphContextMenuProps['children'],
  report: Report
): GraphContextMenuProps => ({
  items: (target, engine) => getHideMenuItems(engine, target),
  children,
  onopenChange: (target) => report(target ? 'Menu open' : 'Menu closed')
})
export const machineNote = (report: Report): GraphHiddenNoteProps => ({
  onhiddenItemsChange: ({ nodeIds }) =>
    report(`Hidden: ${nodeIds.join(', ') || 'None'}`)
})
export const hallGraph: GraphProps = { graph: machines, ariaLabel: 'Halls' }
const hallFields: GraphGroupPickerProps['fields'] = [
  { label: 'Hall', nodeValue: ({ data }: GraphNode<Machine>) => data?.hall },
  {
    id: 'load',
    label: 'Load',
    nodeValue: ({ data }: GraphNode<Machine>) =>
      (data?.load ?? 0) < 50 ? 'low' : 'high',
    formatValue: (value) => `Load ${value}`
  }
]
export const hallPicker = (report: Report): GraphGroupPickerProps => ({
  position: 'top-left',
  fields: hallFields,
  defaultGrouping: { groupBy: ['Hall'] },
  labels: { group: 'Halls and load' },
  ongroupingChange: ({ groupBy }) => report(groupBy.join(', ') || 'None')
})
export const groupMenu: GraphContextMenuProps = {
  items: (target, engine) => getGroupMenuItems(engine, target)
}
export function toggleHall(picker: GraphGroupPickerExports): void {
  const [first] = picker.getGrouping().groupBy
  picker.setGrouping({ groupBy: first === 'load' ? ['Hall'] : ['load'] })
}
/** Next to the graph, each part needs its engine. */
export const sidePicker = (
  engine: GraphEngine | null
): GraphStylePickerProps => ({
  engine,
  position: 'static',
  fields: [
    { label: 'Team', nodeValue: ({ data }: GraphNode<Owned>) => data?.team }
  ]
})
export const sideGroups = (
  engine: GraphEngine | null
): GraphGroupPickerProps => ({
  engine,
  position: 'static',
  fields: [
    { label: 'Team', nodeValue: ({ data }: GraphNode<Owned>) => data?.team }
  ]
})
export const sideNote = (engine: GraphEngine | null): GraphHiddenNoteProps => ({
  engine,
  position: 'static'
})
export function toggleBusy(filter: GraphFilterExports): void {
  const isLimited = filter.getRanges().Load !== undefined
  filter.setRanges(isLimited ? {} : { Load: [50, null] })
}
export function toggleColor(picker: GraphStylePickerExports): void {
  const isLoad = picker.getChoice().colorBy === 'Load'
  picker.setChoice({ colorBy: isLoad ? 'Hall' : 'Load' })
}

export const waiting = (
  children: GraphLoadingProps['children']
): GraphLoadingProps => ({ delayMs: 200, class: 'loading', children })
/** Without `nodeId` it belongs to the selected node or edge. */
export const ownedPopover = (
  children: GraphPopoverProps['children'],
  nodeId: string | null,
  onclose: GraphPopoverProps['onclose'],
  report: Report
): GraphPopoverProps => ({
  ...(nodeId && { nodeId }),
  side: 'right',
  class: 'popover',
  labels: { close: 'Close popover' },
  children,
  onclose,
  onitemChange: (item) =>
    report(item?.type === 'node' ? String(item.node.label) : 'None')
})
const toolbarNames: NonNullable<GraphToolbarProps['labels']>['toolbar'] = (
  items
) =>
  `Change ${items.map((item) => (item.type === 'node' ? item.node.label : item.edge.id)).join(', ')}`

/** Without `nodeIds` it belongs to everything that is selected. */
export const ownedToolbar = (
  children: GraphToolbarProps['children'],
  marked: readonly string[] | undefined,
  leave: () => void,
  report: Report
): GraphToolbarProps => ({
  ...(marked && {
    nodeIds: marked,
    edgeIds: marked.length > 0 ? ['orders-payments'] : []
  }),
  side: 'bottom',
  class: 'toolbar',
  labels: { toolbar: toolbarNames },
  children,
  items: (items) => [
    {
      label: 'Restart',
      icon: 'M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7',
      onSelect: () => report(`Restarted ${toolbarNames(items).slice(7)}`)
    },
    { label: 'More', items: [{ label: 'Leave', onSelect: leave }] }
  ],
  onitemsChange: (items) => {
    if (items.length === 0) report('Closed')
  }
})
/** Outside the graph, it needs the engine and an element around both. */
export const outsideToolbar = (
  engine: GraphEngine | null
): GraphToolbarProps => ({
  engine,
  nodeIds: ['payments'],
  items: () => [{ label: 'Watch', onSelect() {} }]
})
export const withoutCalls = (removed: readonly unknown[]): GraphProps => ({
  ...ownedGraph,
  graph: {
    ...ownedGraph.graph,
    edges: ownedGraph.graph.edges!.filter(({ id }) => !removed.includes(id))
  },
  ariaLabel: 'Services with buttons on calls'
})
/** Outside the graph, it would need the `engine` too. */
export const callButtons = (
  children: GraphEdgeContentProps['children'],
  engine?: GraphEdgeContentProps['engine']
): GraphEdgeContentProps => ({ children, engine })
export const callLines = (
  children: GraphEdgeLineProps['children'],
  engine?: GraphEdgeLineProps['engine']
): GraphEdgeLineProps => ({ children, engine })
/** Outside the graph, it needs the engine and an element around both. */
export const outsidePopover = (
  engine: GraphEngine | null
): GraphPopoverProps => ({ engine, edgeId: 'orders-payments' })
export const outsideLoading = (
  engine: GraphEngine | null
): GraphLoadingProps => ({ engine })

/** Every team has six people. Four of them come first, the others later. */
export const growingTeam: GraphProps = {
  graph: { nodes: [{ id: 'team', label: 'Team' }], edges: [] },
  ariaLabel: 'Growing team'
}
const loadPeople = ({ node, next }: GraphNeighborRequest): GraphNeighbors => {
  const ids = (next ? [5, 6] : [1, 2, 3, 4]).map(
    (place) => `${node.id}-${place}`
  )
  return {
    nodes: ids.map((id) => ({ id, label: `Person ${id.slice(5)}` })),
    edges: ids.map((id) => ({ id: `to ${id}`, source: node.id, target: id })),
    ...(!next && { next: 'more', remaining: 2 })
  }
}
export const people = (
  engine: GraphEngine | null,
  report: Report
): GraphExpandProps => ({
  engine,
  load: loadPeople,
  neighborCount: ({ id }) => (id === 'team' ? 6 : 0),
  pageSize: 4,
  buttons: 'all',
  labels: { show: 'Show the people' },
  onopenedChange: (ids) => report(ids.join(', ') || 'None')
})
export const openMenu: GraphContextMenuProps = {
  items: (target, engine) => getExpandMenuItems(engine, target)
}
export const showPeople = (expand: GraphExpandExports) => expand.open('team')
export function hidePeople(expand: GraphExpandExports): void {
  for (const id of expand.getOpened()) expand.close(id)
}

/** Three edges that share one line until someone opens it. */
export const paymentGraph: GraphProps = {
  graph: {
    nodes: [
      { id: 'ada', label: 'Ada' },
      { id: 'ben', label: 'Ben' }
    ],
    edges: [1, 2, 3].map((id) => ({
      id: `pay-${id}`,
      source: 'ada',
      target: 'ben'
    }))
  },
  ariaLabel: 'Payments between accounts'
}
const describePayments = ({ id, isOpen }: GraphMergedEdge) => ({
  line: id,
  open: isOpen
})
export const paymentLines = (
  engine: GraphEngine | null,
  report: (count: number) => void
): GraphMergedEdgesProps => ({
  engine,
  label: ({ edges }) => `${edges.length} payments`,
  data: describePayments,
  onopenedChange: (ids) => report(ids.length)
})
export const mergeMenu: GraphContextMenuProps = {
  items: (target, engine) => [
    ...getMergeMenuItems(engine, target),
    ...getSelectMenuItems(engine, target),
    ...getDownloadMenuItems(engine, target, { fileName: 'payments' })
  ]
}
export const showPayments = (lines: GraphMergedEdgesExports) =>
  lines.open('pay-1')
export const mergePayments = (lines: GraphMergedEdgesExports) =>
  lines.getOpened().forEach((id) => lines.close(id))

const registry = createGraphAnnotations({
  version: 1,
  annotations: [
    {
      id: 'slow',
      text: 'Slow since Monday',
      anchor: { type: 'node', id: 'orders' },
      screenOffset: { x: 0, y: -60 },
      type: 'risk',
      author: 'Mira',
      createdAt: 1800000000000
    },
    {
      id: 'paid',
      text: 'Paid twice',
      anchor: { type: 'node', id: 'payments' },
      state: 'done',
      collapsed: true
    }
  ]
})
export const notedGraph: GraphProps = {
  graph: services,
  ariaLabel: 'Services with notes'
}
export const teamNotes: GraphNotesProps = {
  position: 'top-left',
  notes: registry,
  types: [{ id: 'risk', name: 'Risk', color: '#b91c1c' }],
  author: 'Ana',
  defaultOpen: true,
  defaultSort: 'type',
  openGroups: true,
  formatTime: (time) => String(new Date(time).getUTCFullYear()),
  labels: { title: 'Team notes' }
}
export const layoutGraph: GraphProps = {
  graph: services,
  ariaLabel: 'Services with layouts'
}
/** A layout of the app: everything in one line. */
const placeInLine: CustomGraphLayout = {
  name: 'line',
  run: ({ nodes }) => ({
    positions: nodes.map(({ id, key }, index) => ({
      id,
      key,
      position: { x: index * 120, y: 0 }
    }))
  })
}
export const teamLayouts = (report: Report): GraphLayoutPickerProps => ({
  position: 'top-left',
  layouts: [
    'top-down',
    'rings',
    { id: 'line', label: 'Line', layout: placeInLine }
  ],
  layoutOptions: { animate: false, fitToView: true },
  defaultChoice: 'rings',
  defaultOpen: true,
  labels: { title: 'Team layout' },
  onchoiceChange: (choice) => report(choice ?? 'original')
})
export const lineOnOrOff = (picker: GraphLayoutPickerExports) =>
  void picker.setChoice(picker.getChoice() === 'line' ? null : 'line')
export const viewedGraph: GraphProps = {
  graph: services,
  ariaLabel: 'Services with views'
}
export const teamViews = (report: Report): GraphSavedViewsProps => ({
  position: 'top-left',
  defaultOpen: true,
  labels: { title: 'Team views' },
  onviewsChange: (views) => report(views.map(({ name }) => name).join(', '))
})
export const saveMorning = (views: GraphSavedViewsExports) =>
  views.save('Morning')
export const openFirst = (views: GraphSavedViewsExports) => {
  const [first] = views.getViews()
  if (first) views.open(first.id)
}
/** Without the places, a view is smaller. */
export const keepSmall = (views: GraphSavedViewsExports) =>
  views.setViews(
    views
      .getViews()
      .slice(0, 1)
      .map((saved) => ({ ...saved, view: { ...saved.view, nodes: [] } }))
  )
/** Views to open, next to another graph. */
export const sideViews = (
  engine: GraphEngine | null
): GraphSavedViewsProps => ({
  engine,
  position: 'static',
  readOnly: true,
  labels: { title: 'No views' }
})
/** The choice of a layout, next to another graph. */
export const sideLayouts = (
  engine: GraphEngine | null
): GraphLayoutPickerProps => ({
  engine,
  position: 'static',
  labels: { title: 'Arrange the calls' }
})
const createdOnce = createGraphAnnotations()
/** Notes to read, next to another graph. */
export const sideNotes = (engine: GraphEngine | null): GraphNotesProps => ({
  engine,
  position: 'static',
  notes: createdOnce,
  readOnly: true,
  defaultState: 'open',
  labels: { title: 'Nothing noted' }
})
export const bossNote = (notes: GraphNotesExports) => notes.goTo('slow')
export const writeNote = (notes: GraphNotesExports) =>
  notes.add({ type: 'node', id: 'web' })
export const noteCount = (report: Report) =>
  registry.subscribe(({ annotations }) => report(String(annotations.length)))

const describeDrag = (event: GraphNodeDragLifecycleEvent) => {
  switch (event.phase) {
    case 'started':
      return `Drag of ${event.nodeId} ${event.phase}`
    case 'completed':
      return `Drag of ${event.nodeId} ${event.phase}`
    case 'cancelled':
      return `Drag of ${event.nodeId} ${event.phase}: ${event.reason}`
  }
}

/** A click on a person hides their team, and nobody else moves. */
export function clickableTeam(
  selection: Change<'selection'>,
  onselectionChange: Change<'onselectionChange'>,
  report: Report
): GraphProps {
  return {
    graph: team,
    createLayout: () => createTreeLayout({ nodeGap: 60, levelGap: 80 }),
    fitToViewOnLayout: { padding: 32, extent: 'rendered', maxZoom: 1.25 },
    collapsible: true,
    collapseOnClick: true,
    rearrangeOnCollapse: false,
    // The focus stays in the list of results.
    focusOnPointerDown: false,
    interactive: { doubleClickZoom: 1.5 },
    selection,
    onselectionChange,
    onnodeDragLifecycle: (event) => report(describeDrag(event)),
    onpanCancel: (reason) => report(`Move of the view stopped: ${reason}`),
    ondoubleClickZoomLifecycle: ({ phase }) => report(`Zoom ${phase}`),
    ariaLabel: 'Team to click'
  }
}

const leaders = Object.entries(reports).map(
  ([id, people]): GraphResultListRow => ({
    key: id,
    target: { type: 'node', nodeId: id },
    label: id,
    description: `Leads ${people.length} people`,
    available: true,
    unavailableReason: null
  })
)
const results: GraphResultListState = {
  status: 'ready',
  message: `${leaders.length} people lead a team`,
  rows: leaders
}

/** The list reports the pressed row. What happens next is up to the app. */
export const leaderList = (select: (id: GraphId) => void) =>
  ({
    state: results,
    label: 'People with a team',
    class: 'results',
    style: 'padding: 0.5rem',
    onactivate: (target: ExplorationTarget) => {
      if (target.type === 'node') select(target.nodeId)
    }
  }) satisfies GraphResultListProps
