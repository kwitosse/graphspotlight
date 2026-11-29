import { createGraphStore } from '@graphspotlight/core'
import { createClusteredGraph, createGraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphspotlight/renderer'

import { observeDemoFit } from '../../../shared/demo-fit'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'

interface ServiceNodeData {
  readonly domain: 'ingest' | 'model' | 'ops' | 'external'
}

const container = document.querySelector<HTMLDivElement>('#graph')
const status = document.querySelector<HTMLOutputElement>('#status')
const compare = document.querySelector<HTMLButtonElement>('#compare')!
const compareHelp =
  document.querySelector<HTMLParagraphElement>('#compare-help')!

if (container === null || status === null) {
  throw new Error('Missing clustering example elements.')
}

void main()

async function main(): Promise<void> {
  const source = createGraphStore<ServiceNodeData>({
    nodes: [
      { id: 'api', label: 'API', data: { domain: 'ingest' } },
      { id: 'queue', label: 'Queue', data: { domain: 'ingest' } },
      { id: 'features', label: 'Features', data: { domain: 'model' } },
      { id: 'ranker', label: 'Ranker', data: { domain: 'model' } },
      { id: 'worker', label: 'Worker', data: { domain: 'ops' } },
      { id: 'monitor', label: 'Monitor', data: { domain: 'ops' } },
      { id: 'partner', label: 'Partner', data: { domain: 'external' } }
    ],
    edges: [
      { id: 'api-queue', source: 'api', target: 'queue' },
      { id: 'queue-features', source: 'queue', target: 'features' },
      { id: 'api-features', source: 'api', target: 'features' },
      { id: 'features-ranker', source: 'features', target: 'ranker' },
      { id: 'ranker-worker', source: 'ranker', target: 'worker' },
      { id: 'worker-monitor', source: 'worker', target: 'monitor' },
      { id: 'partner-api', source: 'partner', target: 'api' }
    ]
  })
  const clusteredGraph = createClusteredGraph(source.snapshot(), {
    getClusterId: (node) =>
      node.data?.domain === 'external' ? null : node.data?.domain,
    clusterNodeLabel: (cluster) =>
      `${String(cluster.id)} (${cluster.nodes.length})`,
    clusterNodeAttributes: (cluster) => ({
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill: clusterFill(String(cluster.id)),
        radius: 26 + cluster.nodes.length * 4,
        stroke: '#1f2937',
        strokeWidth: 2,
        label: { fontWeight: '700' }
      }
    }),
    clusterEdgeLabel: (group) =>
      group.edges.length > 1 ? `${group.edges.length} links` : undefined,
    clusterEdgeAttributes: (group) => ({
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        stroke: group.edges.length > 1 ? '#334155' : '#64748b',
        strokeWidth: 1 + group.edges.length,
        curved: group.edges.length > 1
      }
    })
  })
  const renderer = new DemoShellRenderer()
  const engine = createGraphEngine({
    graph: clusteredGraph,
    renderer,
    layout: createCircularLayout({ radius: 150, startAngle: -Math.PI / 2 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { fill: '#94a3b8', stroke: '#0f172a', radius: 22 },
      edge: { stroke: '#64748b', strokeWidth: 2, arrow: { end: true } },
      label: { fill: '#111827', fontSize: 13 }
    }
  })

  engine.mount(container)
  await engine.runLayout()
  const sceneBounds = () => {
    const bounds = engine.store.getBounds()
    if (!bounds) return null
    return {
      minX: bounds.minX - 57,
      minY: bounds.minY - 57,
      maxX: bounds.maxX + 57,
      maxY: bounds.maxY + 57
    }
  }
  const stopFit = observeDemoFit(container, engine, sceneBounds)
  function describe(expanded: boolean) {
    status!.textContent = expanded
      ? '7 original services. Both links from ingest to model are visible.'
      : '3 clusters and Partner. The thicker ingest-to-model edge represents 2 original links.'
  }
  let expanded = false
  compare.addEventListener('click', async () => {
    if (compare.getAttribute('aria-disabled') === 'true') return
    compare.setAttribute('aria-disabled', 'true')
    compareHelp.textContent =
      'Comparison is unavailable while the current layout is running.'
    expanded = !expanded
    try {
      const snapshot = source.snapshot()
      engine.loadGraph(
        expanded
          ? {
              nodes: snapshot.nodes.map((node) => ({
                id: node.id,
                label: node.label,
                attributes: {
                  [GRAPHORA_STYLE_ATTRIBUTE]: {
                    fill: clusterFill(node.data!.domain)
                  }
                }
              })),
              edges: snapshot.edges
            }
          : clusteredGraph
      )
      await engine.runLayout()
      const scene = sceneBounds()
      if (scene) engine.zoomToRectangle(scene, { padding: 16 })
      compare.setAttribute('aria-pressed', String(expanded))
      compare.textContent = expanded ? 'Show clusters' : 'Show all services'
      describe(expanded)
    } finally {
      compare.removeAttribute('aria-disabled')
      compareHelp.textContent = ''
    }
  })
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return
    stopFit()
    engine.destroy()
  })
  describe(false)
}

function clusterFill(clusterId: string): string {
  switch (clusterId) {
    case 'ingest':
      return '#14b8a6'
    case 'model':
      return '#8b5cf6'
    case 'ops':
      return '#f59e0b'
    default:
      return '#64748b'
  }
}
