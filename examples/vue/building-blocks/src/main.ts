import { createApp, defineComponent, h, shallowRef } from 'vue'
import type { GraphId, GraphNode } from '@graphspotlight/core'
import { createTreeLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphMinimap,
  GraphPanel,
  GraphTimeline,
  useGraphView,
  type GraphExpose,
  type GraphPanelPosition,
  type GraphTimelineExpose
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
        h(GraphPanel, null, () => h(CenterButton)),
        h(GraphControls),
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

createApp(() => [
  h('h1', 'Groups, controls and trees in Vue'),
  h(ServiceMap),
  h(OrgChart),
  h(FixedChart),
  h(TimelineGraph)
]).mount('#app')
