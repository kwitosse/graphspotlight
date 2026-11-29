import { explainAvailability } from '../../../shared/action-availability.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  createCanvasImageVisual,
  createViewport,
  type CanvasNodeVisual,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { paletteSwaps, swapPaint } from '../../../shared/paint-swap.js'
import {
  colorMode,
  watchColorMode
} from '../../../shared/product-appearance.js'
import './style.css'

// Graph colors per page color mode. The icon tiles stay light in both modes.
const light = {
  canvas: '#f8fafc',
  outline: '#cbd5e1',
  edge: '#94a3b8',
  label: '#334155',
  accent: '#2563eb'
}
const dark = {
  canvas: '#171d29',
  outline: '#5b6b84',
  edge: '#8291a8',
  label: '#e2e8f0',
  accent: '#7fb0ff'
}
const darkSwaps = paletteSwaps(light, dark)
const root = document.documentElement

// Paint-time swap: the engine keeps its light theme, camera and selection.
class TopologyRenderer extends CanvasGraphRenderer {
  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame): void {
    super.render(
      colorMode(root) === 'dark' ? swapPaint(snapshot, darkSwaps) : snapshot,
      frame
    )
  }
}

const devices = [
  {
    id: 'edge-router',
    name: 'Edge router',
    kind: 'router',
    ip: '10.0.0.1',
    role: 'WAN gateway',
    x: 0,
    y: -150
  },
  {
    id: 'core-router',
    name: 'Core router',
    kind: 'router',
    ip: '10.0.1.1',
    role: 'Internal routing',
    x: 0,
    y: 0
  },
  {
    id: 'office-switch',
    name: 'Office switch',
    kind: 'switch',
    ip: '10.0.10.2',
    role: 'Office VLAN · 24 ports',
    x: -240,
    y: 160
  },
  {
    id: 'server-switch',
    name: 'Server switch',
    kind: 'switch',
    ip: '10.0.20.2',
    role: 'Server VLAN · 48 ports',
    x: 0,
    y: 160
  },
  {
    id: 'lab-switch',
    name: 'Lab switch',
    kind: 'switch',
    ip: '10.0.30.2',
    role: 'Lab VLAN · 16 ports',
    x: 240,
    y: 160
  }
] as const

const container = document.querySelector<HTMLDivElement>('#graph')!
const assetStatus = document.querySelector<HTMLOutputElement>('#asset-status')!
const selection = document.querySelector<HTMLOutputElement>('#selection')!
const exportButton = document.querySelector<HTMLButtonElement>('#export')!
const exportHelp = document.querySelector<HTMLElement>('#export-help')!
const renderer = new TopologyRenderer()
const engine = createGraphEngine({
  graph: {
    nodes: devices.map((device) => ({
      id: device.id,
      label: `${device.name}\n${device.ip}`,
      position: { x: device.x, y: device.y }
    })),
    edges: devices.slice(1).map((device, index) => ({
      id: `link-${device.id}`,
      source: index === 0 ? 'edge-router' : 'core-router',
      target: device.id
    }))
  },
  renderer,
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: {
    backgroundColor: light.canvas,
    node: {
      shape: 'square',
      radius: 36,
      stroke: light.outline,
      strokeWidth: 1
    },
    edge: { stroke: light.edge, strokeWidth: 2 },
    label: { fontSize: 13, fill: light.label }
  },
  interactionStyles: {
    hover: { node: { stroke: light.accent, strokeWidth: 3 } },
    selection: { node: { stroke: light.accent, strokeWidth: 4 } }
  }
})

// Both SVG files are bundled with this example. All switches share one asset.
const cache = createCanvasImageCache({ maxEntries: 2 })
const assets = {
  router: cache.acquire(new URL('./icons/router.svg', document.baseURI).href),
  switch: cache.acquire(new URL('./icons/switch.svg', document.baseURI).href)
}
const visuals: Record<string, CanvasNodeVisual> = Object.fromEntries(
  Object.entries(assets).map(([kind, asset]) => [
    kind,
    createCanvasImageVisual(asset, {
      width: 60,
      height: 60,
      fit: 'contain',
      background: light.canvas
    })
  ])
)
renderer.setVisuals({
  node: (node) => {
    const device = devices.find((device) => device.id === node.id)
    return device ? visuals[device.kind] : null
  }
})
engine.mount(container)
const stopWatching = watchColorMode(root, () => engine.render())

function updateAssets(): void {
  const states = Object.values(assets).map((asset) => asset.getState().status)
  const ready = states.every((state) => state === 'ready')
  assetStatus.value = ready
    ? '2 SVG files loaded · 5 image nodes'
    : states.some((state) => state === 'error')
      ? 'SVG loading failed. Reload the example to retry.'
      : 'Loading SVG icons…'
  assetStatus.dataset.state = ready
    ? 'ready'
    : states.includes('error')
      ? 'error'
      : 'loading'
  explainAvailability(
    exportButton,
    exportHelp,
    ready
      ? null
      : states.includes('error')
        ? 'Export PNG is unavailable because an SVG icon failed to load. Reload the example to retry.'
        : 'Export PNG becomes available when both SVG icons have loaded.'
  )
  renderer.invalidateVisuals()
}
const unsubscribeAssets = Object.values(assets).map((asset) =>
  asset.subscribe(updateAssets)
)
updateAssets()

function selectDevice(id: string | null): void {
  const device = devices.find((device) => device.id === id)
  engine.setInteractionState({ selectedNodeIds: device ? [device.id] : [] })
  selection.value = device
    ? `${device.name} · ${device.ip} · ${device.role}`
    : 'Select a router or switch to inspect its role.'
  for (const button of Array.from(
    document.querySelectorAll<HTMLButtonElement>('#devices button')
  )) {
    button.setAttribute('aria-pressed', String(button.dataset.device === id))
  }
}
const deviceList = document.querySelector('#devices')!
for (const device of devices) {
  const button = document.createElement('button')
  button.textContent = device.name
  button.dataset.device = device.id
  button.setAttribute('aria-pressed', 'false')
  button.addEventListener('click', () => selectDevice(device.id))
  deviceList.append(button)
}
const detachInput = attachGraphInput(container, engine, renderer, {
  onClick: (pick) =>
    selectDevice(pick?.type === 'node' ? String(pick.nodeId) : null)
})

function fitNetwork(): void {
  const positions = engine.snapshot().nodes.map((node) => node.position!)
  engine.zoomToRectangle(
    {
      minX: Math.min(...positions.map((point) => point.x)) - 80,
      minY: Math.min(...positions.map((point) => point.y)) - 50,
      maxX: Math.max(...positions.map((point) => point.x)) + 80,
      maxY: Math.max(...positions.map((point) => point.y)) + 95
    },
    { padding: 24 }
  )
}
document.querySelector('#fit')!.addEventListener('click', fitNetwork)
const resizeObserver = new ResizeObserver(() => {
  engine.resize({
    width: container.clientWidth,
    height: container.clientHeight
  })
  fitNetwork()
})
resizeObserver.observe(container)
fitNetwork()

exportButton.addEventListener('click', () => {
  const link = document.querySelector<HTMLAnchorElement>('#download')!
  link.href = renderer.exportImage({ type: 'image/png' }).dataUrl
  link.hidden = false
})
window.addEventListener(
  'pagehide',
  () => {
    resizeObserver.disconnect()
    stopWatching()
    detachInput()
    for (const unsubscribe of unsubscribeAssets) unsubscribe()
    engine.destroy()
    cache.dispose()
  },
  { once: true }
)
