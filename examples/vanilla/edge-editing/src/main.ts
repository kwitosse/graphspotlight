import {
  serializeRawGraph,
  snapshotToRawGraph,
  type GraphAttributeValue,
  type GraphId,
  type RawGraph
} from '@graphspotlight/core'
import {
  createEdgeEditing,
  createPortAnchorResolver,
  createPortModel,
  attachNodePalette,
  bindHistoryKeys,
  createDiagramTools,
  type DiagramToolHandle,
  copySubgraph,
  planPasteSubgraph,
  snapToGrid,
  type SubgraphClipboard,
  createEditHistory,
  type EdgeEditingState,
  type EditHistoryResult,
  type EditTransaction,
  type EndpointHandle,
  type PortHandle
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createViewport, worldToScreen } from '@graphspotlight/renderer'
import { observeDemoFit } from '../../../shared/demo-fit.js'
import { DemoShellRenderer, demoPaint } from '../../../shared/demo-shell.js'
import '../../../shared/plain-frame.css'
import './style.css'

// Ports are ordinary node attributes, so they survive JSON round trips.
const routerPorts: GraphAttributeValue = [
  { id: 'wan', side: 'left', direction: 'in', label: 'WAN', maxConnections: 1 },
  { id: 'lan1', side: 'right', offset: 0.25, direction: 'out', label: 'LAN 1' },
  { id: 'lan2', side: 'right', offset: 0.75, direction: 'out', label: 'LAN 2' },
  { id: 'mgmt', side: 'bottom', direction: 'both', label: 'Management' }
]
const devicePorts: GraphAttributeValue = [
  { id: 'in', side: 'left', direction: 'in', label: 'Uplink' },
  { id: 'out', side: 'right', direction: 'out', label: 'Downlink' },
  { id: 'mgmt', side: 'bottom', direction: 'both', label: 'Management' }
]

function initialGraph(): RawGraph {
  return {
    nodes: [
      {
        id: 'isp',
        label: 'ISP',
        position: { x: -260, y: 0 },
        attributes: {
          ports: [
            { id: 'out', side: 'right', direction: 'out', label: 'Uplink' }
          ]
        }
      },
      {
        id: 'router',
        label: 'Router',
        position: { x: -60, y: 0 },
        attributes: { ports: routerPorts }
      },
      {
        id: 'switch',
        label: 'Switch',
        position: { x: 160, y: -90 },
        attributes: { ports: devicePorts }
      },
      {
        id: 'firewall',
        label: 'Firewall',
        position: { x: 160, y: 90 },
        attributes: { ports: devicePorts }
      },
      {
        id: 'server',
        label: 'Server',
        position: { x: 360, y: 0 },
        attributes: {
          ports: [
            {
              id: 'in',
              side: 'left',
              direction: 'in',
              label: 'Uplink',
              maxConnections: 1
            }
          ]
        }
      },
      { id: 'monitor', label: 'Monitor', position: { x: -60, y: 170 } }
    ],
    edges: [
      {
        id: 'isp-router',
        source: 'isp',
        target: 'router',
        directed: true,
        attributes: { sourcePort: 'out', targetPort: 'wan' }
      },
      {
        id: 'router-switch',
        source: 'router',
        target: 'switch',
        directed: true,
        attributes: { sourcePort: 'lan1', targetPort: 'in' }
      },
      {
        id: 'router-firewall',
        source: 'router',
        target: 'firewall',
        directed: true,
        attributes: { sourcePort: 'lan2', targetPort: 'in' }
      },
      {
        id: 'switch-server',
        source: 'switch',
        target: 'server',
        directed: true,
        attributes: { sourcePort: 'out', targetPort: 'in' }
      },
      {
        id: 'monitor-router',
        source: 'monitor',
        target: 'router',
        directed: true,
        attributes: { targetPort: 'mgmt' }
      }
    ]
  }
}

const host = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const modeButton = document.querySelector<HTMLButtonElement>('#mode')!
const edgeList = document.querySelector<HTMLUListElement>('#edges')!
const deleteButton = document.querySelector<HTMLButtonElement>('#delete')!
const json = document.querySelector<HTMLPreElement>('#json')!
const inStorybook = Boolean(document.documentElement.dataset.storybookEmbed)
const isNarrow = host.clientWidth < 500
const namesInside = inStorybook && !isNarrow
const ports = createPortModel()
const renderer = new DemoShellRenderer()
const engine = createGraphEngine({
  renderer,
  graph: initialGraph(),
  // Port anchors are part of the viewer too: edges stay on their ports with
  // edit mode off.
  edgeAnchors: createPortAnchorResolver(ports),
  viewport: createViewport({
    width: host.clientWidth,
    height: host.clientHeight,
    center: { x: 50, y: 40 },
    zoom: Math.min(1, host.clientWidth / 760)
  }),
  theme: {
    backgroundColor: '#ffffff',
    node: { shape: 'square', radius: 30, fill: '#e0e7ff', stroke: '#1e3a8a' },
    edge: { stroke: '#334155', strokeWidth: 2 },
    label: { visible: !namesInside }
  }
})
engine.mount(host)
// One undo step per committed edit and per node drag.
const history = createEditHistory(engine.store)
const GRID = 20
// A 44 CSS pixel target for fingers; mouse and pen keep the precise default.
const TOUCH_HIT_RADIUS = 22
const snapInput = document.querySelector<HTMLInputElement>('#snap')!
let dragStep: EditTransaction | null = null
const detachInput = attachGraphInput(host, engine, renderer, {
  onDragStart({ nodeId }) {
    dragStep?.end()
    // Dropping also snaps the selected nodes to the grid.
    const { selectedNodeIds } = engine.getInteractionState()
    dragStep = history.begin('Move node', {
      nodeIds: [nodeId, ...selectedNodeIds]
    })
  },
  onDragEnd(event) {
    // Snapping happens on drop, inside the same undo step as the drag.
    if (snapInput.checked && event.cancelReason === undefined) {
      const ids = new Set([
        event.nodeId,
        ...engine.getInteractionState().selectedNodeIds
      ])
      for (const id of ids) {
        const position = engine.store.getNode(id)?.position
        if (position)
          engine.store.updateNodePosition(id, snapToGrid(position, GRID))
      }
    }
    dragStep?.end()
    dragStep = null
  },
  onDragLifecycle({ phase }) {
    // New graph data stops a drag without calling onDragEnd.
    if (phase !== 'cancelled') return
    dragStep?.end()
    dragStep = null
  }
})

const describeEnd = (node: unknown, port: unknown) =>
  typeof port === 'string' ? `${String(node)}.${port}` : String(node)
const describeMove = (id: GraphId) => {
  const edge = engine.store.getEdge(id)!
  const name = (node: GraphId) => engine.store.getNode(node)?.label ?? node
  return `${name(edge.source)} is now connected to ${name(edge.target)}.`
}
const edgeButtons = new Map<string, HTMLButtonElement>()
function syncEdgeSelection() {
  const selected = new Set(
    engine.getInteractionState().selectedEdgeIds.map(String)
  )
  for (const [id, button] of edgeButtons)
    button.setAttribute('aria-pressed', String(selected.has(id)))
  deleteButton.disabled = !handle.enabled || selected.size === 0
}
function renderEdges() {
  const edges = engine.store.getEdges()
  const current = new Set(edges.map((edge) => String(edge.id)))
  for (const [id, button] of edgeButtons)
    if (!current.has(id)) {
      button.parentElement!.remove()
      edgeButtons.delete(id)
    }
  // Buttons keep their identity, so a graph change does not drop focus.
  for (const edge of edges) {
    const id = String(edge.id)
    let button = edgeButtons.get(id)
    if (!button) {
      button = document.createElement('button')
      button.type = 'button'
      button.addEventListener('click', () => {
        const selected = engine.getInteractionState().selectedEdgeIds
        engine.setInteractionState({
          ...engine.getInteractionState(),
          selectedNodeIds: [],
          selectedEdgeIds: selected.includes(edge.id) ? [] : [edge.id]
        })
        engine.render()
      })
      const item = document.createElement('li')
      item.dataset.edgeId = id
      item.append(button)
      edgeList.append(item)
      edgeButtons.set(id, button)
    }
    const ends = ports.getEdgePorts(edge)
    const text = `${id}: ${describeEnd(edge.source, ends.source)} → ${describeEnd(edge.target, ends.target)}`
    if (button.textContent !== text) button.textContent = text
  }
  syncEdgeSelection()
}

let lastState: EdgeEditingState = { status: 'idle' }
const editing = createEdgeEditing({
  renderer,
  container: host,
  ports,
  history,
  gestures: { createFromNode: (_node, event) => event.shiftKey },
  touchHitRadius: TOUCH_HIT_RADIUS,
  onStateChange(state) {
    lastState = state
    if (state.status === 'dragging')
      status.value =
        state.validation === null
          ? 'Drag to a port.'
          : state.validation.ok
            ? inStorybook
              ? 'Release to connect here.'
              : `Release to connect to ${describeEnd(state.target?.nodeId, state.target?.portId)}.`
            : `Not allowed: ${state.validation.message}`
  },
  onEdit(event) {
    status.value =
      event.kind === 'delete'
        ? `Deleted ${event.plan.edgeIds.map(String).join(', ')}.`
        : event.kind === 'create'
          ? `Created ${event.result.affectedEdgeIds.map(String).join(', ')}.`
          : inStorybook
            ? describeMove(event.plan.edgeIds[0]!)
            : `Reconnected ${event.plan.edgeIds.map(String).join(', ')}.`
  },
  onCancel(event) {
    status.value =
      event.reason === 'escape'
        ? 'Drag cancelled. Nothing changed.'
        : event.message
          ? `Nothing changed: ${event.message}`
          : 'Nothing changed.'
  }
})
const handle = installGraphExtension(engine, editing, { enabled: false })
engine.store.onAny(renderEdges)
engine.onLifecycle('render:after', syncEdgeSelection)
renderEdges()
deleteButton.addEventListener('click', () => {
  const selected = engine.getInteractionState().selectedEdgeIds
  if (selected.length === 0) return
  // The button is disabled after the edit, so focus moves to the graph.
  void editing.deleteEdges(selected).then((result) => {
    if (result.ok) host.focus({ preventScroll: true })
  })
})
// Resize, bend points and inline labels share the same undo history.
const diagramTools = createDiagramTools({
  renderer,
  container: host,
  ports,
  history,
  focusOnPointerDown: true,
  touchHitRadius: TOUCH_HIT_RADIUS,
  grid: () => (snapInput.checked ? GRID : null),
  onEdit(event) {
    status.value = {
      resize: `Resized ${String(event.id)}.`,
      'bend-add': `Added a bend to ${String(event.id)}.`,
      'bend-move': `Moved a bend of ${String(event.id)}.`,
      'bend-remove': `Removed a bend from ${String(event.id)}.`,
      label: `Renamed ${String(event.id)}.`
    }[event.kind]
  },
  onCancel(event) {
    if (event.reason === 'escape') status.value = 'Cancelled. Nothing changed.'
  }
})
const toolsHandle = installGraphExtension(engine, diagramTools, {
  enabled: false
})
const paletteTemplates: Record<
  string,
  { label: string; ports: GraphAttributeValue }
> = {
  switch: { label: 'Switch', ports: devicePorts },
  server: {
    label: 'Server',
    ports: [
      {
        id: 'in',
        side: 'left',
        direction: 'in',
        label: 'Uplink',
        maxConnections: 1
      }
    ]
  },
  monitor: { label: 'Monitor', ports: [] }
}
const palette = document.querySelector<HTMLElement>('#palette')!
const detachPalette = attachNodePalette(palette, {
  engine,
  container: host,
  history,
  createNode: (key, position) => ({
    id: key,
    label: paletteTemplates[key]?.label ?? key,
    position: snapInput.checked ? snapToGrid(position, GRID) : position,
    attributes: { ports: paletteTemplates[key]?.ports ?? [] }
  }),
  onAdd: (id) => {
    status.value = `Added ${String(id)}.`
  },
  onCancel: () => {
    status.value = 'Drop on the diagram to add a node. Nothing changed.'
  }
})
palette.hidden = true

modeButton.addEventListener('click', () => {
  if (handle.enabled) {
    handle.disable()
    toolsHandle.disable()
  } else {
    handle.enable()
    toolsHandle.enable()
  }
  palette.hidden = !handle.enabled
  syncEdgeSelection()
  modeButton.setAttribute('aria-pressed', String(handle.enabled))
  modeButton.textContent = handle.enabled
    ? 'Turn off edit mode'
    : 'Turn on edit mode'
  status.value = handle.enabled
    ? 'Edit mode on. Select a connection or drag from a port.'
    : 'Viewer mode.'
})
const undoButton = document.querySelector<HTMLButtonElement>('#undo')!
const redoButton = document.querySelector<HTMLButtonElement>('#redo')!
function syncHistoryButtons() {
  const state = history.getState()
  undoButton.disabled = !state.canUndo
  redoButton.disabled = !state.canRedo
  // Fixed visible text avoids layout shift; the step is in the name.
  const describe = (
    button: HTMLButtonElement,
    verb: string,
    label: string | null
  ) => {
    const name = label ? `${verb}: ${label}` : verb
    button.setAttribute('aria-label', name)
    button.title = name
  }
  describe(undoButton, 'Undo', state.undoLabel)
  describe(redoButton, 'Redo', state.redoLabel)
}
history.onChange(syncHistoryButtons)
syncHistoryButtons()
function reportHistory(result: EditHistoryResult, direction: 'undo' | 'redo') {
  status.value = result.ok
    ? `${direction === 'undo' ? 'Undid' : 'Redid'}: ${result.label}.`
    : result.message
}
undoButton.addEventListener('click', () =>
  reportHistory(history.undo(), 'undo')
)
redoButton.addEventListener('click', () =>
  reportHistory(history.redo(), 'redo')
)
const unbindKeys = bindHistoryKeys(host, history, reportHistory)

// App-owned clipboard buffer: copy selected nodes and the connections
// between them; paste creates fresh ids as one undo step.
let clipboard: SubgraphClipboard | null = null
function copySelection(): boolean {
  const copied = copySubgraph(
    engine.store,
    engine.getInteractionState().selectedNodeIds
  )
  if (!copied.ok) {
    status.value = copied.message
    return false
  }
  clipboard = copied.clipboard
  const dropped = copied.clipboard.droppedEdgeCount
  status.value = `Copied ${String(copied.clipboard.nodes.length)} nodes and ${String(copied.clipboard.edges.length)} connections${dropped ? ` (${String(dropped)} leaving the selection were left out)` : ''}.`
  return true
}
function paste() {
  if (clipboard === null) {
    status.value = 'Copy nodes first.'
    return
  }
  const plan = planPasteSubgraph(engine.store, clipboard)
  history.apply('Paste', plan.operations)
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: [...plan.nodeIds.values()],
    selectedEdgeIds: []
  })
  status.value = `Pasted ${[...plan.nodeIds.values()].map(String).join(', ')}.`
}
document.querySelector('#copy')!.addEventListener('click', copySelection)
document.querySelector('#paste')!.addEventListener('click', paste)
document.querySelector('#duplicate')!.addEventListener('click', () => {
  if (copySelection()) paste()
})
host.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey)
    return
  const key = event.key.toLowerCase()
  if (key === 'c') copySelection()
  else if (key === 'v') paste()
  else if (key === 'd') {
    if (copySelection()) paste()
  } else return
  event.preventDefault()
})
document.querySelector('#reset')!.addEventListener('click', () => {
  editing.cancel()
  engine.loadGraph(initialGraph())
  status.value = 'Connections reset.'
})
document.querySelector('#export')!.addEventListener('click', () => {
  json.hidden = false
  json.textContent = serializeRawGraph(
    snapshotToRawGraph(engine.store.snapshot())
  )
})
window.addEventListener(
  'pagehide',
  () => {
    unbindKeys()
    detachPalette()
    detachInput()
    history.dispose()
    engine.destroy()
  },
  { once: true }
)

// The Storybook frame shows one task: move an end of the selected connection.
if (inStorybook) {
  // The names stand inside the nodes, clear of the ports.
  if (namesInside)
    renderer.addLayer({
      id: 'names',
      type: 'canvas',
      coordinates: 'world',
      order: 'decoration',
      draw(context, { snapshot }) {
        context.font = '600 12px Inter, system-ui, sans-serif'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillStyle = demoPaint('#1e2a5a', '#f1f5fb')
        for (const { label, position } of snapshot.nodes)
          context.fillText(label ?? '', position.x, position.y)
      }
    })
  if (isNarrow)
    // A phone has more height than width.
    engine.store.updateNodePositions(
      initialGraph().nodes.map(({ id, position }) => ({
        id,
        position: { x: position!.x * 0.55, y: position!.y * 1.4 }
      }))
    )
  const stopFit = observeDemoFit(host, engine, () => engine.store.getBounds(), {
    padding: 40,
    extent: 'rendered'
  })
  host.addEventListener('wheel', stopFit, { once: true, passive: true })
  handle.enable()
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedEdgeIds: ['switch-server']
  })
  status.value =
    'The server is connected to the switch. Move its orange end to the firewall.'
}

// Deterministic hooks for browser tests and debugging.
window.__GRAPHORA_EDITING__ = {
  get state() {
    return lastState
  },
  ports: () => editing.getPortHandles(),
  endpoints: () => editing.getEndpointHandles(),
  edges: () =>
    engine.store.getEdges().map((edge) => ({
      id: String(edge.id),
      source: String(edge.source),
      target: String(edge.target),
      sourcePort: ports.getEdgePorts(edge).source ?? null,
      targetPort: ports.getEdgePorts(edge).target ?? null
    })),
  selectEdge(id: string) {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedEdgeIds: [id]
    })
    engine.render()
  },
  version: () => engine.store.getVersion(),
  history: () => history.getState(),
  toolHandles: () => diagramTools.getHandles(),
  edge: (id: string) => {
    const edge = engine.store.getEdge(id)
    return edge
      ? { label: edge.label ?? null, bends: [...ports.getEdgeBends(edge)] }
      : null
  },
  nodeInfo: (id: string) => {
    const node = engine.store.getNode(id)
    return node
      ? { label: node.label ?? null, attributes: node.attributes }
      : null
  },
  selectNodes(ids: string[]) {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ids,
      selectedEdgeIds: []
    })
    engine.render()
  },
  node: (id: string) => {
    const node = engine.store.getNode(id)
    return node ? { id: String(node.id), position: node.position } : null
  },
  nodeScreen: (id: string) => {
    const position = engine.store.getNode(id)?.position
    return position ? worldToScreen(engine.getViewport(), position) : null
  }
}

declare global {
  interface Window {
    __GRAPHORA_EDITING__?: {
      readonly state: EdgeEditingState
      ports(): readonly PortHandle[]
      endpoints(): readonly EndpointHandle[]
      edges(): {
        id: string
        source: string
        target: string
        sourcePort: string | null
        targetPort: string | null
      }[]
      selectEdge(id: string): void
      version(): number
      history(): ReturnType<typeof history.getState>
      toolHandles(): readonly DiagramToolHandle[]
      edge(id: string): {
        label: string | null
        bends: { x: number; y: number }[]
      } | null
      nodeInfo(id: string): { label: string | null; attributes: unknown } | null
      selectNodes(ids: string[]): void
      nodeScreen(id: string): { x: number; y: number } | null
      node(id: string): {
        id: string
        position: { x: number; y: number } | null
      } | null
    }
  }
}
