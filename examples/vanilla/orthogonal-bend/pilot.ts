import { createGraphStore } from '@graphspotlight/core'
import {
  createPortAnchorResolver,
  createPortModel
} from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  worldToScreen,
  type WorldPoint
} from '@graphspotlight/renderer'

const radius = 12
const startNode = { x: 48, y: 44 }
const endNode = { x: 248, y: 164 }
const start = { x: startNode.x + radius, y: startNode.y }
const end = { x: endNode.x, y: endNode.y - radius }
const corner = { x: end.x, y: start.y }
const originalProbe = {
  x: (startNode.x + endNode.x) / 2,
  y: (startNode.y + endNode.y) / 2
}
const bendProbe = { x: originalProbe.x, y: start.y }
const edgeId = 'handoff'

export function mountOrthogonalBend(host: HTMLElement) {
  host.innerHTML = `
    <h1>Preview an orthogonal edge bend</h1>
    <p>Activate the marked corner to preview the bend. Confirm to use it, or cancel with Escape.</p>
    <div style="position:relative;height:240px;border:1px solid #84968f">
      <div data-graph style="position:absolute;inset:0" role="img" aria-label="Selected handoff edge between Intake and Dispatch"></div>
      <canvas data-preview aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas>
      <button type="button" data-corner aria-label="Preview orthogonal bend" aria-pressed="false"
        style="position:absolute;transform:translate(-50%,-50%);width:2rem;height:2rem">↳</button>
    </div>
    <p><button type="button" data-confirm disabled>Confirm bend</button>
    <button type="button" data-cancel disabled>Cancel preview</button></p>
    <p role="status" tabindex="-1">The original handoff is selected.</p>
  `
  const surface = host.querySelector<HTMLElement>('[data-graph]')!
  const overlay = host.querySelector<HTMLCanvasElement>('[data-preview]')!
  const handle = host.querySelector<HTMLButtonElement>('[data-corner]')!
  const confirm = host.querySelector<HTMLButtonElement>('[data-confirm]')!
  const cancel = host.querySelector<HTMLButtonElement>('[data-cancel]')!
  const status = host.querySelector<HTMLElement>('[role="status"]')!

  const store = createGraphStore({
    nodes: [
      { id: 'intake', label: 'Intake', position: startNode },
      { id: 'dispatch', label: 'Dispatch', position: endNode }
    ],
    edges: [
      { id: edgeId, source: 'intake', target: 'dispatch', directed: true }
    ]
  })
  const ports = createPortModel()
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    store,
    renderer,
    resizeObserverFactory: null,
    edgeAnchors: createPortAnchorResolver(ports),
    interaction: { selectedEdgeIds: [edgeId] },
    theme: { node: { radius }, backgroundColor: '#f4f7f5' }
  })
  engine.mount(surface)
  let draft: { readonly corner: WorldPoint; readonly version: number } | null =
    null

  const screen = (point: WorldPoint) =>
    worldToScreen(engine.getViewport(), point)

  function paintDraft() {
    const point = screen(corner)
    handle.style.left = point.x + 'px'
    handle.style.top = point.y + 'px'
    handle.setAttribute('aria-pressed', String(draft !== null))
    confirm.disabled = cancel.disabled = draft === null

    const canvas = overlay.getContext('2d')!
    canvas.clearRect(0, 0, overlay.width, overlay.height)
    if (!draft) return
    canvas.strokeStyle = '#a24e14'
    canvas.lineWidth = 2
    canvas.setLineDash([7, 4])
    const from = screen(start)
    const via = screen(draft.corner)
    const to = screen(end)
    canvas.beginPath()
    canvas.moveTo(from.x, from.y)
    canvas.lineTo(via.x, via.y)
    canvas.lineTo(to.x, to.y)
    canvas.stroke()
  }

  function resize() {
    const width = surface.clientWidth
    const height = surface.clientHeight
    if (!width || !height) return
    const ratio = window.devicePixelRatio
    overlay.width = Math.round(width * ratio)
    overlay.height = Math.round(height * ratio)
    overlay.getContext('2d')!.setTransform(ratio, 0, 0, ratio, 0, 0)
    engine.resize({ width, height })
    engine.setViewport({
      center: originalProbe,
      zoom: Math.min(width / 320, height / 230)
    })
    engine.render()
    paintDraft()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(surface)
  resize()

  const lifecycle = new AbortController()
  const options = { signal: lifecycle.signal }
  handle.addEventListener(
    'click',
    () => {
      draft = { corner, version: store.getVersion() }
      status.textContent = 'Bend preview active.'
      paintDraft()
    },
    options
  )

  function discard() {
    draft = null
    status.textContent = 'Preview cancelled.'
    paintDraft()
    handle.focus()
  }
  cancel.addEventListener('click', discard, options)
  host.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !draft) return
      event.preventDefault()
      discard()
    },
    options
  )
  confirm.addEventListener(
    'click',
    () => {
      if (!draft) return
      if (draft.version !== store.getVersion()) {
        discard()
        status.textContent = 'The edge changed. Preview a fresh bend.'
        return
      }
      const { corner } = draft
      store.updateEdgeAttributes(edgeId, {
        [ports.bendsAttribute]: [{ ...corner }]
      })
      draft = null
      handle.hidden = true
      engine.render()
      paintDraft()
      status.textContent = 'Bend confirmed.'
      status.focus()
    },
    options
  )

  function pick(point: WorldPoint) {
    const hit = renderer.pick(screen(point))
    return hit?.type === 'edge' ? hit.edgeId : null
  }
  return {
    inspect: () => ({
      graph: store.snapshot(),
      selection: [...engine.getInteractionState().selectedEdgeIds],
      draft: draft?.corner ?? null,
      originalHit: pick(originalProbe),
      bendHit: pick(bendProbe),
      svg: renderer.exportSvg({ scope: 'viewport' }).svg,
      png: renderer.exportImage({ scope: 'viewport', pixelRatio: 1 }).dataUrl
    }),
    destroy() {
      observer.disconnect()
      lifecycle.abort()
      engine.destroy()
      host.replaceChildren()
    }
  }
}
