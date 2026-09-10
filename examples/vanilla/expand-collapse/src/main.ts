import { createGraphStore } from '@graphora/core'
import {
  createCollapseState,
  createCollapsedGraph,
  createGraphEngine,
  createGraphPositionMemory,
  toggleCollapsedGroup,
  type CollapseState
} from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphora/renderer'

import './style.css'

interface ProductNodeData {
  readonly area?: 'backend' | 'frontend'
}

const container = document.querySelector<HTMLDivElement>('#graph')
const status = document.querySelector<HTMLSpanElement>('#status')
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-group]')

if (container === null || status === null) {
  throw new Error('Missing expand/collapse example elements.')
}

const source = createGraphStore<ProductNodeData>({
  nodes: [
    { id: 'gateway', label: 'Gateway', data: { area: 'backend' } },
    { id: 'jobs', label: 'Jobs', data: { area: 'backend' } },
    { id: 'cache', label: 'Cache', data: { area: 'backend' } },
    { id: 'app', label: 'App', data: { area: 'frontend' } },
    { id: 'panel', label: 'Panel', data: { area: 'frontend' } },
    { id: 'docs', label: 'Docs' }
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
let collapseState: CollapseState = createCollapseState({
  collapsedGroupIds: ['backend']
})
const positionMemory = createGraphPositionMemory()

void main()

async function main(): Promise<void> {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: visibleGraph(),
    renderer,
    layout: createCircularLayout({ radius: 155, startAngle: -Math.PI / 2 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f7faf8',
      node: { fill: '#94a3b8', stroke: '#0f172a', radius: 22 },
      edge: { stroke: '#64748b', strokeWidth: 2, arrow: { end: true } },
      label: { fill: '#111827', fontSize: 13 }
    }
  })

  engine.mount(container)
  await layoutAndReport(engine)

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const groupId = button.dataset.group

      if (groupId === undefined) {
        return
      }

      collapseState = toggleCollapsedGroup(collapseState, groupId)
      positionMemory.capture(engine.snapshot())
      engine.loadGraph(positionMemory.prepare(visibleGraph()))
      report(engine)
    })
  }
}

function visibleGraph(): ReturnType<
  typeof createCollapsedGraph<ProductNodeData>
> {
  return createCollapsedGraph(source.snapshot(), {
    state: collapseState,
    getGroupId: (node) => node.data?.area,
    groupNodeLabel: (group) => `${String(group.id)} group`,
    groupNodeAttributes: (group) => ({
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill: group.id === 'backend' ? '#0ea5e9' : '#22c55e',
        radius: 24 + group.nodes.length * 3,
        stroke: '#1f2937',
        strokeWidth: 2,
        label: { fontWeight: '700' }
      }
    }),
    groupEdgeLabel: (group) =>
      group.edges.length > 1 ? `${group.edges.length} links` : undefined,
    groupEdgeAttributes: (group) => ({
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        stroke: group.edges.length > 1 ? '#334155' : '#64748b',
        strokeWidth: 1 + group.edges.length,
        curved: group.edges.length > 1
      }
    })
  })
}

async function layoutAndReport(
  engine: ReturnType<typeof createGraphEngine<ProductNodeData>>
): Promise<void> {
  await engine.runLayout({ fitToView: { padding: 64 } })
  positionMemory.capture(engine.snapshot())
  report(engine)
}

function report(
  engine: ReturnType<typeof createGraphEngine<ProductNodeData>>
): void {
  const visible = engine.snapshot()
  status.textContent = `${source.snapshot().nodes.length} source nodes -> ${visible.nodes.length} visible nodes · positions preserved`
  container.dataset.positions = JSON.stringify(
    Object.fromEntries(visible.nodes.map((node) => [node.key, node.position]))
  )
}
