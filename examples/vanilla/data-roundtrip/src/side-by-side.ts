import {
  parseRawGraphJson,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'

import { observeDemoFit } from '../../../shared/demo-fit.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import { addServiceMarks, networkTheme } from '../../../shared/quick-start.js'

const shop: RawGraph = {
  nodes: [
    { id: 'web', label: 'Web', position: { x: 0, y: -200 } },
    { id: 'api', label: 'API', position: { x: 0, y: -70 } },
    { id: 'orders', label: 'Orders', position: { x: -150, y: 60 } },
    { id: 'payments', label: 'Payments', position: { x: 150, y: 60 } },
    { id: 'database', label: 'Database', position: { x: 0, y: 190 } }
  ],
  edges: [
    ['web', 'api'],
    ['api', 'orders'],
    ['api', 'payments'],
    ['orders', 'database'],
    ['payments', 'database']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}

/** One line per record, so a person can find and change it. */
function writeText(graph: RawGraph): string {
  const line = (record: object) =>
    '    ' +
    JSON.stringify(record)
      .replace(/([:,{])(?=["{\dt-])/g, '$1 ')
      .replace(/}/g, ' }')
  const nodes = graph.nodes.map(({ id, label, position }) =>
    line({
      id,
      label,
      position: position && {
        x: Math.round(position.x),
        y: Math.round(position.y)
      }
    })
  )
  const edges = (graph.edges ?? []).map(({ source, target, directed }) =>
    line({ source, target, directed })
  )
  return `{
  "nodes": [
${nodes.join(',\n')}
  ],
  "edges": [
${edges.join(',\n')}
  ]
}`
}

/** Dragging writes the text. Typing reads it back into the graph. */
export function showGraphBesideText(
  surface: HTMLElement,
  editor: HTMLTextAreaElement,
  status: HTMLElement
): void {
  const renderer = new DemoShellRenderer()
  addServiceMarks(renderer)
  const engine = createGraphEngine({
    graph: shop,
    renderer,
    theme: networkTheme
  })
  engine.mount(surface)
  const count = () => {
    const { nodes, edges } = engine.snapshot()
    status.textContent = `${nodes.length} nodes and ${edges.length} connections.`
  }
  const save = () => {
    editor.value = writeText(snapshotToRawGraph(engine.store.snapshot()))
  }
  const stopFit = observeDemoFit(
    surface,
    engine,
    () => engine.store.getBounds(),
    { padding: 32, extent: 'rendered' }
  )
  const detachInput = attachGraphInput(surface, engine, renderer, {
    onDragEnd({ nodeId }) {
      stopFit()
      save()
      const name = engine.store.getNode(nodeId)?.label ?? String(nodeId)
      status.textContent = `Saved the new position of ${name}.`
    }
  })
  editor.addEventListener('input', () => {
    try {
      const graph = parseRawGraphJson(editor.value)
      engine.loadGraph({
        ...graph,
        // A record without a position starts in the middle.
        nodes: graph.nodes.map((node) => ({
          ...node,
          position: node.position ?? { x: 0, y: 60 }
        }))
      })
      delete status.dataset.state
      count()
    } catch {
      status.dataset.state = 'error'
      status.textContent =
        'The text is not complete yet. The graph keeps its last version.'
    }
  })
  save()
  count()
  surface.dataset.ready = 'true'
  window.addEventListener(
    'pagehide',
    () => {
      stopFit()
      detachInput()
      engine.destroy()
    },
    { once: true }
  )
}
