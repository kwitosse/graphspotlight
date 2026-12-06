import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  devices,
  floorNames,
  locate,
  sceneFor,
  type Floor,
  type View
} from './plan.js'
import './style.css'

const surface = document.querySelector<HTMLDivElement>('#scene')!
const floor = document.querySelector<HTMLSelectElement>('#floor')!
const mode = document.querySelector<HTMLButtonElement>('#mode')!
const zoom = document.querySelector<HTMLButtonElement>('#zoom')!
const save = document.querySelector<HTMLButtonElement>('#export')!
const caption = document.querySelector<HTMLElement>('#caption')!
const status = document.querySelector<HTMLElement>('#selection')!
const list = document.querySelector<HTMLUListElement>('#devices')!
const title = document.querySelector<HTMLElement>('#scene-name')!

const images = new Map<Floor, HTMLImageElement>()
const failures = new Set<Floor>()
const controls = new Map<string, HTMLButtonElement>()
let view: View = 'ground'
let selected: string | undefined
let magnified = false
let disposed = false
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  renderer,
  theme: {
    backgroundColor: '#ffffff',
    node: { radius: 4, fill: '#164d7a', stroke: '#ffffff' },
    edge: { stroke: '#365d77', strokeWidth: 1.5 },
    label: { visible: false }
  }
})
renderer.addLayer({
  id: 'local-floor-plan',
  type: 'canvas',
  coordinates: 'world',
  order: 'background',
  draw(context) {
    const image = view !== 'topology' && images.get(view)
    if (image) context.drawImage(image, -120, -72, 240, 144)
  }
})
engine.mount(surface)

function updateSelection() {
  const device = devices.find((node) => node.id === selected)
  const visible = device && engine.store.getNode(device.id)
  engine.setInteractionState({ selectedNodeIds: visible ? [device.id] : [] })
  for (const [id, button] of controls)
    button.setAttribute('aria-pressed', String(id === selected))
  if (device) {
    const location = locate(device.location)
    const detail =
      'reason' in location ? location.reason : floorNames[location.floor]
    status.textContent = `${device.label} (${device.id}) · ${detail}. ${visible ? 'Visible in this view.' : 'Outside this view.'}`
    if ('floor' in location && device.location)
      status.textContent += ` ${device.location.east} m east, ${device.location.north} m north.`
  }
  engine.render()
}

function updateCamera() {
  const width = surface.clientWidth
  const height = surface.clientHeight
  if (!width || !height) return
  const fit = Math.max(0.1, Math.min((width - 24) / 240, (height - 24) / 144))
  engine.setViewport({
    width,
    height,
    center: { x: 0, y: 0 },
    zoom: fit * (magnified ? 1.25 : 1)
  })
  engine.render()
}

function show() {
  const active = view
  const topology = active === 'topology'
  const name = topology ? 'Network topology' : floorNames[active]
  const ready = topology || images.has(active)
  floor.disabled = topology
  mode.textContent = topology
    ? `Return to ${floorNames[floor.value as Floor].toLowerCase()}`
    : 'Show network topology'
  title.textContent = name
  save.disabled = !ready
  if (topology)
    caption.textContent =
      'All six devices and their original connections. Positions show network relationships.'
  else if (!ready)
    caption.textContent = failures.has(active)
      ? 'Floor image unavailable. Use the equipment list or network topology.'
      : 'Loading the floor image…'
  else
    caption.textContent =
      'Squares mark the southwest origin and the point 20 m east, 10 m north. Select a blue device or use the equipment list.'
  engine.loadGraph(ready ? sceneFor(view) : { nodes: [], edges: [] })
  updateCamera()
  updateSelection()
}

for (const device of devices) {
  const row = document.createElement('li')
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = device.label
  button.addEventListener('click', () => {
    selected = device.id
    updateSelection()
  })
  const detail = document.createElement('span')
  const location = locate(device.location)
  detail.textContent =
    'reason' in location ? location.reason : floorNames[location.floor]
  controls.set(device.id, button)
  row.append(button, detail)
  list.append(row)
}

floor.addEventListener('change', () => {
  view = floor.value as Floor
  show()
})
mode.addEventListener('click', () => {
  view = view === 'topology' ? (floor.value as Floor) : 'topology'
  show()
})
zoom.addEventListener('click', () => {
  magnified = !magnified
  zoom.setAttribute('aria-pressed', String(magnified))
  updateCamera()
})
surface.addEventListener('click', (event) => {
  const rect = surface.getBoundingClientRect()
  const hit = engine.pick({
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  })
  if (hit?.type === 'node') {
    selected = String(hit.node.id)
    updateSelection()
  }
})
save.addEventListener('click', () => {
  engine.render()
  const link = document.createElement('a')
  link.download = `workshop-${view}.png`
  link.href = renderer.exportImage({
    type: 'image/png',
    scope: 'viewport'
  }).dataUrl
  link.click()
})

const resize = new ResizeObserver(updateCamera)
resize.observe(surface)
show()
async function loadPlan(id: Floor, url: URL) {
  const image = new Image()
  image.src = url.href
  try {
    await image.decode()
    images.set(id, image)
  } catch {
    failures.add(id)
  }
  if (!disposed && view === id) show()
}
void loadPlan('ground', new URL('./ground.svg', import.meta.url))
void loadPlan('upper', new URL('./upper.svg', import.meta.url))
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  disposed = true
  resize.disconnect()
  engine.destroy()
})
