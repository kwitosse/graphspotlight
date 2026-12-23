import {
  createGraphStore,
  type GraphId,
  type GraphNode
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen
} from '@graphspotlight/renderer'
import {
  applySpatialViewState,
  attributeCoordinates,
  captureSpatialViewState,
  createSpatialRenderer,
  createSpatialSceneSource,
  darkSpatialTheme,
  defaultSpatialCamera,
  fitCamera,
  panCamera,
  describeSpatialNode,
  lightSpatialTheme,
  parseSpatialViewState,
  serializeSpatialViewState,
  type SpatialBinding,
  type SpatialProjection,
  type SpatialSceneNode,
  type SpatialViewPreset
} from '@graphspotlight/spatial'
import { mountHeightTrial } from './height-trial.js'
import {
  alternateHeightComparison,
  heightComparison,
  sampleGraph,
  syntheticGraph,
  tiers
} from './data.js'
import '../../../shared/plain-frame.css'
import './style.css'

// Task: "If Leaf C fails, which devices lose their uplink, and where are they
// physically?" Select Leaf C, show its dependents, and read their heights.

const params = new URLSearchParams(location.search)
const syntheticCount = Number(params.get('nodes'))
const measuring = params.get('measure') === '1'
const comparing = params.get('fixture') === 'height'
const trialParam = comparing ? params.get('trial') : null
const trialView =
  trialParam === 'elevation' || trialParam === 'spatial' ? trialParam : null
const trialCase = trialView && params.get('case') === 'B' ? 'B' : 'A'
const trialGraph =
  trialCase === 'B' ? alternateHeightComparison : heightComparison
const store = createGraphStore(
  !trialView && Number.isFinite(syntheticCount) && syntheticCount > 0
    ? syntheticGraph(syntheticCount)
    : comparing
      ? trialGraph
      : sampleGraph
)

const bindings: Record<'xyz' | 'layers', SpatialBinding> = {
  xyz: {
    kind: 'xyz',
    units: 'm',
    coordinates: attributeCoordinates('x_m', 'y_m', 'z_m'),
    axes: {
      x: { label: 'Hall length', unit: 'm' },
      y: { label: 'Hall width', unit: 'm' },
      z: { label: 'Height', unit: 'm' }
    },
    origin: 'Fictional floor survey, ground-floor south-west corner'
  },
  layers: {
    kind: 'layers',
    layers: tiers,
    layerOf: (node: GraphNode) => node.attributes.tier as string,
    spacing: 140,
    origin: 'Network tier attribute over the 2D diagram positions'
  }
}

const host = document.querySelector<HTMLDivElement>('#spatial')!
const host2d = document.querySelector<HTMLDivElement>('#diagram')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const legend = document.querySelector<HTMLUListElement>('#legend')!
const details = document.querySelector<HTMLDListElement>('#details')!
const excludedList = document.querySelector<HTMLUListElement>('#excluded')!
const deviceList = document.querySelector<HTMLUListElement>('#device-list')!
const search = document.querySelector<HTMLInputElement>('#search')!
const raise = document.querySelector<HTMLButtonElement>('#raise')!
const dependents = document.querySelector<HTMLButtonElement>('#dependents')!
const clearHighlight = document.querySelector<HTMLButtonElement>('#clear')!
const center = document.querySelector<HTMLButtonElement>('#center')!
const download = document.querySelector<HTMLAnchorElement>('#download')!
const metadataLink = document.querySelector<HTMLAnchorElement>('#metadata')!
const embedded = document.documentElement.dataset.storybookEmbed !== undefined
const dark = document.documentElement.dataset.graphoraTheme === 'dark'
const layerColors = ['#2563eb', '#16a34a', '#d97706', '#9333ea']
const colorOf = (tier: unknown) =>
  layerColors[tiers.findIndex((entry) => entry.id === tier)] ?? '#64748b'

let recordTrialPick: ((id: GraphId, origin: string) => void) | undefined
let syncingSelection = false
let ready = false
let view: '3d' | '2d' = '3d'
let selectedId: GraphId | null = null

// ---------- spatial view ----------

const source = createSpatialSceneSource(store, bindings.xyz)
// Spatial labels run to the right of their anchors. Leave room for the
// database names on phones without abbreviating them or discarding the units.
function openingCamera() {
  const viewport = { width: host.clientWidth, height: host.clientHeight }
  if (viewport.width >= 650 || !viewport.height || !viewport.width) return {}
  const gutter = Math.min(110, viewport.width / 3)
  const camera = fitCamera(
    defaultSpatialCamera,
    source.getScene().bounds,
    viewport,
    (1.1 * viewport.width) / (viewport.width - gutter)
  )
  return { camera: panCamera(camera, viewport, -gutter / 2, 0) }
}
const renderer = createSpatialRenderer({
  ...openingCamera(),
  container: host,
  scene: source,
  label: 'Spatial data-centre network',
  theme: dark ? darkSpatialTheme : lightSpatialTheme,
  nodeRadius: 7,
  labelLimit: 40,
  nodeColor: (node) => colorOf(node.attributes.tier),
  onSelectionChange: (node) => {
    if (syncingSelection) return
    if (node) setSelection(node.id, 'spatial')
    else setSelection(null, 'spatial')
  },
  onCameraChange: () => publish(),
  onFrame: () => publish()
})

// ---------- 2D view over the same store ----------

const renderer2d = new CanvasGraphRenderer()
const engine = createGraphEngine({
  store,
  renderer: renderer2d,
  viewport: createViewport({
    width: Math.max(1, host2d.clientWidth),
    height: Math.max(1, host2d.clientHeight)
  }),
  theme: {
    backgroundColor: dark ? '#0f172a' : '#f8fafc',
    node: { radius: 9 },
    label: { fontSize: 12, fill: dark ? '#f1f5f9' : '#0f172a' }
  },
  styleRules: {
    nodes: [
      {
        id: 'tier-colour',
        appearance: (node) => ({
          node: { fill: colorOf(node.attributes.tier) }
        })
      }
    ]
  },
  interactionStyles: {
    selection: { node: { stroke: '#d97706', strokeWidth: 4 } }
  }
})
// The 2D diagram mounts on first use and then stays mounted with its camera.
let detach2d: (() => void) | null = null
function mount2d() {
  if (detach2d) return
  engine.resize({
    width: Math.max(1, host2d.clientWidth),
    height: Math.max(1, host2d.clientHeight)
  })
  engine.mount(host2d)
  detach2d = attachGraphInput(host2d, engine, renderer2d, {
    onClick: (pick) =>
      setSelection(pick?.type === 'node' ? pick.nodeId : null, 'diagram')
  })
  fit2d()
}

function fit2d() {
  const positions = store
    .getNodes()
    .flatMap((node) => (node.position ? [node.position] : []))
  if (positions.length === 0) return
  engine.zoomToRectangle(
    {
      minX: Math.min(...positions.map((point) => point.x)) - 60,
      minY: Math.min(...positions.map((point) => point.y)) - 40,
      maxX: Math.max(...positions.map((point) => point.x)) + 90,
      maxY: Math.max(...positions.map((point) => point.y)) + 40
    },
    { padding: 16 }
  )
}
// ---------- shared selection ----------

function nodeFor(id: GraphId | null): SpatialSceneNode | null {
  if (id === null) return null
  return source.getScene().nodes.find((node) => node.id === id) ?? null
}

/** One selection for list, 2D and 3D; every view keeps its own camera. */
function setSelection(id: GraphId | null, origin: string) {
  const changed = id !== selectedId
  selectedId = id
  if (changed && id !== null) recordTrialPick?.(id, origin)
  if (origin !== 'spatial' && (renderer.getSelection()?.id ?? null) !== id) {
    syncingSelection = true
    try {
      renderer.select(id === null || nodeFor(id) ? id : null)
    } finally {
      syncingSelection = false
    }
  }
  engine.setInteractionState({ selectedNodeIds: id === null ? [] : [id] })
  // In the Storybook frame one click also shows what depends on the device.
  if (embedded) return showDependents()
  if (!changed && origin === 'spatial') return publish()
  const node = nodeFor(id)
  const graphNode = id === null ? undefined : store.getNode(id)
  updateDetails(node, graphNode)
  markSelectedInList()
  if (origin !== 'spatial' || id === null)
    status.textContent = node
      ? `Selected ${describeSpatialNode(node, source.getScene())}.`
      : graphNode
        ? `Selected ${graphNode.label ?? String(graphNode.id)} (not placed in 3D).`
        : 'Selection cleared.'
  else if (node)
    status.textContent = `Selected ${describeSpatialNode(node, source.getScene())}.`
  publish()
}

function text(tag: string, content: string) {
  const element = document.createElement(tag)
  element.textContent = content
  return element
}

function updateLegend() {
  const scene = source.getScene()
  legend.replaceChildren()
  if (scene.kind === 'xyz') {
    for (const axis of ['x', 'y', 'z'] as const) {
      const meta = scene.axes[axis]
      legend.append(
        text('li', `${axis.toUpperCase()}: ${meta.label} (${meta.unit ?? ''})`)
      )
    }
  }
  tiers.forEach((tier, index) => {
    const item = document.createElement('li')
    const swatch = document.createElement('span')
    swatch.className = 'swatch'
    swatch.style.background = layerColors[index]!
    const layer = scene.layers.find((entry) => entry.id === tier.id)
    item.append(
      swatch,
      `${tier.label}${layer ? ` · layer ${layer.index + 1} (${layer.nodeCount})` : ''}`
    )
    legend.append(item)
  })
  if (scene.origin) legend.append(text('li', `Source: ${scene.origin}`))
}

function updateDetails(
  node: SpatialSceneNode | null,
  graphNode: GraphNode | undefined
) {
  details.replaceChildren()
  const scene = source.getScene()
  raise.disabled = node === null || scene.kind !== 'xyz'
  dependents.disabled = graphNode === undefined
  center.disabled = node === null || view !== '3d'
  if (!graphNode) {
    details.append(text('dt', 'None'))
    return
  }
  const rows: [string, string][] = [
    ['Device', graphNode.label ?? String(graphNode.id)],
    ['Id', String(graphNode.id)],
    ['Tier', String(graphNode.attributes.tier)]
  ]
  if (!node) rows.push(['3D position', 'Not placed (see “Not placed”)'])
  else if (scene.kind === 'xyz') {
    for (const axis of ['x', 'y', 'z'] as const)
      rows.push([
        scene.axes[axis].label,
        `${node.position[axis]} ${scene.axes[axis].unit ?? ''}`
      ])
  } else {
    const layer = scene.layers.find((entry) => entry.id === node.layerId)
    rows.push(['Layer', layer?.label ?? '?'])
  }
  if (node)
    rows.push([
      'Placement',
      `XY: ${node.provenance.xy}, Z: ${node.provenance.z}`
    ])
  const out = store.getOutgoingEdges(graphNode.id).length
  rows.push(['Downstream links', String(out)])
  for (const [term, value] of rows)
    details.append(text('dt', term), text('dd', value))
}

function updateExcluded() {
  const scene = source.getScene()
  excludedList.replaceChildren(
    ...scene.excludedNodes.map((entry) =>
      text('li', `${entry.label}: ${entry.reason.replaceAll('-', ' ')}`)
    ),
    text('li', `${scene.excludedEdgeCount} connection(s) hidden with them`)
  )
}

const listButtons = new Map<GraphId, HTMLButtonElement>()

function markSelectedInList() {
  for (const [id, button] of listButtons)
    button.setAttribute('aria-pressed', String(id === selectedId))
}

/** The list contains every device, placed or not: the accessible path to all of them. */
function updateDeviceList() {
  if (store.getNodes().length > 400) {
    deviceList.replaceChildren(
      text('li', 'List shortened for large graphs; use search.')
    )
    return
  }
  const focusedId = [...listButtons].find(
    ([, button]) => button === document.activeElement
  )?.[0]
  listButtons.clear()
  deviceList.replaceChildren(
    ...store.getNodes().map((node) => {
      const item = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = node.label ?? String(node.id)
      listButtons.set(node.id, button)
      button.setAttribute('aria-pressed', String(node.id === selectedId))
      button.addEventListener('click', () =>
        setSelection(node.id === selectedId ? null : node.id, 'list')
      )
      item.append(button)
      return item
    })
  )
  filterList()
  if (focusedId !== undefined) listButtons.get(focusedId)?.focus()
}

function filterList() {
  const query = search.value.trim().toLowerCase()
  for (const [, button] of listButtons)
    button.parentElement!.hidden =
      query !== '' && !button.textContent!.toLowerCase().includes(query)
}

// Evidence for tests and debugging: everything here is read-only state.
function publish() {
  if (!ready) return
  const scene = source.getScene()
  const camera = renderer.getCamera()
  const selection = renderer.getSelection()
  const viewport2d = engine.getViewport()
  host.dataset.spatialState = JSON.stringify({
    view,
    mode: scene.kind,
    projection: camera.projection,
    camera: {
      yaw: camera.yaw,
      pitch: camera.pitch,
      distance: camera.distance,
      target: camera.target
    },
    camera2d: { center: viewport2d.center, zoom: viewport2d.zoom },
    graphVersion: store.getVersion(),
    sceneVersion: scene.sourceVersion,
    placed: scene.nodes.map((node) => node.id),
    excluded: scene.excludedNodes.map((entry) => [entry.id, entry.reason]),
    selected: selectedId,
    selected3d: selection?.id ?? null,
    selected2d: engine.getInteractionState().selectedNodeIds ?? [],
    selectedPosition: selection?.position ?? null,
    selectedScreen: selection ? renderer.project(selection.id) : null,
    selectedScreen2d: (() => {
      const position =
        selectedId === null ? undefined : store.getNode(selectedId)?.position
      return position ? worldToScreen(viewport2d, position) : null
    })(),
    highlight: renderer.getHighlight(),
    positions2d:
      store.getNodes().length > 400
        ? null
        : store.getNodes().map((node) => [node.id, node.position]),
    frame: renderer.getFrameStats()?.frame ?? 0
  })
}

function refreshPanels() {
  updateLegend()
  updateExcluded()
  updateDetails(
    nodeFor(selectedId),
    selectedId === null ? undefined : store.getNode(selectedId)
  )
  updateDeviceList()
  publish()
}

source.subscribe(() => queueMicrotask(refreshPanels))

// ---------- controls ----------

function setView(next: '3d' | '2d') {
  view = next
  const elevation = document.querySelector<HTMLElement>('#elevation')!
  elevation.hidden = !comparing || next !== '2d'
  if (next === '2d' && !comparing) mount2d()
  // Both views stay mounted with their own camera; only visibility changes.
  for (const [element, active] of [
    [host, next === '3d'],
    [host2d, next === '2d' && !comparing]
  ] as const) {
    element.classList.toggle('inactive', !active)
    element.inert = !active
  }
  updateDetails(
    nodeFor(selectedId),
    selectedId === null ? undefined : store.getNode(selectedId)
  )
  status.textContent =
    next === '3d'
      ? 'Showing the 3D view.'
      : 'Showing the 2D diagram. Selection and both cameras are kept.'
  if (embedded) return showDependents()
  publish()
}

for (const input of document.querySelectorAll<HTMLInputElement>(
  'input[name="view"]'
))
  input.addEventListener('change', () => setView(input.value as '3d' | '2d'))

for (const input of document.querySelectorAll<HTMLInputElement>(
  'input[name="mode"]'
))
  input.addEventListener('change', () => {
    const mode = input.value as 'xyz' | 'layers'
    source.setBinding(bindings[mode])
    queueMicrotask(() => {
      renderer.fit()
      status.textContent =
        mode === 'xyz'
          ? 'Showing surveyed positions in metres.'
          : 'Showing named network layers over the 2D diagram.'
    })
  })

for (const input of document.querySelectorAll<HTMLInputElement>(
  'input[name="projection"]'
))
  input.addEventListener('change', () => {
    renderer.setCamera({ projection: input.value as SpatialProjection })
    status.textContent = `${input.value[0]!.toUpperCase()}${input.value.slice(1)} projection.`
  })

for (const button of document.querySelectorAll<HTMLButtonElement>(
  '[data-view]'
))
  button.addEventListener('click', () => {
    renderer.setView(button.dataset.view as SpatialViewPreset)
    status.textContent = `${button.textContent} view.`
  })

document.querySelector('#fit')!.addEventListener('click', () => {
  renderer.fit()
  if (detach2d) fit2d()
  status.textContent = 'Fitted all placed devices.'
})

center.addEventListener('click', () => {
  if (selectedId !== null && renderer.focusNode(selectedId))
    status.textContent = 'Centered the selected device.'
})

search.addEventListener('input', filterList)
search.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return
  event.preventDefault()
  const query = search.value.trim().toLowerCase()
  if (query === '') return
  const match = store
    .getNodes()
    .find((node) =>
      (node.label ?? String(node.id)).toLowerCase().includes(query)
    )
  if (!match) {
    status.textContent = `No device matches “${search.value}”.`
    return
  }
  setSelection(match.id, 'search')
  if (view === '3d') renderer.focusNode(match.id)
})

function showDependents() {
  if (selectedId === null) {
    renderer.setHighlight(null)
    status.textContent = 'Click a device to see what depends on it.'
    return publish()
  }
  // Everything reachable downstream of the selection loses its uplink.
  const seen = new Set<GraphId>([selectedId])
  const queue: GraphId[] = [selectedId]
  while (queue.length) {
    const id = queue.shift()!
    for (const edge of store.getOutgoingEdges(id))
      if (!seen.has(edge.target)) {
        seen.add(edge.target)
        queue.push(edge.target)
      }
  }
  renderer.setHighlight([...seen])
  const placed = [...seen].filter((id) => nodeFor(id) && id !== selectedId)
  const heights = placed
    .map((id) => nodeFor(id)!)
    .map((node) => `${node.label} ${node.position.z} m`)
  const unplaced = seen.size - 1 - placed.length
  status.textContent = `${seen.size - 1} device(s) depend on ${store.getNode(selectedId)?.label}: ${heights.join(', ') || 'none placed'}${unplaced ? `; ${unplaced} not placed in 3D` : ''}.`
  if (embedded)
    status.textContent = placed.length
      ? `If ${store.getNode(selectedId)?.label} fails, these lose their connection: ${placed.map((id) => store.getNode(id)?.label).join(', ')}.`
      : `Nothing depends on ${store.getNode(selectedId)?.label}.`
  clearHighlight.disabled = false
  publish()
}
dependents.addEventListener('click', showDependents)

clearHighlight.addEventListener('click', () => {
  renderer.setHighlight(null)
  clearHighlight.disabled = true
  status.textContent = 'Highlight cleared.'
  publish()
})

raise.addEventListener('click', () => {
  const node = renderer.getSelection()
  if (!node) return
  const z = Number(node.attributes.z_m)
  // A real data change: the application updates the source record. The
  // spatial scene follows the new graph version; 2D positions stay untouched.
  store.updateNodeAttributes(node.id, { z_m: Math.round((z + 1) * 10) / 10 })
  status.textContent = `Raised ${node.label} to ${z + 1} m.`
})

document.querySelector('#export')!.addEventListener('click', async () => {
  status.textContent = 'Exporting PNG…'
  let blob: Blob
  try {
    blob = await renderer.exportPng()
  } catch (error) {
    status.textContent = `Export failed: ${(error as Error).message}`
    return
  }
  download.href = URL.createObjectURL(blob)
  download.hidden = false
  const metadata = new Blob(
    [JSON.stringify(renderer.exportMetadata(), null, 2)],
    { type: 'application/json' }
  )
  metadataLink.href = URL.createObjectURL(metadata)
  metadataLink.hidden = false
  status.textContent = `Exported ${Math.round(blob.size / 1024)} KB PNG of the current projection with metadata.`
})

document.querySelector('#share')!.addEventListener('click', () => {
  const state = serializeSpatialViewState(captureSpatialViewState(renderer))
  history.replaceState(
    null,
    '',
    `${location.pathname}${location.search}#view=${encodeURIComponent(state)}`
  )
  status.textContent =
    'View saved in the address bar (camera, projection and selected id only).'
})

function restoreFromHash() {
  const raw = new URLSearchParams(location.hash.slice(1)).get('view')
  if (!raw) return
  const parsed = parseSpatialViewState(raw)
  if (!parsed.ok) {
    status.textContent = `Saved view ignored: ${parsed.message}`
    return
  }
  if (parsed.state.sceneKind !== source.getScene().kind) {
    source.setBinding(bindings[parsed.state.sceneKind])
    document.querySelector<HTMLInputElement>(
      `input[name="mode"][value="${parsed.state.sceneKind}"]`
    )!.checked = true
  }
  const applied = applySpatialViewState(renderer, parsed.state)
  document.querySelector<HTMLInputElement>(
    `input[name="projection"][value="${parsed.state.camera.projection}"]`
  )!.checked = true
  setSelection(renderer.getSelection()?.id ?? null, 'restore')
  status.textContent = applied.selection
    ? 'Restored the saved view.'
    : 'Restored the saved camera; the saved selection no longer exists.'
}

const resize2d = new ResizeObserver(() => {
  // A hidden view keeps its last size so its camera is unchanged on return.
  if (host2d.clientWidth === 0) return
  engine.resize({ width: host2d.clientWidth, height: host2d.clientHeight })
})
resize2d.observe(host2d)

window.addEventListener(
  'pagehide',
  () => {
    resize2d.disconnect()
    detach2d?.()
    engine.destroy()
    renderer.dispose()
    source.dispose()
  },
  { once: true }
)

if (comparing) {
  document.querySelector('h1')!.textContent = 'Compare surveyed device heights'
  document.querySelector('main > p')!.textContent =
    'Find the higher of Aster and Cedar, its system ID and their height difference. Then identify the device awaiting a height measurement.'
  document.querySelector('#flat-label')!.textContent = '2D side elevation'
  document.querySelector<HTMLInputElement>('input[value="layers"]')!.disabled =
    true
  raise.hidden = true
  document.querySelector<HTMLAnchorElement>(
    'main > p a'
  )!.parentElement!.hidden = true
  const scale = document.querySelector<HTMLElement>('#height-scale')!
  for (const node of source.getScene().nodes) {
    const button = document.createElement('button')
    button.type = 'button'
    button.style.bottom = String((node.position.z / 30) * 100) + '%'
    button.textContent = `${node.label} · ${node.position.z} m`
    button.addEventListener('click', () => setSelection(node.id, 'elevation'))
    scale.append(button)
  }
}

ready = true
const initialView = (
  trialView
    ? trialView === 'elevation'
    : comparing && params.get('first') === 'elevation'
)
  ? '2d'
  : '3d'
document.querySelector<HTMLInputElement>(
  `input[name="view"][value="${initialView}"]`
)!.checked = true
setView(initialView)
refreshPanels()
if (trialView) {
  const placed = [...source.getScene().nodes].sort(
    (a, b) => b.position.z - a.position.z
  )
  const [high, low] = placed
  recordTrialPick = mountHeightTrial({
    view: trialView,
    fixture: trialCase,
    target: high!.id,
    difference: high!.position.z - low!.position.z,
    selected: () => selectedId
  })
} else restoreFromHash()
if (embedded) setSelection('leaf-c', 'start')

if (measuring) {
  // Measurement hooks for scripts/spatial-measure.mjs; not part of the demo UI.
  Object.assign(window, {
    graphoraSpatialDemo: {
      renderer,
      store,
      source,
      mountCycles(count: number) {
        const box = document.createElement('div')
        box.style.cssText =
          'width:400px;height:300px;position:absolute;left:-9999px'
        document.body.append(box)
        for (let i = 0; i < count; i += 1) {
          const extra = createSpatialRenderer({ container: box, scene: source })
          extra.dispose()
        }
        const left = box.childElementCount
        box.remove()
        return left
      },
      /** Several live renderers at once, each with its own canvas context. */
      async mountMany(count: number) {
        const boxes = Array.from({ length: count }, () => {
          const box = document.createElement('div')
          box.style.cssText =
            'width:400px;height:300px;position:fixed;left:0;top:0;opacity:0'
          document.body.append(box)
          return box
        })
        const live = boxes.map((box) =>
          createSpatialRenderer({ container: box, scene: source })
        )
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const frames = live.map((entry) => entry.getFrameStats()?.frame ?? 0)
        for (const entry of live) entry.dispose()
        const left = boxes.reduce((sum, box) => sum + box.childElementCount, 0)
        for (const box of boxes) box.remove()
        return { frames, left }
      }
    }
  })
}
