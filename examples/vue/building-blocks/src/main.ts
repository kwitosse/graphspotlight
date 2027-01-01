import {
  connectNodes,
  createConnectionsQuestion,
  createConnectorsQuestion,
  createStarSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import {
  computed,
  createApp,
  defineComponent,
  h,
  onUnmounted,
  shallowRef
} from 'vue'
import type {
  GraphEdge,
  GraphId,
  GraphNode,
  RawGraph
} from '@graphspotlight/core'
import type {
  GraphEngine,
  GraphFilterFacet,
  GraphItem,
  GraphMenuTarget,
  GraphStyleField,
  GraphStyleRules
} from '@graphspotlight/engine'
import {
  createTreeLayout,
  type CustomGraphLayout
} from '@graphspotlight/layouts'
import { createDoubleEdgeVisual } from '@graphspotlight/renderer'
import {
  getExpandMenuItems,
  getMergeMenuItems,
  getDownloadMenuItems,
  getSelectMenuItems,
  getGroupMenuItems,
  getHideMenuItems,
  Graph,
  GraphAnalysis,
  GraphContextMenu,
  GraphControls,
  GraphLegend,
  GraphDescription,
  GraphDetails,
  GraphExpand,
  GraphEventTimeline,
  GraphFilter,
  GraphHiddenNote,
  GraphHistory,
  GraphGroupPicker,
  GraphLoading,
  GraphNeighborhood,
  GraphEdgeContent,
  GraphEdgeLine,
  GraphMergedEdges,
  GraphNotes,
  GraphLayoutPicker,
  GraphSavedViews,
  GraphGrid,
  GraphMinimap,
  GraphPanel,
  GraphChanges,
  GraphPathFinder,
  GraphPatternFinder,
  GraphPopover,
  GraphResultList,
  GraphSearch,
  GraphStylePicker,
  GraphTable,
  GraphTimeline,
  GraphToolbar,
  useGraphView,
  type GraphEdgeContentItem,
  type GraphEdgeLineItem,
  type GraphContextMenuExpose,
  type GraphExpandExpose,
  type GraphMergedEdge,
  type GraphMergedEdgesExpose,
  type GraphExpandTexts,
  type ExplorationTarget,
  type GraphNodeDragLifecycleEvent,
  type GraphResultListRow,
  type GraphSelectionInput,
  type GraphAnalysisChange,
  createGraphAnnotations,
  type GraphAnalysisExpose,
  type GraphNamedView,
  type GraphNotesExpose,
  type GraphLayoutPickerExpose,
  type GraphSavedViewsExpose,
  type GraphEventTimelineExpose,
  type GraphExpose,
  type GraphFilterExpose,
  type GraphPatternFinderChange,
  type GraphPatternFinderExpose,
  type GraphFilterRanges,
  type GraphGroupField,
  type GraphGroupingChoice,
  type GraphGroupPickerExpose,
  type GraphHiddenItems,
  type GraphMenuEntry,
  type GraphHistoryExpose,
  type GraphHistoryState,
  type GraphLegendItem,
  type GraphLegendScale,
  type GraphLegendSection,
  type GraphNeighborRequest,
  type GraphNeighbors,
  type GraphNeighborhoodFocus,
  type GraphPanelPosition,
  type GraphChangeSet,
  type GraphChangesExpose,
  type GraphPathFinderChange,
  type GraphPathFinderExpose,
  type GraphSearchExpose,
  type GraphStyleChoice,
  type GraphStylePickerExpose,
  type GraphSummary,
  type GraphTimelineExpose,
  type RenderThemeInput
} from '@graphspotlight/vue'

const services = {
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

const groups = [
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
const team = {
  nodes: ['Ada', ...Object.values(reports).flat()].map((name) => ({
    id: name,
    label: name
  })),
  edges: Object.entries(reports).flatMap(([lead, people]) =>
    people.map((name) => ({ id: name, source: lead, target: name }))
  )
}

const layout = createTreeLayout({ nodeGap: 60, levelGap: 80 })
const clickLayout = createTreeLayout({ nodeGap: 60, levelGap: 80 })
const fixedLayout = createTreeLayout({ nodeGap: 100, levelGap: 80 })
const fit = { padding: 32, extent: 'rendered', maxZoom: 1.25 } as const
const zoomLabels = { group: 'Zoom the org chart' }
const corner: GraphPanelPosition = 'top-right'

// Your own component in the slot reaches the graph around it.
const CenterButton = defineComponent(() => {
  const view = useGraphView()
  return () =>
    h(
      'button',
      {
        type: 'button',
        onClick: () => view?.centerOnNode('web', { durationMs: 200 })
      },
      'Go to Web'
    )
})

const ServiceMap = defineComponent(() => {
  const closed = shallowRef<readonly string[]>(['data'])
  return () => [
    h('h2', 'Groups, zoom buttons and a minimap'),
    h(
      Graph,
      {
        graph: services,
        groups,
        // In a template: v-model:collapsed-group-ids="closed"
        collapsedGroupIds: closed.value,
        'onUpdate:collapsedGroupIds': (ids: readonly string[]) => {
          closed.value = ids
        },
        ariaLabel: 'Grouped services',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphGrid, { size: 24 }),
        h(GraphPanel, null, () => h(CenterButton)),
        h(GraphControls, { showMove: true }),
        h(GraphMinimap, { label: 'Service overview' })
      ]
    ),
    h(
      'button',
      { type: 'button', onClick: () => (closed.value = []) },
      'Open all groups'
    ),
    h(
      'output',
      { 'aria-label': 'Closed groups' },
      closed.value.join(', ') || 'None'
    )
  ]
})

const OrgChart = defineComponent(() => {
  const closed = shallowRef<readonly GraphId[]>(['Emil'])
  const view = shallowRef<GraphExpose | null>(null)
  return () => [
    h('h2', 'Open and close a tree'),
    h(Graph, {
      graph: team,
      layout,
      collapsible: true,
      collapsedNodeIds: closed.value,
      'onUpdate:collapsedNodeIds': (ids: readonly GraphId[]) => {
        closed.value = ids
      },
      fitToViewOnLayout: fit,
      ariaLabel: 'Org chart',
      class: 'graph',
      style: 'height: 26rem',
      onReady: (ready: GraphExpose) => {
        view.value = ready
      }
    }),
    // Outside the graph, the controls need its view.
    h(
      'div',
      { style: 'position: relative; height: 3.5rem' },
      h(GraphControls, {
        view: view.value,
        position: corner,
        orientation: 'horizontal',
        labels: zoomLabels
      })
    ),
    h('output', { 'aria-label': 'Closed teams' }, closed.value.join(', '))
  ]
})

const leaderRows = Object.entries(reports).map(
  ([id, people]): GraphResultListRow => ({
    key: id,
    target: { type: 'node', nodeId: id },
    label: id,
    description: `Leads ${people.length} people`,
    available: true,
    unavailableReason: null
  })
)
const leaders = {
  status: 'ready',
  message: `${leaderRows.length} people lead a team`,
  rows: leaderRows
} as const

// A click on a person hides their team, and nobody else moves.
const ClickableTeam = defineComponent(() => {
  const chosen = shallowRef<GraphSelectionInput>({})
  const gesture = shallowRef('None')
  return () => [
    h('h2', 'Results in a list, and a click that hides a team'),
    h(GraphResultList, {
      state: leaders,
      label: 'People with a team',
      onActivate: (target: ExplorationTarget) => {
        if (target.type === 'node')
          chosen.value = { selectedNodeIds: [target.nodeId] }
      }
    }),
    h(Graph, {
      graph: team,
      layout: clickLayout,
      collapsible: true,
      collapseOnClick: true,
      rearrangeOnCollapse: false,
      // The focus stays in the list of results.
      focusOnPointerDown: false,
      interactive: { doubleClickZoom: 1.5 },
      selection: chosen.value,
      'onUpdate:selection': (next: GraphSelectionInput) => {
        chosen.value = next
      },
      onNodeDragLifecycle: (event: GraphNodeDragLifecycleEvent) => {
        gesture.value = `Drag of ${event.nodeId} ${event.phase}`
      },
      onPanCancel: (reason: string) => {
        gesture.value = `Move of the view stopped: ${reason}`
      },
      onDoubleClickZoomLifecycle: ({ phase }) => {
        gesture.value = `Zoom ${phase}`
      },
      fitToViewOnLayout: fit,
      ariaLabel: 'Team to click',
      class: 'graph',
      style: 'height: 26rem'
    }),
    h(
      'output',
      { 'aria-label': 'Chosen people' },
      chosen.value.selectedNodeIds?.join(', ') || 'None'
    ),
    h('output', { 'aria-label': 'Last gesture' }, gesture.value)
  ]
})

const teams = [
  { id: 'ben', label: "Ben's team", nodeIds: ['Dana', 'Emil', 'Fay'] },
  { id: 'cleo', label: "Cleo's team", nodeIds: ['Gus', 'Hana'] }
]
const teamBox = { padding: 30, fill: '#0ea5e91f', stroke: '#0ea5e9' }
const minimapLook = { nodeMode: 'graph' } as const

// The graph keeps track of what is closed. Without buttons it stays so.
const FixedChart = defineComponent(() => {
  const view = shallowRef<GraphExpose | null>(null)
  return () => [
    h('h2', 'Start closed, without buttons'),
    h(Graph, {
      graph: team,
      layout: fixedLayout,
      groups: teams,
      groupBackground: teamBox,
      defaultCollapsedGroupIds: ['cleo'],
      collapsible: true,
      defaultCollapsedNodeIds: ['Emil'],
      collapseControls: false,
      fitToViewOnLayout: fit,
      ariaLabel: 'Fixed org chart',
      class: 'graph',
      style: 'height: 26rem',
      onReady: (ready: GraphExpose) => {
        view.value = ready
      }
    }),
    h(
      'div',
      { style: 'position: relative; height: 8rem' },
      h(GraphMinimap, {
        view: view.value,
        position: 'top-left',
        width: 240,
        height: 100,
        label: 'Fixed chart overview',
        appearance: minimapLook
      })
    )
  ]
})

const history = {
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
const yearOf = (node: GraphNode<{ year: number }>) => node.data?.year

const TimelineGraph = defineComponent(() => {
  const year = shallowRef(2024)
  const timeline = shallowRef<GraphTimelineExpose | null>(null)
  const goBack = () =>
    timeline.value?.setTime((timeline.value.getTime() ?? 2024) - 1)
  const togglePlaying = () => {
    if (timeline.value?.isPlaying()) timeline.value.pause()
    else timeline.value?.play()
  }
  return () => [
    h('h2', 'Show how a graph grew'),
    h(
      Graph,
      {
        graph: history,
        ariaLabel: 'Services over time',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphTimeline, {
          ref: timeline,
          nodeTime: yearOf,
          onTimeChange: (time: number) => (year.value = time)
        })
    ),
    // Your own buttons can move the timeline too.
    h('button', { type: 'button', onClick: goBack }, 'One year back'),
    h('button', { type: 'button', onClick: togglePlaying }, 'Play or pause'),
    h('output', { 'aria-label': 'Shown year' }, year.value)
  ]
})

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
const network = {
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
const legendSections = [kindSection, lineSection]

const LegendGraph = defineComponent(() => () => [
  h('h2', 'Explain colors and lines'),
  h(
    Graph,
    {
      graph: network,
      styleRules: networkStyles,
      ariaLabel: 'Services by kind',
      class: 'graph',
      style: 'height: 26rem'
    },
    () => h(GraphLegend, { sections: legendSections })
  )
])

const PeriodGraph = defineComponent(() => {
  const years = shallowRef<readonly [number, number]>([2020, 2022])
  const timeline = shallowRef<GraphTimelineExpose | null>(null)
  const moveOn = () => {
    const span = timeline.value?.getSpan()
    if (span) timeline.value?.setSpan([span[0] + 1, span[1] + 1])
  }
  return () => [
    h('h2', 'Select a period'),
    h(
      Graph,
      {
        graph: history,
        ariaLabel: 'Services that started in a period',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphTimeline, {
          ref: timeline,
          nodeTime: yearOf,
          labels: { group: 'Period' },
          selectSpan: true,
          defaultSpan: years.value,
          compareSelection: true,
          onSpanChange: (span: readonly [number, number]) =>
            (years.value = span)
        })
    ),
    h('button', { type: 'button', onClick: moveOn }, 'One year later'),
    h('output', { 'aria-label': 'Shown period' }, years.value.join(' to '))
  ]
})

interface Owned {
  team: string
}
const owned = {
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
const facets: GraphFilterFacet<Owned>[] = [
  { label: 'Team', nodeValue: ({ data }) => data?.team }
]

const ExploreGraph = defineComponent(() => {
  const chosen = shallowRef('None')
  const search = shallowRef<GraphSearchExpose | null>(null)
  const filter = shallowRef<GraphFilterExpose | null>(null)
  const focused = shallowRef<string | null>(null)
  const actions = shallowRef<GraphContextMenuExpose | null>(null)
  const menu = (target: GraphMenuTarget<Owned>): GraphMenuEntry[] => [
    target.type === 'node' && {
      label: 'Open runbook',
      icon: h('b', '§'),
      shortcut: 'r',
      onSelect: () => (chosen.value = `Runbook of ${target.node.label}`)
    },
    {
      label: 'Tell',
      icon: h('b', '!'),
      items: () =>
        Promise.resolve(
          ['Team', 'Customers'].map((name) => ({
            label: name,
            onSelect: () => (chosen.value = `Told ${name}`)
          }))
        )
    }
  ]
  return () => [
    h('h2', 'Find, filter and inspect'),
    h(
      Graph,
      {
        graph: owned,
        ariaLabel: 'Services and their teams',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphSearch, { ref: search }),
        h(GraphFilter, { ref: filter, facets }),
        h(GraphDetails, null, {
          default: ({ item }: { item: GraphItem<Owned> }) =>
            item.type === 'node'
              ? `Ask the ${item.node.data?.team} team`
              : 'A call between two services'
        }),
        h(GraphContextMenu, { ref: actions, items: menu }),
        h(GraphNeighborhood, {
          nodeId: focused.value,
          steps: 2,
          direction: 'in',
          others: 'hide',
          fitToView: true
        })
      ]
    ),
    // Your own buttons can use the controls too.
    h(
      'button',
      {
        type: 'button',
        onClick() {
          actions.value?.close()
          search.value?.focus()
        }
      },
      'Find a service'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: ({ currentTarget }: MouseEvent) =>
          actions.value?.open(
            { type: 'node', id: 'payments' },
            currentTarget as Element
          )
      },
      'Actions for payments'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          const isHidden = filter.value?.getHidden().Team !== undefined
          filter.value?.setHidden(isHidden ? {} : { Team: ['Shop'] })
        }
      },
      'Only finance'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => (focused.value = focused.value ? null : 'payments')
      },
      'Only what leads to payments'
    ),
    h('output', { 'aria-label': 'Chosen entry' }, chosen.value)
  ]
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
const machineFields: GraphStyleField<Machine>[] = [
  { label: 'Load', nodeValue: ({ data }) => data?.load },
  { label: 'Hall', nodeValue: ({ data }) => data?.hall }
]
const machineFacets: GraphFilterFacet<Machine>[] = [
  { label: 'Load', range: true, nodeValue: ({ data }) => data?.load }
]

const MachineGraph = defineComponent(() => {
  const change = shallowRef('None')
  const filter = shallowRef<GraphFilterExpose | null>(null)
  const picker = shallowRef<GraphStylePickerExpose | null>(null)
  return () => [
    h('h2', 'Narrow down and color by data'),
    h(
      Graph,
      {
        graph: machines,
        ariaLabel: 'Machines',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphStylePicker, {
          ref: picker,
          fields: machineFields,
          connections: true,
          defaultColorBy: 'Load',
          onChoiceChange: ({ colorBy }: GraphStyleChoice) =>
            (change.value = `Color: ${colorBy}`)
        }),
        h(GraphFilter, {
          ref: filter,
          position: 'top-left',
          facets: machineFacets,
          hideUnconnected: true,
          others: 'hide',
          onRangesChange: ({ Load }: GraphFilterRanges) =>
            (change.value = Load ? `Load from ${Load[0]}` : 'Every load')
        }),
        h(
          GraphContextMenu,
          {
            items: hideMenu,
            onOpenChange: (target: GraphMenuTarget | null) =>
              (change.value = target ? 'Menu open' : 'Menu closed')
          },
          {
            default: (menu: { target: GraphMenuTarget; close: () => void }) =>
              menu.target.type === 'node'
                ? h(
                    'button',
                    { type: 'button', onClick: menu.close },
                    `Keep ${menu.target.node.label}`
                  )
                : null
          }
        ),
        h(GraphHiddenNote, {
          onHiddenItemsChange: ({ nodeIds }: GraphHiddenItems) =>
            (change.value = `Hidden: ${nodeIds.join(', ') || 'None'}`)
        })
      ]
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          const isLimited = filter.value?.getRanges().Load !== undefined
          filter.value?.setRanges(isLimited ? {} : { Load: [50, null] })
        }
      },
      'Busy machines only'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          const isLoad = picker.value?.getChoice().colorBy === 'Load'
          picker.value?.setChoice({ colorBy: isLoad ? 'Hall' : 'Load' })
        }
      },
      'Color by hall or load'
    ),
    h('output', { 'aria-label': 'Last change' }, change.value)
  ]
})
const hideMenu = (target: GraphMenuTarget, engine: GraphEngine) =>
  getHideMenuItems(engine, target)

const hallFields: GraphGroupField<Machine>[] = [
  { label: 'Hall', nodeValue: ({ data }) => data?.hall },
  {
    id: 'load',
    label: 'Load',
    nodeValue: ({ data }) => ((data?.load ?? 0) < 50 ? 'low' : 'high'),
    formatValue: (value) => `Load ${value}`
  }
]
const groupMenu = (target: GraphMenuTarget, engine: GraphEngine) =>
  getGroupMenuItems(engine, target)

const HallGraph = defineComponent(() => {
  const grouped = shallowRef('None')
  const picker = shallowRef<GraphGroupPickerExpose | null>(null)
  return () => [
    h('h2', 'Group by data'),
    h(
      Graph,
      {
        graph: machines,
        ariaLabel: 'Halls',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphGroupPicker, {
          ref: picker,
          position: 'top-left',
          fields: hallFields,
          defaultGrouping: { groupBy: ['Hall'] },
          labels: { group: 'Halls and load' },
          onGroupingChange: ({ groupBy }: GraphGroupingChoice) =>
            (grouped.value = groupBy.join(', ') || 'None')
        }),
        h(GraphContextMenu, { items: groupMenu })
      ]
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          const [first] = picker.value?.getGrouping().groupBy ?? []
          picker.value?.setGrouping({
            groupBy: first === 'load' ? ['Hall'] : ['load']
          })
        }
      },
      'Group by hall or load'
    ),
    h('output', { 'aria-label': 'Grouped by' }, grouped.value)
  ]
})

const PopoverGraph = defineComponent(() => {
  const shown = shallowRef('None')
  const tour = shallowRef<string | null>(null)
  return () => [
    h('h2', 'Show a popover at a node'),
    h(
      Graph,
      {
        graph: owned,
        ariaLabel: 'Services with a popover',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphLoading, { delayMs: 200, labels: { loading: 'One moment' } }),
        // Without `nodeId` it belongs to the selected node or edge.
        h(
          GraphPopover,
          {
            ...(tour.value && { nodeId: tour.value }),
            side: 'right',
            labels: { close: 'Close popover' },
            onClose: () => (tour.value = null),
            onItemChange: (item: GraphItem<Owned> | null) =>
              (shown.value =
                item?.type === 'node' ? String(item.node.label) : 'None')
          },
          {
            default: ({ item }: { item: GraphItem<Owned> }) =>
              item.type === 'node'
                ? `Owned by ${item.node.data?.team}`
                : 'A call between two services'
          }
        )
      ]
    ),
    h(
      'button',
      { type: 'button', onClick: () => (tour.value = 'ledger') },
      'Point at the ledger'
    ),
    h('output', { 'aria-label': 'Popover at' }, shown.value)
  ]
})

const ToolbarGraph = defineComponent(() => {
  const last = shallowRef('None')
  const marked = shallowRef<readonly GraphId[]>()
  const labelsOf = (items: readonly GraphItem[]) =>
    items
      .map((item) => (item.type === 'node' ? item.node.label : item.edge.id))
      .join(', ')
  const buttons = (items: readonly GraphItem[]): GraphMenuEntry[] => [
    {
      label: 'Restart',
      icon: h('b', '↻'),
      onSelect: () => (last.value = `Restarted ${labelsOf(items)}`)
    },
    {
      label: 'More',
      items: [{ label: 'Leave', onSelect: () => (marked.value = []) }]
    }
  ]
  return () => [
    h('h2', 'Show a toolbar at the selection'),
    h(
      Graph,
      {
        graph: owned,
        ariaLabel: 'Services with a toolbar',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        // Without `nodeIds` it belongs to everything that is selected.
        h(
          GraphToolbar,
          {
            items: buttons,
            nodeIds: marked.value,
            ...(marked.value?.length && { edgeIds: ['orders-payments'] }),
            side: 'bottom',
            labels: { toolbar: (items) => `Change ${labelsOf(items)}` },
            onItemsChange: (items: readonly GraphItem[]) =>
              items.length === 0 && (last.value = 'Closed')
          },
          {
            default: ({ items }: { items: readonly GraphItem[] }) =>
              items.length > 1 ? `${items.length} services` : null
          }
        )
      ]
    ),
    h(
      'button',
      { type: 'button', onClick: () => (marked.value = ['orders', 'ledger']) },
      'Mark two services'
    ),
    h('output', { 'aria-label': 'Toolbar says' }, last.value)
  ]
})

const EdgeGraph = defineComponent(() => {
  const removed = shallowRef<GraphId[]>([])
  return () => [
    h('h2', 'Draw own edges with buttons on them'),
    h(
      Graph,
      {
        graph: {
          nodes: owned.nodes,
          edges: owned.edges.filter(({ id }) => !removed.value.includes(id))
        },
        ariaLabel: 'Services with buttons on calls',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphEdgeLine, null, {
          default: ({ edge }: { edge: GraphEdgeLineItem }) =>
            h('path', {
              d: edge.path,
              fill: 'none',
              stroke: edge.hovered ? '#b91c1c' : '#0f766e',
              'stroke-width': 5,
              'stroke-dasharray': '10 5'
            })
        }),
        h(GraphEdgeContent, null, {
          default: ({ edge }: { edge: GraphEdgeContentItem }) =>
            h(
              'button',
              {
                type: 'button',
                'aria-label': `Remove ${edge.sourceId} to ${edge.targetId}`,
                onClick: () => (removed.value = [...removed.value, edge.id])
              },
              '×'
            )
        })
      ]
    ),
    h('output', { 'aria-label': 'Removed calls' }, removed.value.join(', '))
  ]
})

/** How the services were, before Mail went and the payments got their data. */
const earlier = {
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
const noFields = () => null
const changeTexts = { title: 'Since last year' }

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
const noteTypes = [{ id: 'risk', name: 'Risk', color: '#b91c1c' }]
const noteTexts = { title: 'Team notes' }
const writtenIn = (time: number) => String(new Date(time).getUTCFullYear())
const NotesGraph = defineComponent(() => {
  const control = shallowRef<GraphNotesExpose | null>(null)
  const noted = shallowRef(2)
  onUnmounted(
    registry.subscribe(({ annotations }) => (noted.value = annotations.length))
  )
  return () => [
    h('h2', 'Keep notes'),
    h(
      Graph,
      {
        graph: services,
        ariaLabel: 'Services with notes',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphNotes, {
          ref: control,
          notes: registry,
          types: noteTypes,
          author: 'Ana',
          defaultOpen: true,
          defaultSort: 'type',
          openGroups: true,
          formatTime: writtenIn,
          labels: noteTexts
        })
    ),
    h(
      'button',
      { type: 'button', onClick: () => control.value?.goTo('slow') },
      'Go to the first note'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => control.value?.add({ type: 'node', id: 'web' })
      },
      'Write about the shop'
    ),
    h('output', { 'aria-label': 'Notes' }, String(noted.value))
  ]
})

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
type LayoutPickerProps = InstanceType<typeof GraphLayoutPicker>['$props']
const viewTexts = { title: 'Team views' }
const ViewsGraph = defineComponent(() => {
  const control = shallowRef<GraphSavedViewsExpose | null>(null)
  const saved = shallowRef('None')
  const openFirst = () => {
    const [first] = control.value?.getViews() ?? []
    if (first) control.value?.open(first.id)
  }
  const keepSmall = () =>
    control.value?.setViews(
      control.value
        .getViews()
        .slice(0, 1)
        // Without the places, a view is smaller.
        .map((saved) => ({ ...saved, view: { ...saved.view, nodes: [] } }))
    )
  return () => [
    h('h2', 'Save views'),
    h(
      Graph,
      {
        graph: services,
        ariaLabel: 'Services with views',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphSavedViews, {
          ref: control,
          defaultOpen: true,
          labels: viewTexts,
          onViewsChange: (views: readonly GraphNamedView[]) =>
            (saved.value = views.map(({ name }) => name).join(', '))
        })
    ),
    h(
      'button',
      { type: 'button', onClick: () => control.value?.save('Morning') },
      'Save the morning'
    ),
    h('button', { type: 'button', onClick: openFirst }, 'Open the first view'),
    h('button', { type: 'button', onClick: keepSmall }, 'Keep the first view'),
    h('output', { 'aria-label': 'Saved views' }, saved.value)
  ]
})

const layoutTexts = { title: 'Team layout' }
const fromThree: LayoutPickerProps['layouts'] = [
  'top-down',
  'rings',
  { id: 'line', label: 'Line', layout: placeInLine }
]
const atOnce = { animate: false, fitToView: true }
const LayoutsGraph = defineComponent(() => {
  const control = shallowRef<GraphLayoutPickerExpose | null>(null)
  const chosen = shallowRef('rings')
  return () => [
    h('h2', 'Choose the layout'),
    h(
      Graph,
      {
        graph: services,
        ariaLabel: 'Services with layouts',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphLayoutPicker, {
          ref: control,
          position: 'top-left',
          layouts: fromThree,
          layoutOptions: atOnce,
          defaultChoice: 'rings',
          defaultOpen: true,
          labels: layoutTexts,
          onChoiceChange: (choice: string | null) =>
            (chosen.value = choice ?? 'original')
        })
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          void control.value?.setChoice(
            control.value.getChoice() === 'line' ? null : 'line'
          )
      },
      'Line on or off'
    ),
    h('output', { 'aria-label': 'Chosen layout' }, chosen.value)
  ]
})

const ChangesGraph = defineComponent(() => {
  const control = shallowRef<GraphChangesExpose | null>(null)
  const found = shallowRef('None')
  return () => [
    h('h2', 'See what changed'),
    h(
      Graph,
      {
        graph: services,
        ariaLabel: 'Services with changes',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphChanges, {
          ref: control,
          before: earlier,
          openGroups: true,
          defaultVersion: 'both',
          defaultUnchanged: 'show',
          defaultOpen: true,
          fields: noFields,
          labels: changeTexts,
          onChangesChange: (changes: GraphChangeSet | null) =>
            (found.value = countChanges(changes))
        })
    ),
    h(
      'button',
      { type: 'button', onClick: () => control.value?.next() },
      'Next of the changes'
    ),
    h(
      'button',
      { type: 'button', onClick: () => control.value?.previous() },
      'One change back'
    ),
    h(
      'button',
      { type: 'button', onClick: () => control.value?.setVersion('before') },
      'How it was last year'
    ),
    h('output', { 'aria-label': 'Changes found' }, found.value)
  ]
})

const inShort = ({ nodeCount, edgeCount }: GraphSummary) =>
  `${nodeCount} services with ${edgeCount} calls`
// Two calls right after each other, and one a day later.
const calledAt = (edge: GraphEdge) =>
  ({
    'web-orders': Date.UTC(2026, 2, 2, 9),
    'orders-payments': Date.UTC(2026, 2, 2, 9, 1),
    'orders-data': Date.UTC(2026, 2, 3, 9)
  })[String(edge.id)]
const eventTexts = {
  timeline: 'When it was called',
  events: 'Moments',
  showAll: 'Every call'
}
const tableTexts = { nodes: 'Services', edges: 'Calls' }
const day = (time: number) => new Date(time).toISOString().slice(0, 10)
const pathTexts = { title: 'How are they connected?' }

const PathGraph = defineComponent(() => {
  const path = shallowRef('None')
  const step = shallowRef('Start')
  const focused = shallowRef<GraphId | null>(null)
  const view = shallowRef<GraphExpose | null>(null)
  const finder = shallowRef<GraphPathFinderExpose | null>(null)
  const history = shallowRef<GraphHistoryExpose | null>(null)
  const events = shallowRef<GraphEventTimelineExpose | null>(null)
  const seen = shallowRef<readonly number[]>([])
  const pinned = shallowRef<readonly GraphId[]>([])
  const switchView = () => {
    const [, end] = events.value?.getRange() ?? [0, 0]
    const last = Date.UTC(2026, 2, 2, 9, 30)
    if (end > last) events.value?.setRange([Date.UTC(2026, 2, 2, 8, 45), last])
    else events.value?.showAll()
  }
  return () => [
    h('h2', 'Find the way and go back'),
    h(
      Graph,
      {
        graph: services,
        groups,
        defaultCollapsedGroupIds: ['data'],
        description: { text: inShort },
        ariaLabel: 'Connected services',
        class: 'graph',
        style: 'height: 26rem',
        onReady: (ready: GraphExpose) => (view.value = ready)
      },
      () => [
        h(GraphPathFinder, {
          ref: finder,
          openGroups: true,
          connect: connectNodes,
          labels: pathTexts,
          onPathChange: ({ path: found, connection }: GraphPathFinderChange) =>
            (path.value = (found ?? connection)?.nodeIds.join(' > ') ?? 'None')
        }),
        h(GraphHistory, {
          ref: history,
          onHistoryChange: ({ steps, current }: GraphHistoryState) =>
            (step.value = steps[current]?.name ?? 'Start')
        }),
        h(GraphNeighborhood, {
          nodeId: focused.value,
          onFocusChange: ({ nodeId }: GraphNeighborhoodFocus) =>
            (focused.value = nodeId)
        })
      ]
    ),
    // The description can also stand below the graph.
    h('p', h(GraphDescription, { view: view.value, text: inShort })),
    h('div', { class: 'graph', style: 'height: 16rem' }, [
      h(GraphTable, {
        view: view.value,
        openGroups: true,
        defaultItems: 'edges',
        defaultSort: { column: 'to' },
        zoom: 1.2,
        fileName: 'calls.csv',
        labels: tableTexts
      })
    ]),
    h('div', { class: 'graph', style: 'height: 16rem' }, [
      h(GraphEventTimeline, {
        ref: events,
        view: view.value,
        edgeTime: calledAt,
        groupBy: false,
        defaultSort: 'name',
        defaultPinned: ['payments'],
        labels: eventTexts,
        onRangeChange: (range) => (seen.value = range),
        onPinnedChange: (ids) => (pinned.value = ids)
      })
    ]),
    h(
      'button',
      {
        type: 'button',
        onClick: switchView
      },
      'Whole time or first morning'
    ),
    h(
      'output',
      { 'aria-label': 'Time in sight' },
      `${seen.value.map(day).join(' to ')}, pinned: ${pinned.value.join()}`
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          finder.value?.open({ sourceId: 'web', targetId: 'payments-db' })
      },
      'From the web to the payments data'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          finder.value?.open({
            sourceId: 'web',
            targetId: 'orders-db',
            moreIds: ['payments-db']
          })
      },
      'From the web to both databases'
    ),
    h(
      'button',
      { type: 'button', onClick: () => finder.value?.close() },
      'Close the path'
    ),
    h(
      'button',
      { type: 'button', onClick: () => (focused.value = 'web') },
      'Only around the web'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          if (!history.value?.back()) history.value?.forward()
        }
      },
      'Back, or forward again'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          const saved = history.value?.getState()
          if (!saved) return
          history.value?.clear()
          history.value?.setState(saved)
          history.value?.goTo(saved.current)
        }
      },
      'Save and load the steps'
    ),
    h('output', { 'aria-label': 'Path' }, path.value),
    h('output', { 'aria-label': 'Current step' }, step.value)
  ]
})

const questions = [
  createConnectorsQuestion({ question: 'Who connects the teams?' }),
  createConnectionsQuestion({ question: 'Who works with the most people?' })
]
const questionTexts = { group: 'Ask about the teams' }

const QuestionGraph = defineComponent(() => {
  const analysis = shallowRef<GraphAnalysisExpose | null>(null)
  const answer = shallowRef('None')
  return () => [
    h('h2', 'Ask about the graph'),
    h(
      Graph,
      {
        graph: team,
        ariaLabel: 'Teams with questions',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphAnalysis, {
          ref: analysis,
          questions,
          defaultQuestion: 'connectors',
          zoom: 1.2,
          labels: questionTexts,
          onAnswerChange: (change: GraphAnalysisChange) => {
            answer.value = change.answer?.meaning ?? 'None'
          }
        })
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          analysis.value?.ask(
            analysis.value.getQuestion() === 'connections'
              ? null
              : 'connections'
          )
      },
      'Most people, or no question'
    ),
    h('output', { 'aria-label': 'Answer' }, answer.value)
  ]
})

const shapes = [createStarSearch({ minLeaves: 2, label: 'Teams' })]
const patternTexts = { title: 'Find teams' }

const PatternGraph = defineComponent(() => {
  const finder = shallowRef<GraphPatternFinderExpose | null>(null)
  const found = shallowRef('None')
  return () => [
    h('h2', 'Find more places like this'),
    h(
      Graph,
      {
        graph: team,
        ariaLabel: 'Teams to compare',
        class: 'graph',
        style: 'height: 26rem'
      },
      () =>
        h(GraphPatternFinder, {
          ref: finder,
          find: findPatternInSlices,
          shapes,
          labels: patternTexts,
          onMatchChange: (change: GraphPatternFinderChange | null) => {
            found.value = change ? `${change.matches.length} places` : 'None'
          }
        })
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          finder.value?.open({
            nodeIds: ['Cleo', 'Gus', 'Hana'],
            edgeIds: ['Gus', 'Hana']
          })
      },
      'Who also leads two people?'
    ),
    h(
      'button',
      { type: 'button', onClick: () => finder.value?.close() },
      'Close the search'
    ),
    h('output', { 'aria-label': 'Places' }, found.value)
  ]
})

const kitchen = ['Oven', 'Sink', 'Fridge', 'Shelf'].map((id) => ({
  id,
  label: id
}))

const pinTheme: RenderThemeInput = {
  pin: { position: 'top-right', color: '#b45309' }
}

const pipe = createDoubleEdgeVisual()
const visuals = { edge: () => pipe }

// Dragging pins a node. New nodes land next to their neighbor.
const PinnedGraph = defineComponent(() => {
  const pinned = shallowRef<readonly GraphId[]>(['Oven'])
  const lamps = shallowRef(0)
  const graph = computed(() => {
    const added = Array.from({ length: lamps.value }, (_, index) => ({
      id: `Lamp ${index + 1}`,
      label: `Lamp ${index + 1}`
    }))
    return {
      nodes: [...kitchen, ...added],
      edges: [
        ...['Sink', 'Fridge', 'Shelf'].map((target) => ({
          id: `Oven to ${target}`,
          source: 'Oven',
          target
        })),
        ...added.map(({ id }) => ({
          id: `to ${id}`,
          source: 'Oven',
          target: id
        }))
      ]
    }
  })
  return () => [
    h('h2', 'Pin nodes and make room'),
    h(Graph, {
      graph: graph.value,
      // An edge to a missing node does not keep the rest from the screen.
      invalidEdges: 'skip',
      onEdgesSkipped: (edges) => console.warn('Left out', edges),
      graphUpdatePolicy: 'preserve',
      makeRoom: true,
      // With more than 200 items, people see groups of them first.
      overview: true,
      pinOnDrag: true,
      rerouteOnDrag: true,
      // In a template: v-model:pinned-node-ids="pinned"
      pinnedNodeIds: pinned.value,
      'onUpdate:pinnedNodeIds': (ids: readonly GraphId[]) => {
        pinned.value = ids
      },
      theme: pinTheme,
      labels: { mode: 'all' },
      visuals,
      ariaLabel: 'Kitchen plan',
      class: 'graph',
      style: 'height: 26rem'
    }),
    h('button', { type: 'button', onClick: () => lamps.value++ }, 'Add a lamp'),
    h(
      'button',
      { type: 'button', onClick: () => (pinned.value = []) },
      'Unpin all'
    ),
    h(
      'output',
      { 'aria-label': 'Pinned nodes' },
      pinned.value.join(', ') || 'None'
    )
  ]
})

/** Every team has six people. Four of them come first, the others later. */
const growingTeam = { nodes: [{ id: 'team', label: 'Team' }], edges: [] }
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
const expandTexts: GraphExpandTexts = { show: 'Show the people' }
const openMenu = (target: GraphMenuTarget, engine: GraphEngine) =>
  getExpandMenuItems(engine, target)

const NeighborGraph = defineComponent(() => {
  const expand = shallowRef<GraphExpandExpose | null>(null)
  const opened = shallowRef('None')
  return () => [
    h('h2', 'Open the neighbors of a node'),
    h(
      Graph,
      {
        graph: growingTeam,
        ariaLabel: 'Growing team',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphExpand, {
          ref: expand,
          load: loadPeople,
          neighborCount: ({ id }: GraphNode) => (id === 'team' ? 6 : 0),
          pageSize: 4,
          buttons: 'all',
          labels: expandTexts,
          onOpenedChange: (ids: readonly GraphId[]) =>
            (opened.value = ids.join(', ') || 'None')
        }),
        h(GraphContextMenu, { items: openMenu })
      ]
    ),
    h(
      'button',
      { type: 'button', onClick: () => expand.value?.open('team') },
      'Show people'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          expand.value?.getOpened().forEach((id) => expand.value?.close(id))
      },
      'Hide people'
    ),
    h('output', { 'aria-label': 'Opened nodes' }, opened.value)
  ]
})

/** Three edges that share one line until someone opens it. */
const payments = {
  nodes: [
    { id: 'ada', label: 'Ada' },
    { id: 'ben', label: 'Ben' }
  ],
  edges: [1, 2, 3].map((id) => ({
    id: `pay-${id}`,
    source: 'ada',
    target: 'ben'
  }))
}
const describePayments = ({ id, isOpen }: GraphMergedEdge) => ({
  line: id,
  open: isOpen
})
const mergeMenu = (target: GraphMenuTarget, engine: GraphEngine) => [
  ...getMergeMenuItems(engine, target),
  ...getSelectMenuItems(engine, target),
  ...getDownloadMenuItems(engine, target, { fileName: 'payments' })
]

const PaymentGraph = defineComponent(() => {
  const lines = shallowRef<GraphMergedEdgesExpose | null>(null)
  const opened = shallowRef(0)
  return () => [
    h('h2', 'Several edges as one line'),
    h(
      Graph,
      {
        graph: payments,
        ariaLabel: 'Payments between accounts',
        class: 'graph',
        style: 'height: 26rem'
      },
      () => [
        h(GraphMergedEdges, {
          ref: lines,
          label: ({ edges }) => `${edges.length} payments`,
          data: describePayments,
          onOpenedChange: (ids: readonly GraphId[]) =>
            (opened.value = ids.length)
        }),
        h(GraphContextMenu, { items: mergeMenu })
      ]
    ),
    h(
      'button',
      { type: 'button', onClick: () => lines.value?.open('pay-1') },
      'Show each payment'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          lines.value?.getOpened().forEach((id) => lines.value?.close(id))
      },
      'Merge payments'
    ),
    h('output', { 'aria-label': 'Opened lines' }, String(opened.value))
  ]
})

createApp(() => [
  h('h1', 'Groups, controls and trees in Vue'),
  h(ServiceMap),
  h(OrgChart),
  h(FixedChart),
  h(TimelineGraph),
  h(LegendGraph),
  h(PeriodGraph),
  h(ExploreGraph),
  h(MachineGraph),
  h(HallGraph),
  h(PopoverGraph),
  h(ToolbarGraph),
  h(EdgeGraph),
  h(PathGraph),
  h(ChangesGraph),
  h(NotesGraph),
  h(LayoutsGraph),
  h(ViewsGraph),
  h(QuestionGraph),
  h(PatternGraph),
  h(PinnedGraph),
  h(ClickableTeam),
  h(NeighborGraph),
  h(PaymentGraph)
]).mount('#app')
