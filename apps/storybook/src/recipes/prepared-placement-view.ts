import type { Point } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, screenToWorld } from '@graphspotlight/renderer'
import {
  createPlacementGraph,
  createPreparedPlacement,
  grid,
  initialAnchor,
  placementWarnings
} from './prepared-subgraph-placement.js'

const messages = {
  ready: 'Preview only. Confirm to place the relay kit.',
  occupied: 'A fixed node occupies this location. Choose another grid point.',
  outside: 'The kit would leave the placement area. Choose another grid point.',
  invalid: 'Choose a finite grid point.',
  stale: 'The graph changed. Choose a fresh grid point.'
}

export function mountPreparedPlacement(host: HTMLElement) {
  // Only fixed markup. The status and graph records below are rendered as text.
  host.innerHTML = `
    <p>Drag the relay kit onto the graph. With a keyboard, activate Preview relay kit
    and move the preview with the arrow keys. Enter places it. Escape cancels.</p>
    <div style="display:flex;flex-wrap:wrap;gap:.5rem;margin-block:.75rem">
      <button type="button" data-action="palette" style="touch-action:none">Preview relay kit</button>
      <button type="button" data-action="confirm">Place kit</button>
      <button type="button" data-action="cancel">Cancel preview</button>
      <button type="button" data-action="undo">Undo</button>
      <button type="button" data-action="redo">Redo</button>
    </div>
    <div role="region" aria-label="Relay placement canvas" tabindex="0"
      style="height:256px;position:relative;outline:1px solid #778e87"></div>
    <p role="status" aria-label="Placement status"></p>
    <details>
      <summary>Inspect IDs, geometry and history</summary>
      <button type="button" data-action="host">Simulate moving the fixed gate</button>
      <pre aria-label="Placement state" style="max-height:16rem;overflow:auto"></pre>
    </details>
  `
  const surface = host.querySelector<HTMLElement>('[role="region"]')!
  const status = host.querySelector<HTMLElement>('[role="status"]')!
  const readout = host.querySelector('pre')!
  const button = (action: string) =>
    host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!
  const palette = button('palette')
  const place = button('confirm')
  const cancelButton = button('cancel')
  const undoButton = button('undo')
  const redoButton = button('redo')

  const store = createPlacementGraph()
  const recipe = createPreparedPlacement(store)
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    store,
    renderer,
    resizeObserverFactory: null,
    interaction: { focusedNodeId: 'gate' },
    theme: {
      backgroundColor: '#f3f7f4',
      node: { radius: 11, fill: '#315e57', stroke: '#193e39' },
      edge: { stroke: '#778e87', strokeWidth: 2 }
    }
  })
  renderer.addLayer({
    id: 'placement-preview',
    type: 'canvas',
    order: 'overlay',
    coordinates: 'world',
    draw(canvas) {
      const draft = recipe.preview()
      if (!draft?.geometry) return
      const { anchor, nodes, edges } = draft.geometry
      const byId = new Map(nodes.map(({ id, position }) => [id, position]))
      canvas.strokeStyle = canvas.fillStyle =
        draft.state === 'ready' ? '#1b5497' : '#a52c36'
      canvas.lineWidth = 2
      canvas.setLineDash([6, 4])
      for (const edge of edges) {
        const from = byId.get(edge.source)!
        const to = byId.get(edge.target)!
        canvas.beginPath()
        canvas.moveTo(from.x, from.y)
        canvas.lineTo(to.x, to.y)
        canvas.stroke()
      }
      for (const {
        position: { x, y },
        label
      } of nodes) {
        canvas.beginPath()
        canvas.arc(x, y, 12, 0, 2 * Math.PI)
        canvas.stroke()
        if (x === anchor.x && y === anchor.y)
          canvas.fillRect(x - 3, y - 3, 6, 6)
        canvas.font = '14px system-ui'
        canvas.textAlign = 'center'
        canvas.fillText(label, x, y - 17)
      }
    }
  })
  engine.mount(surface)
  function fit() {
    const width = surface.clientWidth
    const height = surface.clientHeight
    if (width === 0 || height === 0) return
    engine.resize({ width, height })
    engine.setViewport({
      center: { x: 0, y: 0 },
      zoom: Math.min(width / 448, height / 256)
    })
  }
  const resize = new ResizeObserver(fit)
  resize.observe(surface)
  fit()

  let notice = 'Choose the relay kit to preview its placement.'
  function show() {
    const state = recipe.inspect()
    place.disabled = state.preview?.state !== 'ready'
    cancelButton.disabled = state.preview === null
    undoButton.disabled = !state.history.canUndo
    redoButton.disabled = !state.history.canRedo
    status.textContent = state.preview ? messages[state.preview.state] : notice
    readout.textContent = JSON.stringify(
      { ...state, focusedNodeId: engine.getInteractionState().focusedNodeId },
      null,
      2
    )
    engine.render()
  }

  const controller = new AbortController()
  const options = { signal: controller.signal }
  function endPreview(message: string) {
    recipe.cancel()
    notice = message
    show()
    palette.focus()
  }
  function confirm() {
    const result = recipe.confirm()
    if (
      result === 'placed' ||
      result === 'host-conflict' ||
      result === 'observer-error'
    ) {
      notice =
        result === 'placed'
          ? 'Relay kit placed. Undo removes the whole kit.'
          : placementWarnings[result]
      palette.focus()
    }
    show()
  }

  function proposeAt(event: PointerEvent) {
    const bounds = surface.getBoundingClientRect()
    recipe.propose(
      screenToWorld(engine.getViewport(), {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top
      })
    )
    show()
  }
  let gesture: { pointer: number; start: Point; moved: boolean } | null = null
  let dragged = false
  palette.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || !event.isPrimary) return
      dragged = false
      gesture = {
        pointer: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        moved: false
      }
      palette.setPointerCapture(event.pointerId)
    },
    options
  )
  palette.addEventListener(
    'pointermove',
    (event) => {
      if (gesture?.pointer !== event.pointerId) return
      if (
        !gesture.moved &&
        Math.hypot(
          event.clientX - gesture.start.x,
          event.clientY - gesture.start.y
        ) < 6
      )
        return
      gesture.moved = true
      proposeAt(event)
    },
    options
  )
  palette.addEventListener(
    'pointerup',
    (event) => {
      if (gesture?.pointer !== event.pointerId) return
      dragged = gesture.moved
      gesture = null
      if (!dragged) return
      const bounds = surface.getBoundingClientRect()
      if (
        event.clientX < bounds.left ||
        event.clientX >= bounds.right ||
        event.clientY < bounds.top ||
        event.clientY >= bounds.bottom
      ) {
        endPreview('Drop cancelled outside the graph.')
        return
      }
      proposeAt(event)
      surface.focus({ preventScroll: true })
    },
    options
  )
  function cancelPointer(event: PointerEvent) {
    if (gesture?.pointer !== event.pointerId) return
    const moved = gesture.moved
    gesture = null
    dragged = true
    if (moved) endPreview('Pointer placement cancelled.')
  }
  palette.addEventListener('pointercancel', cancelPointer, options)
  palette.addEventListener('lostpointercapture', cancelPointer, options)
  palette.addEventListener(
    'click',
    (event) => {
      if (dragged && event.detail !== 0) return
      recipe.propose(initialAnchor)
      show()
      surface.focus({ preventScroll: true })
    },
    options
  )
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button === 0 && recipe.preview()) proposeAt(event)
    },
    options
  )
  const steps: Partial<Record<string, Point>> = {
    ArrowUp: { x: 0, y: -grid },
    ArrowDown: { x: 0, y: grid },
    ArrowLeft: { x: -grid, y: 0 },
    ArrowRight: { x: grid, y: 0 }
  }
  host.addEventListener(
    'keydown',
    (event) => {
      const preview = recipe.preview()
      if (!preview) return
      if (event.key === 'Escape') {
        event.preventDefault()
        gesture = null
        dragged = true
        endPreview('Preview cancelled.')
      } else if (event.target === surface) {
        const step = steps[event.key]
        if (!step && event.key !== 'Enter') return
        event.preventDefault()
        if (step) {
          const from = preview.geometry?.anchor ?? initialAnchor
          recipe.propose({ x: from.x + step.x, y: from.y + step.y })
          show()
        } else if (!event.repeat) confirm()
      }
    },
    options
  )

  place.addEventListener('click', confirm, options)
  cancelButton.addEventListener(
    'click',
    () => endPreview('Preview cancelled.'),
    options
  )
  function replay(action: 'undo' | 'redo') {
    recipe.cancel()
    const result = recipe.history[action]()
    notice = result.ok
      ? result.warning
        ? placementWarnings[result.warning]
        : `${action === 'undo' ? 'Undid' : 'Redid'} relay kit placement.`
      : result.message
    show()
    if (result.ok) (action === 'undo' ? redoButton : undoButton).focus()
  }
  undoButton.addEventListener('click', () => replay('undo'), options)
  redoButton.addEventListener('click', () => replay('redo'), options)
  button('host').addEventListener(
    'click',
    () => {
      const at = store.getNode('gate')?.position
      store.updateNodePosition(
        'gate',
        at?.x === 0 ? { x: -64, y: -32 } : initialAnchor
      )
      notice = 'The host moved the fixed gate.'
      show()
    },
    options
  )

  show()
  return () => {
    controller.abort()
    resize.disconnect()
    recipe.history.dispose()
    engine.destroy()
    host.replaceChildren()
  }
}
