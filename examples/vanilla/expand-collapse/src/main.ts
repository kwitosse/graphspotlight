import { createGraphStore } from '@graphspotlight/core'
import {
  createCollapseState,
  createCollapsedGraph,
  createGraphEngine,
  isGroupCollapsed,
  toggleCollapsedGroup
} from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  worldToScreen
} from '@graphspotlight/renderer'
import { observeDemoFit } from '../../../shared/demo-fit'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import '../../../shared/plain-frame.css'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-group]')
// The Storybook frame is wide, so the same services spread out there.
const wide =
  document.documentElement.dataset.storybookEmbed !== undefined &&
  window.innerWidth > 640
const at = (x: number, y: number) =>
  wide ? { x: x * 2.4, y: y * 0.85 } : { x, y }
const names = { backend: 'Backend', frontend: 'Frontend' } as const
type Group = keyof typeof names

const source = createGraphStore<{ area?: Group }>({
  nodes: [
    {
      id: 'gateway',
      label: 'Gateway',
      position: at(-75, -113),
      data: { area: 'backend' }
    },
    {
      id: 'jobs',
      label: 'Jobs',
      position: at(75, -113),
      data: { area: 'backend' }
    },
    {
      id: 'cache',
      label: 'Cache',
      position: at(0, -26),
      data: { area: 'backend' }
    },
    {
      id: 'app',
      label: 'App',
      position: at(-75, 74),
      data: { area: 'frontend' }
    },
    {
      id: 'panel',
      label: 'Panel',
      position: at(75, 74),
      data: { area: 'frontend' }
    },
    { id: 'docs', label: 'Docs', position: at(75, 161) }
  ],
  edges: [
    { id: 'gateway-jobs', source: 'gateway', target: 'jobs' },
    { id: 'jobs-cache', source: 'jobs', target: 'cache' },
    { id: 'gateway-app', source: 'gateway', target: 'app' },
    { id: 'cache-panel', source: 'cache', target: 'panel' },
    { id: 'app-panel', source: 'app', target: 'panel' },
    { id: 'panel-docs', source: 'panel', target: 'docs' }
  ]
})
let collapseState = createCollapseState({ collapsedGroupIds: ['backend'] })
const renderer = new DemoShellRenderer()
const engine = createGraphEngine({
  graph: visibleGraph(),
  renderer,
  theme: {
    backgroundColor: '#f7faf8',
    node: { fill: '#a5b9c8', stroke: '#344753', radius: 16 },
    edge: { stroke: '#526773', strokeWidth: 2, arrow: { end: true } },
    label: {
      fill: '#132824',
      fontSize: 14,
      fontWeight: '600',
      backgroundFill: '#f7faf8',
      backgroundPadding: 2
    }
  }
})

engine.mount(container)
const stopFit = observeDemoFit(
  container,
  engine,
  () => ({
    minX: wide ? -230 : -117,
    maxX: wide ? 230 : 117,
    minY: wide ? -135 : -156,
    maxY: wide ? 185 : 204
  }),
  { afterFit: reportPositions }
)
container.addEventListener('click', (event) => {
  if (!(event.target instanceof HTMLCanvasElement)) return
  const box = event.target.getBoundingClientRect()
  const pick = renderer.pick({
    x: event.clientX - box.left,
    y: event.clientY - box.top
  })
  if (pick?.type !== 'node') return
  if (pick.nodeId === 'group:backend') toggle('backend')
  if (pick.nodeId === 'group:frontend') toggle('frontend')
})
for (const button of buttons) {
  button.addEventListener('click', () => toggle(button.dataset.group as Group))
}
report()
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  stopFit()
  engine.destroy()
})

function visibleGraph() {
  const graph = createCollapsedGraph(source.snapshot(), {
    state: collapseState,
    getGroupId: (node) => node.data?.area,
    groupNodeId: (group) => `group:${group.id}`,
    groupNodeLabel: (group) =>
      `+ ${names[group.id as Group]} (${group.nodes.length})`,
    groupNodeAttributes: (group) => ({
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill: group.id === 'backend' ? '#25a58e' : '#75a5e1',
        radius: 27,
        stroke: '#24464a',
        strokeWidth: 2
      }
    }),
    groupEdgeLabel: (group) =>
      group.edges.length > 1 ? `${group.edges.length} links` : undefined
  })
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      node.data?.area
        ? {
            ...node,
            attributes: {
              ...node.attributes,
              [GRAPHORA_STYLE_ATTRIBUTE]: {
                fill: node.data.area === 'backend' ? '#25a58e' : '#75a5e1'
              }
            }
          }
        : node
    )
  }
}

function toggle(group: Group): void {
  collapseState = toggleCollapsedGroup(collapseState, group)
  engine.loadGraph(visibleGraph())
  report()
}

function reportPositions(): void {
  const nodes = engine.snapshot().nodes
  const viewport = engine.getViewport()
  container.dataset.positions = JSON.stringify(
    Object.fromEntries(nodes.map((node) => [node.key, node.position]))
  )
  container.dataset.screen = JSON.stringify(
    Object.fromEntries(
      nodes.flatMap((node) =>
        node.position
          ? [[node.key, worldToScreen(viewport, node.position)]]
          : []
      )
    )
  )
}

function report(): void {
  for (const button of buttons) {
    button.setAttribute(
      'aria-expanded',
      String(!isGroupCollapsed(collapseState, button.dataset.group!))
    )
  }
  const backend = isGroupCollapsed(collapseState, 'backend')
    ? 'Backend is collapsed'
    : 'Backend shows Gateway, Jobs and Cache'
  const frontend = isGroupCollapsed(collapseState, 'frontend')
    ? 'Frontend is collapsed'
    : 'Frontend shows App and Panel'
  status.textContent = `${backend}. ${frontend}.`
  reportPositions()
}
