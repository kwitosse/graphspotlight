import {
  getSourceNodeSize,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type GraphBatchOperation,
  type GraphId,
  type GraphNode,
  type GraphSnapshot,
  type GraphStore,
  type Point
} from '@graphspotlight/core'
import {
  createPortAnchorResolver,
  createPortModel
} from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  worldToScreen,
  type ViewportState
} from '@graphspotlight/renderer'

type Size = { readonly width: number; readonly height: number }
type Limits = { readonly min: Size; readonly max: Size }
type Body = Size & { readonly id: GraphId; readonly position: Point }
type CapturedBody = Body & {
  readonly source: GraphNode
  readonly limits: Limits
}

export interface ResizeSelection {
  readonly version: number
  readonly anchor: Point
  readonly corner: Point
  readonly bodies: readonly CapturedBody[]
  readonly lower: number
  readonly upper: number
}

export interface ResizeProposal {
  readonly selection: ResizeSelection
  readonly scale: number
  readonly bodies: readonly Body[]
}

/** The host supplies limits only for explicitly supported source rectangles. */
export function captureResizeSelection(
  snapshot: GraphSnapshot,
  ids: readonly GraphId[],
  limits: ReadonlyMap<GraphId, Limits>
): ResizeSelection | null {
  if (ids.length < 2 || new Set(ids).size !== ids.length) return null
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  let lower = 0,
    upper = Infinity
  const bodies: CapturedBody[] = []
  for (const id of ids) {
    const node = snapshot.nodes.find((item) => item.id === id)
    const size = node && getSourceNodeSize(node.attributes)
    const rule = limits.get(id)
    if (!node?.position || !size || !rule) return null
    const { width, height } = size
    const { x, y } = node.position
    const { min, max } = rule
    if (
      ![x, y, min.width, min.height, max.width, max.height].every(
        Number.isFinite
      ) ||
      min.width <= 0 ||
      min.height <= 0 ||
      min.width > width ||
      min.height > height ||
      max.width < width ||
      max.height < height
    )
      return null

    left = Math.min(left, x - width / 2)
    top = Math.min(top, y - height / 2)
    right = Math.max(right, x + width / 2)
    bottom = Math.max(bottom, y + height / 2)
    lower = Math.max(lower, min.width / width, min.height / height)
    upper = Math.min(upper, max.width / width, max.height / height)
    bodies.push({
      id,
      width,
      height,
      position: { x, y },
      source: node,
      limits: { min: { ...min }, max: { ...max } }
    })
  }
  if (
    ![left, top, right, bottom, lower, upper, right - left, bottom - top].every(
      Number.isFinite
    ) ||
    lower <= 0 ||
    !(right > left && bottom > top)
  )
    return null
  return {
    version: snapshot.version,
    anchor: { x: left, y: top },
    corner: { x: right, y: bottom },
    bodies,
    lower,
    upper
  }
}

/** A single positive scale preserves proportions and the opposite frame corner. */
export function proposeSelectionResize(
  selection: ResizeSelection,
  requested: number
): ResizeProposal | null {
  if (!Number.isFinite(requested)) return null
  const scale = Math.min(selection.upper, Math.max(selection.lower, requested))
  const { anchor, corner } = selection
  if (
    !Number.isFinite(anchor.x + (corner.x - anchor.x) * scale) ||
    !Number.isFinite(anchor.y + (corner.y - anchor.y) * scale)
  )
    return null
  // The common scale gives the geometry. Bound multiplication roundoff at
  // the size limits so the host never persists an out-of-range dimension.
  const sizeAt = (size: number, min: number, max: number) =>
    Math.min(max, Math.max(min, size * scale))
  const bodies = selection.bodies.map((body) => ({
    id: body.id,
    width: sizeAt(body.width, body.limits.min.width, body.limits.max.width),
    height: sizeAt(body.height, body.limits.min.height, body.limits.max.height),
    position:
      scale === 1
        ? body.position
        : {
            x: anchor.x + (body.position.x - anchor.x) * scale,
            y: anchor.y + (body.position.y - anchor.y) * scale
          }
  }))
  if (
    bodies.some(
      ({ width, height, position }) =>
        ![width, height, position.x, position.y].every(Number.isFinite) ||
        width <= 0 ||
        height <= 0
    )
  )
    return null
  return { selection, scale, bodies }
}

type ResizeStep = {
  readonly graphRevision: number
  readonly before: readonly Body[]
  readonly after: readonly Body[]
}

const resizeMessages = {
  applied: 'Scaled the selection in one edit.',
  unchanged: 'The selection is unchanged.',
  stale: 'The graph changed. Start a new preview.',
  busy: 'Another resize is still publishing.',
  empty: 'No resize to replay.',
  conflict:
    'The stored resize no longer matches the current positions or sizes.',
  'committed-conflict':
    'The resize batch committed, then a host edit changed its geometry. Review the current graph before replaying.',
  'observer-error':
    'The resize batch committed, but a host observer failed. Check the current graph before continuing.'
} as const

type ResizeOutcome = keyof typeof resizeMessages

/** History for source sizes and centers owned by this host recipe. */
export function createSelectionResizeHistory<N, E>(store: GraphStore<N, E>) {
  const undoStack: ResizeStep[] = []
  const redoStack: ResizeStep[] = []
  const listeners = new Set<(state: ReturnType<typeof getState>) => void>()
  let publishing = false

  function getState() {
    return { undoCount: undoStack.length, redoCount: redoStack.length }
  }

  function matches(step: ResizeStep, bodies: readonly Body[]) {
    return (
      store.getGraphReplacementVersion() === step.graphRevision &&
      bodies.every(({ id, width, height, position }) => {
        const current = store.getNode(id)
        const size = current && getSourceNodeSize(current.attributes)
        return (
          current?.position?.x === position.x &&
          current.position.y === position.y &&
          size?.width === width &&
          size.height === height
        )
      })
    )
  }

  function publish(
    step: ResizeStep,
    bodies: readonly Body[],
    version: number,
    label: string,
    record: () => void
  ): ResizeOutcome {
    const operations: GraphBatchOperation<N, E>[] = []
    for (const { id, width, height, position } of bodies) {
      const size = getSourceNodeSize(store.getNode(id)!.attributes)!
      operations.push(
        {
          type: 'update-node-attributes',
          id,
          attributes: {
            [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { ...size, width, height }
          }
        },
        { type: 'update-node-position', id, position: { ...position } }
      )
    }

    publishing = true
    try {
      let observerFailed = false
      if (store.getVersion() !== version) return 'stale'
      try {
        store.applyBatch(operations, { id: label })
      } catch (error) {
        // The store advances its version before notifying batch observers.
        if (store.getVersion() === version) throw error
        observerFailed = true
      }

      record()
      for (const listener of [...listeners]) {
        try {
          listener(getState())
        } catch {
          observerFailed = true
        }
      }
      if (!matches(step, bodies)) return 'committed-conflict'
      return observerFailed ? 'observer-error' : 'applied'
    } finally {
      publishing = false
    }
  }

  function apply(proposal: ResizeProposal): ResizeOutcome {
    if (publishing) return 'busy'
    const { selection } = proposal
    if (
      store.getVersion() !== selection.version ||
      selection.bodies.some(({ id, source }) => store.getNode(id) !== source)
    )
      return 'stale'
    if (proposal.scale === 1) return 'unchanged'

    const copyBody = ({ id, width, height, position }: Body): Body => ({
      id,
      width,
      height,
      position: { ...position }
    })
    const step = {
      graphRevision: store.getGraphReplacementVersion(),
      before: selection.bodies.map(copyBody),
      after: proposal.bodies.map(copyBody)
    }
    return publish(
      step,
      step.after,
      selection.version,
      'graphora-history:Scale selected rectangles',
      () => {
        if (undoStack.at(-1)?.graphRevision !== step.graphRevision)
          undoStack.length = 0
        undoStack.push(step)
        if (undoStack.length > 100) undoStack.shift()
        redoStack.length = 0
      }
    )
  }

  function replay(direction: 'undo' | 'redo'): ResizeOutcome {
    if (publishing) return 'busy'
    const undoing = direction === 'undo'
    const from = undoing ? undoStack : redoStack
    const to = undoing ? redoStack : undoStack
    const step = from.at(-1)
    if (!step) return 'empty'
    const version = store.getVersion()
    const expected = undoing ? step.after : step.before
    if (!matches(step, expected)) return 'conflict'
    return publish(
      step,
      undoing ? step.before : step.after,
      version,
      'graphora-history:' + direction,
      () => {
        from.pop()
        to.push(step)
      }
    )
  }

  return {
    getState,
    apply,
    undo: () => replay('undo'),
    redo: () => replay('redo'),
    onChange(listener: (state: ReturnType<typeof getState>) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      listeners.clear()
    }
  }
}

export const resizeFixture = [
  {
    id: 'source',
    label: 'Source',
    position: { x: -88, y: -34 },
    size: { width: 64, height: 40 },
    min: { width: 48, height: 28 },
    max: { width: 96, height: 56 },
    port: { id: 'out', side: 'right', offset: 0.25 }
  },
  {
    id: 'relay',
    label: 'Relay',
    position: { x: 30, y: 28 },
    size: { width: 46, height: 50 },
    min: { width: 32, height: 40 },
    max: { width: 69, height: 75 },
    port: { id: 'in', side: 'left', offset: 0.65 }
  }
] as const

export type ResizeReport = ReturnType<
  ReturnType<typeof mountSelectionResize>['state']
>

export function mountSelectionResize(
  surface: HTMLElement,
  handle: HTMLButtonElement,
  publish: (report: ResizeReport) => void
) {
  const renderer = new CanvasGraphRenderer()
  const ports = createPortModel()
  const engine = createGraphEngine({
    renderer,
    edgeAnchors: createPortAnchorResolver(ports),
    theme: {
      node: {
        shape: 'rounded-rect',
        radius: 13,
        fill: '#d8ebe7',
        stroke: '#28515c',
        strokeWidth: 2
      },
      edge: { stroke: '#4a6174', strokeWidth: 2 },
      label: { fontSize: 13, fill: '#183748' }
    },
    graph: {
      nodes: [
        ...resizeFixture.map(({ id, label, position, size, port }) => ({
          id,
          label,
          position,
          attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size, ports: [port] }
        })),
        {
          id: 'fixed',
          label: 'Outside selection',
          position: { x: 105, y: -57 }
        }
      ],
      edges: [
        {
          id: 'delivery',
          source: 'source',
          target: 'relay',
          directed: true,
          attributes: { sourcePort: 'out', targetPort: 'in' }
        },
        { id: 'external', source: 'relay', target: 'fixed', directed: true }
      ]
    }
  })
  const store = engine.store
  const history = createSelectionResizeHistory(store)
  const limits = new Map<GraphId, Limits>(
    resizeFixture.map(({ id, min, max }) => [id, { min, max }])
  )
  const owner = new AbortController()
  const signal = owner.signal
  let selected: GraphId[] = resizeFixture.map(({ id }) => id)
  let proposal: ResizeProposal | null = null
  let pointer: { id: number; start: Point; view: ViewportState } | undefined
  let message = 'Choose at least two scalable rectangles.'
  let batches = 0
  const stopBatch = store.on('graph:batch-applied', () => {
    batches++
  })
  const capture = () =>
    captureResizeSelection(store.snapshot(), selected, limits)

  function frame() {
    const selection = proposal?.selection ?? capture()
    if (!selection) return null
    const { anchor, corner } = selection
    const scale = proposal?.scale ?? 1
    return {
      anchor,
      corner: {
        x: anchor.x + (corner.x - anchor.x) * scale,
        y: anchor.y + (corner.y - anchor.y) * scale
      }
    }
  }

  function positionHandle() {
    const outline = frame()
    handle.hidden = !outline
    if (!outline) return
    const point = worldToScreen(engine.getViewport(), outline.corner)
    handle.style.left = point.x + 'px'
    handle.style.top = point.y + 'px'
  }

  const layer = renderer.addLayer({
    id: 'selection-resize-preview',
    type: 'canvas',
    order: 'overlay',
    coordinates: 'screen',
    draw(ctx, { worldToScreen }) {
      const outline = frame()
      if (!outline) return
      const left = worldToScreen(outline.anchor)
      const right = worldToScreen(outline.corner)
      ctx.save()
      ctx.strokeStyle = '#a34b1d'
      ctx.lineWidth = 2
      ctx.setLineDash([5, 4])
      ctx.strokeRect(left.x, left.y, right.x - left.x, right.y - left.y)
      ctx.setLineDash([])
      ctx.fillStyle = '#a34b1d'
      ctx.fillRect(left.x - 3, left.y - 3, 6, 6)
      ctx.strokeStyle = '#255b69'
      for (const body of proposal?.bodies ?? []) {
        const a = worldToScreen({
          x: body.position.x - body.width / 2,
          y: body.position.y - body.height / 2
        })
        const b = worldToScreen({
          x: body.position.x + body.width / 2,
          y: body.position.y + body.height / 2
        })
        ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y)
      }
      ctx.restore()
    }
  })

  function state() {
    return {
      message,
      selected,
      frame: frame(),
      version: store.getVersion(),
      batches,
      undoCount: history.getState().undoCount,
      redoCount: history.getState().redoCount,
      nodes: store.getNodes().map(({ id, position, attributes }) => ({
        id,
        position,
        size: getSourceNodeSize(attributes)
      })),
      edges: store.getEdges().map(({ id, source, target, attributes }) => ({
        id,
        source,
        target,
        ports: ports.getEdgePorts({ attributes })
      })),
      draft: proposal && { scale: proposal.scale, bodies: proposal.bodies }
    }
  }

  function show(next: string) {
    message = next
    positionHandle()
    engine.invalidateRender()
    publish(state())
  }

  function release() {
    const owned = pointer
    pointer = undefined
    if (owned && handle.hasPointerCapture(owned.id))
      handle.releasePointerCapture(owned.id)
  }

  function finish(commit: boolean, reason = 'Preview cancelled.') {
    const pending = proposal
    proposal = null
    release()
    if (!pending) return
    if (!commit) return show(reason)
    show(resizeMessages[history.apply(pending)])
  }

  function preview(selection: ResizeSelection, scale: number) {
    proposal = proposeSelectionResize(selection, scale)
    if (!proposal) {
      release()
      return show('The requested geometry is outside this recipe.')
    }
    show('Preview at ' + Math.round(proposal.scale * 100) + '%.')
  }

  function move(event: PointerEvent) {
    if (!pointer || !proposal || event.pointerId !== pointer.id) return
    const view = engine.getViewport()
    const startView = pointer.view
    if (
      view.width !== startView.width ||
      view.height !== startView.height ||
      view.zoom !== startView.zoom ||
      view.center.x !== startView.center.x ||
      view.center.y !== startView.center.y
    ) {
      finish(false, 'The viewport changed. Start a new preview.')
      return
    }
    const { selection } = proposal
    const screenX = event.clientX - pointer.start.x
    const screenY = event.clientY - pointer.start.y
    // Touch down/up may round the same tap differently. A small movement
    // threshold keeps a tap on the handle from creating a history entry.
    if (Math.hypot(screenX, screenY) < 3) {
      preview(selection, 1)
      return
    }
    const dx = selection.corner.x - selection.anchor.x
    const dy = selection.corner.y - selection.anchor.y
    const length = Math.hypot(dx, dy)
    const progress =
      (screenX * (dx / length) + screenY * (dy / length)) / (length * view.zoom)
    preview(selection, 1 + progress)
  }

  handle.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary || event.button !== 0 || pointer) return
      const selection = capture()
      if (!selection) return
      event.preventDefault()
      const view = engine.getViewport()
      handle.setPointerCapture(event.pointerId)
      pointer = {
        id: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        view
      }
      handle.focus({ preventScroll: true })
      preview(selection, 1)
    },
    { signal }
  )
  handle.addEventListener('pointermove', move, { signal })
  handle.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId !== pointer?.id) return
      move(event)
      if (pointer) finish(true)
    },
    { signal }
  )
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    handle.addEventListener(
      type,
      (event) => {
        if (event.pointerId === pointer?.id) finish(false)
      },
      { signal }
    )

  handle.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey)
        return
      if (event.key === 'Escape' && proposal) {
        event.preventDefault()
        finish(false)
      } else if (event.key === 'Enter' && !pointer && proposal) {
        event.preventDefault()
        finish(true)
      } else if (
        !pointer &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
      ) {
        const selection = proposal?.selection ?? capture()
        if (!selection) return
        event.preventDefault()
        const direction =
          event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
        preview(
          selection,
          Math.round(((proposal?.scale ?? 1) + direction * 0.1) * 100) / 100
        )
      }
    },
    { signal }
  )
  surface.ownerDocument.defaultView?.addEventListener(
    'blur',
    () => finish(false),
    { signal }
  )

  function setSelected(id: GraphId, checked: boolean) {
    if (!limits.has(id)) return
    finish(false)
    selected = checked
      ? [...new Set([...selected, id])]
      : selected.filter((key) => key !== id)
    engine.setInteractionState({ selectedNodeIds: selected })
    show(
      selected.length === 2
        ? 'Drag the frame handle or use its arrow keys.'
        : 'Select both scalable rectangles.'
    )
  }

  engine.mount(surface)
  engine.setViewport({ zoom: 0.76 })
  engine.setInteractionState({ selectedNodeIds: selected })
  const stopHandle = engine.onLifecycle('render:after', positionHandle)
  const detachInput = attachGraphInput(surface, engine, renderer, {
    policy: {
      drag: false,
      pan: false,
      zoom: false,
      touchOwnership: 'graph',
      selection: false
    },
    onClick(picked) {
      if (picked?.type === 'node')
        setSelected(picked.nodeId, !selected.includes(picked.nodeId))
    }
  })
  show('Drag the frame handle or use its arrow keys.')

  return {
    state,
    setSelected,
    undo() {
      finish(false)
      const result = history.undo()
      show(
        result === 'applied'
          ? 'Undid the selection resize.'
          : resizeMessages[result]
      )
    },
    redo() {
      finish(false)
      const result = history.redo()
      show(
        result === 'applied'
          ? 'Redid the selection resize.'
          : resizeMessages[result]
      )
    },
    hostMove() {
      const point = store.getNode('fixed')!.position!
      store.updateNodePosition('fixed', { x: point.x, y: point.y + 5 })
      show('The host moved Outside selection.')
    },
    svg() {
      return renderer.exportSvg({ scope: 'viewport', layers: 'none' })
    },
    destroy() {
      owner.abort()
      release()
      stopHandle()
      stopBatch()
      detachInput()
      layer.dispose()
      history.dispose()
      engine.destroy()
    }
  }
}
