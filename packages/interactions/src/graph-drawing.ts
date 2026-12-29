import type { GraphId } from '@graphspotlight/core'
import type {
  GraphAnnotation,
  GraphAnnotationAnchor,
  GraphAnnotationLayer,
  GraphAnnotations,
  GraphLayerHandle,
  HtmlGraphLayer,
  PickResult,
  ScreenPoint,
  ViewportState,
  WorldPoint
} from '@graphspotlight/renderer'
import {
  focusFromPointer,
  graphScreenPoint,
  screenToWorld
} from '@graphspotlight/renderer/internal'
import { isGraphInputTarget } from './dom.js'
import {
  drawingAt,
  drawingHandles,
  drawingOutline,
  moveDrawing,
  moveDrawingHandle,
  resizeDrawing,
  spanDrawing,
  type DrawingPlace
} from './drawing-shapes.js'

/** `edit` selects, moves and reshapes. The others draw one kind of shape. */
export type GraphDrawingTool =
  'edit' | 'freehand' | 'polygon' | 'ellipse' | 'box' | 'arrow' | 'distance'

/** What the tools use of an engine. */
export interface GraphDrawingHost {
  readonly store: { getNode(id: GraphId): unknown }
  getViewport(): ViewportState
  pick(point: ScreenPoint): PickResult | null
}
export interface GraphDrawingState {
  /** Null while the graph has the pointer. */
  readonly tool: GraphDrawingTool | null
  readonly selectedId: string | null
  /** True from the first press until the drawing is finished or cancelled. */
  readonly isDrawing: boolean
}
/** One finished change. A new drawing has no `before`, a deleted one no `after`. */
export interface GraphDrawingChange {
  readonly id: string
  readonly before?: GraphAnnotation
  readonly after?: GraphAnnotation
}
export interface GraphDrawingOptions {
  readonly engine: GraphDrawingHost
  readonly renderer: { addLayer(layer: HtmlGraphLayer): GraphLayerHandle }
  /** Drawings go here. It changes with every move of the pointer. */
  readonly annotations: GraphAnnotations
  /** The layer that shows the annotations. */
  readonly layer: Pick<GraphAnnotationLayer, 'getResolution'>
  /** `createEditHistory()` from the editing package, for undo and redo. */
  readonly history?: {
    recordChange(
      label: string,
      change: { undo(): boolean; redo(): boolean }
    ): unknown
  }
  /** Names of the steps in the history, for example to translate them. */
  readonly labels?: {
    readonly draw?: string
    readonly change?: string
    readonly remove?: string
  }
  readonly tool?: GraphDrawingTool | null
  /** Of new drawings. A hex color. */
  readonly color?: string
  readonly createId?: () => string
  /** Runs once per finished change, also after undo and redo. */
  readonly onCommit?: (change: GraphDrawingChange) => void
}
export interface GraphDrawing {
  getState(): GraphDrawingState
  onChange(listener: (state: GraphDrawingState) => void): () => void
  /** Null gives the pointer back to the graph. */
  setTool(tool: GraphDrawingTool | null): void
  /** Of new drawings, and of the selected one. */
  setColor(color: string): void
  select(id: string | null): void
  /** Puts a shape in the middle of the view and selects it, without a pointer. */
  add(tool: 'ellipse' | 'box' | 'arrow' | 'distance'): void
  removeSelected(): boolean
  /** Ends an unfinished drawing without a trace. */
  cancel(): boolean
  dispose(): void
}

interface Session {
  readonly id: string
  readonly before: GraphAnnotation | undefined
  /** Null for the keyboard, and between two corners of an area. */
  pointerId: number | null
  readonly start: DrawingPlace
  readonly at: ScreenPoint
  /** The place of a dragged handle. */
  readonly handle?: number
  isMoved: boolean
  points: WorldPoint[]
}

/** The least distance that counts as drawing, in CSS pixels. */
const THRESHOLD = 4
const REACH = 8
const TOUCH_REACH = 18
const STEP = 10
const SVG = 'http://www.w3.org/2000/svg'
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
}

/** An arrow or a distance holds on to the nodes at its ends. */
const connects = (tool: GraphDrawingTool | null) =>
  tool === 'arrow' || tool === 'distance'
const same = (a: GraphAnnotation | undefined, b: GraphAnnotation | undefined) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)
const distance = (a: ScreenPoint, b: ScreenPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y)

let layers = 0

/**
 * Tools to draw on a graph with a mouse, a pen or a finger, and to change
 * drawings later. The drawings are annotations. While a tool other than `edit`
 * is in use, the graph gets no presses, but the wheel still zooms. Two fingers
 * need the tool `null`.
 */
export function attachGraphDrawing(
  container: HTMLElement,
  options: GraphDrawingOptions
): GraphDrawing {
  const { engine, annotations, history, labels = {} } = options
  let tool = options.tool === undefined ? 'freehand' : options.tool
  let color = options.color
  let selectedId: string | null = null
  let session: Session | null = null
  let hasPen = false
  let mark = () => {}
  const listeners = new Set<(state: GraphDrawingState) => void>()

  const getState = (): GraphDrawingState =>
    Object.freeze({ tool, selectedId, isDrawing: session !== null })
  const { cursor } = container.style
  const notify = () => {
    mark()
    container.style.cursor = tool && tool !== 'edit' ? 'crosshair' : cursor
    // `GraphNotes` then leaves all presses to the tool.
    container.toggleAttribute('data-graphspotlight-drawing', tool !== null)
    const state = getState()
    for (const listener of [...listeners]) listener(state)
  }
  const find = (id: string | null) =>
    annotations.getState().annotations.find((item) => item.id === id)

  /** Puts one drawing back to an earlier or later state, at its old place. */
  const swap = (
    id: string,
    next: GraphAnnotation | undefined,
    index: number
  ) => {
    const items = annotations.getState().annotations
    if (next && find(id)) annotations.upsert(next)
    else {
      const others = items.filter((item) => item.id !== id)
      if (next) others.splice(index, 0, next)
      annotations.replace(others)
    }
    if (!next && selectedId === id) selectedId = null
    notify()
  }
  const commit = (
    id: string,
    before: GraphAnnotation | undefined,
    label: string,
    index = annotations
      .getState()
      .annotations.findIndex((item) => item.id === id)
  ) => {
    const after = find(id)
    if (same(before, after)) return
    const go = (
      from: GraphAnnotation | undefined,
      to: GraphAnnotation | undefined
    ) => {
      options.onCommit?.({
        id,
        ...(from && { before: from }),
        ...(to && { after: to })
      })
    }
    const step =
      (from: GraphAnnotation | undefined, to: GraphAnnotation | undefined) =>
      () => {
        if (!same(find(id), from)) return false
        swap(id, to, index)
        go(from, to)
        return true
      }
    history?.recordChange(label, {
      undo: step(after, before),
      redo: step(before, after)
    })
    go(before, after)
  }

  const freshId = () => {
    if (options.createId) return options.createId()
    let number = 1
    while (find(`drawing-${number}`)) number += 1
    return `drawing-${number}`
  }
  /** No more digits than anyone can see, so that saved drawings stay small. */
  const worldAt = (at: ScreenPoint): WorldPoint => {
    const viewport = engine.getViewport()
    const digits = 10 ** Math.max(0, Math.ceil(Math.log10(viewport.zoom * 10)))
    const { x, y } = screenToWorld(viewport, at)
    return {
      x: Math.round(x * digits) / digits,
      y: Math.round(y * digits) / digits
    }
  }
  const placeAt = (at: ScreenPoint, findsNodes: boolean): DrawingPlace => {
    const point = worldAt(at)
    const hit = findsNodes ? engine.pick(at) : null
    // A closed group is on the graph, but not in its data.
    const anchor: GraphAnnotationAnchor =
      hit?.type === 'node' && engine.store.getNode(hit.nodeId)
        ? { type: 'node', id: hit.nodeId }
        : { type: 'world', position: point }
    return { point, anchor }
  }
  const begin = (
    at: ScreenPoint,
    pointerId: number | null,
    before?: GraphAnnotation,
    handle?: number
  ) => {
    const start = placeAt(at, !before && connects(tool))
    session = {
      id: before?.id ?? freshId(),
      before,
      pointerId,
      start,
      at,
      isMoved: false,
      points: before ? [] : [start.point],
      ...(handle !== undefined && { handle })
    }
    if (!before) selectedId = null
    notify()
  }
  const show = (shape: Pick<GraphAnnotation, 'anchor' | 'shape'>) => {
    const { id, before } = session!
    session!.isMoved = true
    annotations.upsert({
      ...(before ?? { id, text: '', ...(color && { color }) }),
      ...shape
    })
    mark()
  }
  const showPoints = (
    type: 'freehand' | 'polygon',
    points: readonly WorldPoint[]
  ) => {
    const [origin] = points
    show({
      anchor: { type: 'world', position: origin },
      shape: {
        type: points.length < 3 ? 'freehand' : type,
        points: points.map(({ x, y }) => ({ x: x - origin.x, y: y - origin.y }))
      }
    })
  }

  const end = (keeps: boolean): boolean => {
    const current = session
    if (!current) return false
    session = null
    const { id, before, isMoved } = current
    if (isMoved) {
      if (keeps)
        commit(
          id,
          before,
          before ? (labels.change ?? 'Change drawing') : (labels.draw ?? 'Draw')
        )
      else {
        swap(id, before, 0)
        return true
      }
    }
    notify()
    return true
  }
  /** A move that the annotations refuse must not leave half a drawing. */
  const attempt = (action: () => void) => {
    try {
      action()
    } catch (error) {
      end(false)
      throw error
    }
  }

  const drag = (at: ScreenPoint, isSquare: boolean) => {
    const { before, handle, start, points } = session!
    const isEnd = before
      ? handle !== undefined && 'to' in (before.shape ?? {})
      : connects(tool)
    const place = placeAt(at, isEnd)
    if (before)
      show(
        handle === undefined
          ? moveDrawing(
              before,
              {
                x: place.point.x - start.point.x,
                y: place.point.y - start.point.y
              },
              engine.getViewport().zoom
            )
          : moveDrawingHandle(before, handle, place, worldAtAnchor(before))
      )
    else if (tool === 'freehand') {
      points.push(place.point)
      showPoints('freehand', points)
    } else if (tool !== 'polygon' && tool !== 'edit' && tool)
      show(spanDrawing(tool, start, place, isSquare))
  }
  const worldAtAnchor = ({ id, anchor }: GraphAnnotation): WorldPoint => {
    if (anchor.type === 'world') return anchor.position
    const at = resolved(id)?.anchor
    return at
      ? screenToWorld(engine.getViewport(), at)
      : engine.getViewport().center
  }
  const resolved = (id: string | null) =>
    options.layer
      .getResolution()
      ?.annotations.find(({ annotation }) => annotation.id === id)

  const finishPolygon = () => {
    const { points } = session!
    if (points.length < 3) return end(false)
    showPoints('polygon', points)
    return end(true)
  }
  const addCorner = (at: ScreenPoint, reach: number) => {
    const { points } = session!
    const point = worldAt(at)
    const isNear = (corner: WorldPoint) =>
      distance(corner, point) * engine.getViewport().zoom <= reach
    // The last corner once more is a double click.
    if (points.length > 1 && (isNear(points[0]) || isNear(points.at(-1)!)))
      return finishPolygon()
    points.push(point)
    return attempt(() => showPoints('polygon', points))
  }

  const own = (event: Event) => {
    event.stopImmediatePropagation()
    event.preventDefault()
  }
  /** After a pen, a finger moves the graph and a resting hand draws nothing. */
  const isForGraph = (event: PointerEvent) =>
    tool === null ||
    (hasPen && event.pointerType === 'touch' && session?.pointerId == null)
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'pen') hasPen = true
    if (isForGraph(event) || !isGraphInputTarget(container, event.target))
      return
    if (session && session.pointerId !== null) return own(event)
    if (event.button !== 0) return
    const at = graphScreenPoint(container, event)
    const reach = event.pointerType === 'touch' ? TOUCH_REACH : REACH
    if (tool === 'edit') {
      end(true)
      const selected = resolved(selectedId)
      const handle = selected
        ? drawingHandles(selected).findIndex(
            (point) => distance(point, at) <= reach
          )
        : -1
      const hit =
        handle >= 0
          ? selected
          : drawingAt(options.layer.getResolution(), at, reach)
      if (!hit) {
        if (selectedId !== null) select(null)
        return
      }
      selectedId = hit.annotation.id
      begin(
        at,
        event.pointerId,
        hit.annotation,
        handle >= 0 ? handle : undefined
      )
    } else if (session) session.pointerId = event.pointerId
    else begin(at, event.pointerId)
    own(event)
    focusFromPointer(container)
    try {
      container.setPointerCapture?.(event.pointerId)
    } catch {
      // Synthetic pointers cannot be captured.
    }
  }
  const onPointerMove = (event: PointerEvent) => {
    if (isForGraph(event) || (tool === 'edit' && !session)) return
    // No hover effects of the graph below a drawing tool.
    if (isGraphInputTarget(container, event.target) || session)
      event.stopImmediatePropagation()
    if (!session) return
    const at = graphScreenPoint(container, event)
    if (tool === 'polygon') {
      // The next side follows the pointer.
      if (session.isMoved || distance(at, session.at) >= THRESHOLD)
        attempt(() => showPoints('polygon', [...session!.points, worldAt(at)]))
      return
    }
    if (event.pointerId !== session.pointerId) return
    if (!session.isMoved && distance(at, session.at) < THRESHOLD) return
    const last = session.points.at(-1)
    attempt(() => {
      if (tool !== 'freehand') return drag(at, event.shiftKey)
      const { zoom } = engine.getViewport()
      // The browser reports a fast stroke in fewer events than it has points.
      const all = event.getCoalescedEvents?.() ?? []
      let previous = last!
      for (const part of all.length ? all : [event]) {
        const point = worldAt(graphScreenPoint(container, part))
        if (distance(point, previous) * zoom < THRESHOLD) continue
        session!.points.push((previous = point))
      }
      if (previous !== last) showPoints('freehand', session!.points)
    })
  }
  const onPointerUp = (event: PointerEvent) => {
    if (!session || event.pointerId !== session.pointerId) return
    event.stopImmediatePropagation()
    if (tool === 'polygon') {
      session.pointerId = null
      if (
        session.points.length > 1 ||
        distance(session.at, graphScreenPoint(container, event)) >= THRESHOLD
      )
        addCorner(
          graphScreenPoint(container, event),
          event.pointerType === 'touch' ? TOUCH_REACH : REACH
        )
      return
    }
    end(true)
  }
  const onPointerCancel = (event: PointerEvent) => {
    if (session && event.pointerId === session.pointerId) {
      event.stopImmediatePropagation()
      end(false)
    }
  }
  /** Clicks of a drawing tool are no clicks on the graph. */
  const onClick = (event: Event) => {
    if (tool && tool !== 'edit' && isGraphInputTarget(container, event.target))
      own(event)
  }
  const onTouchStart = (event: TouchEvent) => {
    // The page must not scroll away below the finger.
    if (session?.pointerId != null && event.cancelable) event.preventDefault()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.target !== container ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return
    const arrow = Object.hasOwn(ARROWS, event.key) ? ARROWS[event.key] : null
    const isRemove = event.key === 'Delete' || event.key === 'Backspace'
    if (session && session.pointerId === null && tool === 'polygon') {
      if (event.key === 'Enter') finishPolygon()
      else if (event.key === 'Escape') end(false)
      else if (isRemove) {
        session.points.pop()
        if (session.points.length < 2) end(false)
        else showPoints('polygon', session.points)
      } else return
    } else if (session && event.key === 'Escape') end(false)
    else if ((session && session.pointerId !== null) || selectedId === null)
      return
    else if (event.key === 'Escape') select(null)
    else if (isRemove) removeSelected()
    else if (arrow) nudge(arrow, event.shiftKey)
    else return
    own(event)
  }
  /** Shift changes the size, as in most drawing programs. */
  const nudge = ([x, y]: readonly [number, number], isResize: boolean) => {
    const now = find(selectedId)
    if (!now) return
    const { zoom } = engine.getViewport()
    const delta = { x: (x * STEP) / zoom, y: (y * STEP) / zoom }
    // A held key is one step in the history. It ends when the key goes up.
    if (!session) begin({ x: 0, y: 0 }, null, now)
    attempt(() =>
      show(isResize ? resizeDrawing(now, delta) : moveDrawing(now, delta, zoom))
    )
  }
  const onKeyEnd = () => {
    if (session?.before && session.pointerId === null) end(true)
  }

  const select = (id: string | null) => {
    end(false)
    const next = id !== null && find(id) ? id : null
    if (next === selectedId) return
    selectedId = next
    notify()
  }
  const removeSelected = () => {
    const before = find(selectedId)
    if (!before) return false
    end(false)
    const index = annotations.getState().annotations.indexOf(before)
    annotations.remove(before.id)
    selectedId = null
    commit(before.id, before, labels.remove ?? 'Delete drawing', index)
    notify()
    return true
  }

  const overlay = options.renderer.addLayer({
    id: `graph-drawing-${(layers += 1)}`,
    type: 'html',
    input: 'pass-through',
    // An HTML layer is in no export, unlike marks on the Canvas.
    mount(root) {
      const svg = root.ownerDocument.createElementNS(SVG, 'svg')
      svg.setAttribute('aria-hidden', 'true')
      svg.style.cssText = 'position:absolute;overflow:visible'
      root.append(svg)
      mark = () => {
        svg.replaceChildren()
        const selected = selectedId === null ? null : resolved(selectedId)
        if (!selected?.center) return
        const add = (name: string, attributes: Record<string, unknown>) => {
          const element = root.ownerDocument.createElementNS(SVG, name)
          for (const [key, value] of Object.entries(attributes))
            element.setAttribute(key, String(value))
          svg.append(element)
        }
        const { points, isClosed } = drawingOutline(selected)
        add(isClosed ? 'polygon' : 'polyline', {
          points: points.map(({ x, y }) => `${x},${y}`).join(' '),
          fill: 'none',
          stroke: '#1d4ed8',
          'stroke-width': 6,
          'stroke-opacity': 0.35,
          'stroke-linejoin': 'round'
        })
        for (const { x, y } of drawingHandles(selected))
          add('rect', {
            x: x - 5,
            y: y - 5,
            width: 10,
            height: 10,
            fill: '#ffffff',
            stroke: '#1d4ed8',
            'stroke-width': 2
          })
      }
    },
    update: () => mark()
  })
  const controller = new AbortController()
  const { signal } = controller
  const listen = (
    type: string,
    listener: (event: never) => void,
    passive?: false
  ) =>
    container.addEventListener(type, listener as EventListener, {
      capture: true,
      signal,
      ...(passive === false && { passive })
    })
  listen('pointerdown', onPointerDown)
  listen('pointermove', onPointerMove)
  listen('pointerup', onPointerUp)
  listen('pointercancel', onPointerCancel)
  listen('lostpointercapture', onPointerCancel)
  listen('click', onClick)
  listen('dblclick', onClick)
  listen('touchstart', onTouchStart, false)
  listen('keydown', onKeyDown)
  listen('keyup', onKeyEnd)
  listen('blur', onKeyEnd)
  const unsubscribe = annotations.subscribe(() => {
    if (selectedId !== null && !find(selectedId)) {
      selectedId = null
      queueMicrotask(notify)
    }
  })

  notify()
  return Object.freeze({
    getState,
    onChange(listener: (state: GraphDrawingState) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setTool(next: GraphDrawingTool | null) {
      if (next === tool) return
      end(false)
      tool = next
      if (next !== 'edit') selectedId = null
      notify()
    },
    setColor(next: string) {
      color = next
      const before = find(selectedId)
      if (!before) return
      annotations.upsert({ ...before, color: next })
      commit(before.id, before, labels.change ?? 'Change drawing')
    },
    select,
    add(kind: 'ellipse' | 'box' | 'arrow' | 'distance') {
      end(false)
      const { width, height } = engine.getViewport()
      const place = (part: number) =>
        placeAt({ x: width / 2 + part * 80, y: height / 2 + part * 40 }, false)
      const id = freshId()
      annotations.upsert({
        id,
        text: '',
        ...(color && { color }),
        ...spanDrawing(kind, place(-1), place(1), false)
      })
      commit(id, undefined, labels.draw ?? 'Draw')
      tool = 'edit'
      selectedId = id
      notify()
    },
    removeSelected,
    cancel: () => end(false),
    dispose() {
      end(false)
      controller.abort()
      unsubscribe()
      overlay.dispose()
      mark = () => {}
      listeners.clear()
      container.removeAttribute('data-graphspotlight-drawing')
      container.style.cursor = cursor
    }
  })
}
