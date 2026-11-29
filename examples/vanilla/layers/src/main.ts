import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createViewport, worldToScreen } from '@graphspotlight/renderer'
import { DemoShellRenderer, demoPaint } from '../../../shared/demo-shell.js'
import './style.css'

const host = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const renderer = new DemoShellRenderer()
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: [
      { id: 'a', label: 'API', position: { x: 0, y: 0 } },
      { id: 'b', label: 'Worker', position: { x: 160, y: 0 } }
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b', directed: true }]
  },
  viewport: createViewport({
    width: host.clientWidth,
    height: host.clientHeight,
    center: { x: 80, y: 0 },
    zoom: 1
  }),
  theme: { backgroundColor: '#f8fafc', node: { radius: 18, fill: '#0f766e' } }
})
let mounts = 0
let cleanups = 0
let pulses = 0
let disposed = false
const background = renderer.addLayer({
  id: 'team-band',
  type: 'canvas',
  order: 'background',
  coordinates: 'world',
  draw(context) {
    context.fillStyle = demoPaint('#c4b5fd', '#3b3364')
    context.fillRect(-45, -45, 250, 90)
  }
})
renderer.addLayer({
  id: 'screen-marker',
  type: 'canvas',
  coordinates: 'screen',
  draw(context) {
    context.fillStyle = demoPaint('#22c55e', '#6ee7a1')
    context.fillRect(12, 12, 16, 16)
  }
})
const card = renderer.addLayer({
  id: 'annotation',
  type: 'html',
  coordinates: 'world',
  input: 'exclusive',
  mount(root, scope) {
    mounts++
    const label = document.createElement('label')
    label.textContent = 'Annotation '
    label.style.cssText =
      'position:absolute;left:0;top:-100px;width:170px;padding:8px;background:var(--product-surface);color:var(--product-text);border:1px solid var(--product-control);'
    const input = document.createElement('input')
    input.setAttribute('aria-label', 'Annotation text')
    input.value = 'Team platform'
    input.style.width = '140px'
    label.append(input)
    root.append(label)
    const pulse = () => {
      pulses++
      expose()
    }
    window.addEventListener('graphora-layer-pulse', pulse)
    scope.onCleanup(() => {
      window.removeEventListener('graphora-layer-pulse', pulse)
      cleanups++
    })
  },
  dispose() {
    disposed = true
  }
})
function expose() {
  const viewport = engine.getViewport()
  window.__GRAPHORA_LAYERS__ = {
    mounts,
    cleanups,
    pulses,
    disposed,
    zoom: viewport.zoom,
    node: worldToScreen(viewport, { x: 0, y: 0 }),
    band: worldToScreen(viewport, { x: -30, y: 0 }),
    annotation: worldToScreen(viewport, { x: 0, y: -100 })
  }
  status.value = `${mounts} mounts · ${cleanups} cleanups · ${pulses} pulses`
}
engine.onLifecycle('render:after', expose)
engine.mount(host)
const detach = attachGraphInput(host, engine, renderer, {
  onClick(pick) {
    document.querySelector('#selection')!.textContent =
      pick?.type === 'node'
        ? `Selected ${String(pick.nodeId)}`
        : pick?.type === 'edge'
          ? `Selected ${String(pick.edgeId)}`
          : 'No selection'
  }
})
document.querySelector('#toggle')!.addEventListener('click', () => {
  if (card.enabled) {
    card.disable()
    background.disable()
  } else {
    card.enable()
    background.enable()
  }
})
document.querySelector('#remount')!.addEventListener('click', () => {
  engine.unmount()
  engine.mount(host)
})
document
  .querySelector('#zoom')!
  .addEventListener('click', () =>
    engine.setViewport({ zoom: engine.getViewport().zoom === 1 ? 1.5 : 1 })
  )
document.querySelector('#export')!.addEventListener('click', () => {
  const result = renderer.exportImage()
  const link = document.querySelector<HTMLAnchorElement>('#download')!
  link.href = result.dataUrl
  link.hidden = false
  link.dataset.omitted = result.omittedLayerIds?.join(',') ?? ''
})
function destroy() {
  if (disposed) return
  detach()
  engine.destroy()
  document.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
    button.disabled = true
    button.setAttribute('aria-describedby', 'controls-help')
  })
  document.querySelector('#controls-help')!.textContent =
    'Controls are unavailable: the engine has been destroyed. Reload this example to start again.'
  window.__GRAPHORA_LAYERS__ = {
    ...window.__GRAPHORA_LAYERS__!,
    mounts,
    cleanups,
    pulses,
    disposed
  }
}
const destroyButton = document.querySelector<HTMLButtonElement>('#destroy')!
const restart = document.querySelector<HTMLAnchorElement>('#restart')!
destroyButton.addEventListener('click', () => {
  const hadFocus = document.activeElement === destroyButton
  destroy()
  restart.hidden = false
  if (hadFocus) restart.focus()
})
window.addEventListener('pagehide', destroy, { once: true })

declare global {
  interface Window {
    __GRAPHORA_LAYERS__?: {
      mounts: number
      cleanups: number
      pulses: number
      disposed: boolean
      zoom: number
      node: { x: number; y: number }
      band: { x: number; y: number }
      annotation: { x: number; y: number }
    }
  }
}
