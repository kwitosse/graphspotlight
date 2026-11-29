import {
  compareGraphSnapshots,
  createGraphStore,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  createGraphExploration
} from '@graphspotlight/interactions'
import { createViewport } from '@graphspotlight/renderer'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const oldGraph: RawGraph = {
  nodes: [
    { id: 'api', label: 'API', position: { x: -120, y: -65 } },
    { id: 'worker', label: 'Worker', position: { x: 100, y: -65 } },
    { id: 'archive', label: 'Archive', position: { x: 100, y: 80 } },
    { id: 'monitor', label: 'Monitor', position: { x: -120, y: 65 } }
  ],
  edges: [
    { id: 'jobs', source: 'api', target: 'worker', label: 'jobs' },
    { id: 'storage', source: 'worker', target: 'archive', label: 'storage' }
  ]
}
const newGraph: RawGraph = {
  nodes: [
    { id: 'api', label: 'API', position: { x: -120, y: -65 } },
    { id: 'worker', label: 'Workers', position: { x: 100, y: -65 } },
    { id: 'cache', label: 'Cache', position: { x: 100, y: 80 } },
    { id: 'monitor', label: 'Monitor', position: { x: -100, y: 95 } }
  ],
  edges: [
    { id: 'jobs', source: 'api', target: 'worker', label: 'jobs' },
    { id: 'storage', source: 'worker', target: 'cache', label: 'storage' },
    { id: 'health', source: 'monitor', target: 'api', label: 'health' }
  ]
}
// Retained source snapshots are compared before any presentation policy is applied.
const before = createGraphStore(oldGraph).snapshot(),
  after = createGraphStore(newGraph).snapshot()
let report = compareGraphSnapshots(before, after)
const colors = {
  added: '#15803d',
  removed: '#b91c1c',
  changed: '#b45309',
  unchanged: '#64748b'
}
function mount(side: 'before' | 'after') {
  const element = document.querySelector<HTMLElement>(
    side === 'before' ? '#graph' : '#after'
  )!
  const renderer = new DemoShellRenderer()
  const engine = createGraphEngine({
    graph: snapshotToRawGraph(side === 'before' ? before : after),
    renderer,
    viewport: createViewport({
      width: element.clientWidth,
      height: element.clientHeight,
      center: { x: 0, y: 10 },
      zoom: Math.min(1, element.clientWidth / 420)
    }),
    theme: {
      node: { radius: 24 },
      label: { fontSize: 12 },
      edge: { strokeWidth: 2 }
    },
    styleRules: {
      nodes: [
        {
          id: 'revision-nodes',
          appearance: (node) => {
            const change = report.nodes.find(
              (record) => String(record.id) === node.key
            )!
            return {
              node: {
                fill:
                  change.positionChanged && change.status === 'unchanged'
                    ? '#2563eb'
                    : colors[change.status]
              }
            }
          }
        }
      ],
      edges: [
        {
          id: 'revision-edges',
          appearance: (edge) => ({
            edge: {
              stroke:
                colors[
                  report.edges.find((record) => String(record.id) === edge.key)!
                    .status
                ]
            }
          })
        }
      ]
    }
  })
  engine.mount(element)
  const exploration = createGraphExploration(engine)
  const detach = attachGraphInput(element, engine, renderer)
  return {
    engine,
    exploration,
    dispose() {
      detach()
      exploration.destroy()
      engine.destroy()
    }
  }
}
const left = mount('before'),
  right = mount('after')
const changes = document.querySelector<HTMLUListElement>('#changes')!
function refresh() {
  changes.replaceChildren()
  const includeUnchanged =
    document.querySelector<HTMLInputElement>('#unchanged')!.checked
  for (const [kind, records] of [
    ['node', report.nodes],
    ['edge', report.edges]
  ] as const) {
    for (const record of records) {
      const moved = 'positionChanged' in record && record.positionChanged
      if (record.status === 'unchanged' && !moved && !includeUnchanged) continue
      const item = document.createElement('li'),
        button = document.createElement('button')
      item.dataset.kind = kind
      item.dataset.id = String(record.id)
      item.dataset.status = record.status
      const label =
        record.after?.label ?? record.before?.label ?? String(record.id)
      button.textContent = `${kind} ${label}: ${record.status}${record.fields.length ? ` (${record.fields.join(', ')})` : ''}${moved ? '; position changed' : ''}`
      button.addEventListener('click', () => {
        const target =
          kind === 'node'
            ? { type: 'node' as const, nodeId: record.id }
            : { type: 'edge' as const, edgeId: record.id }
        if (record.before) {
          left.exploration.focus(target)
          left.exploration.select(target)
        }
        if (record.after) {
          right.exploration.focus(target)
          right.exploration.select(target)
        }
        document.querySelector<HTMLOutputElement>('#focused')!.value =
          `${kind} ${label}: ${record.before ? 'before' : ''}${record.before && record.after ? ' and ' : ''}${record.after ? 'after' : ''}`
        document.body.dataset.focus = JSON.stringify([
          left.engine.getInteractionState(),
          right.engine.getInteractionState()
        ])
      })
      item.append(button)
      changes.append(item)
    }
  }
  document.querySelector<HTMLOutputElement>('#summary')!.value =
    `${report.nodeIds.added.length} added, ${report.nodeIds.removed.length} removed, ${report.nodeIds.changed.length} changed nodes; ${report.movedNodeIds.length} moved. ${report.edgeIds.added.length} added, ${report.edgeIds.removed.length} removed, ${report.edgeIds.changed.length} changed edges.`
  document.body.dataset.versions = JSON.stringify([
    left.engine.snapshot().version,
    right.engine.snapshot().version
  ])
}
document.querySelector('#unchanged')!.addEventListener('change', refresh)
document.querySelector('#compare')!.addEventListener('click', () => {
  report = compareGraphSnapshots(before, after)
  refresh()
})
window.addEventListener(
  'pagehide',
  () => {
    left.dispose()
    right.dispose()
  },
  { once: true }
)
refresh()
