import type { GraphId } from '@graphspotlight/core'
import type {
  GraphAnnotation,
  GraphAnnotationAnchor,
  GraphAnnotations,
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
import { spanDrawing, type DrawingPlace } from './drawing-shapes.js'

export type GraphDrawingTool =
  'freehand' | 'polygon' | 'ellipse' | 'box' | 'arrow' | 'distance'

/** What the tools use of an engine. */
export interface GraphDrawingHost {
  readonly store: { getNode(id: GraphId): unknown }
  getViewport(): ViewportState
  pick(point: ScreenPoint): PickResult | null
}
export interface GraphDrawingState {
  /** Null while the graph has the pointer. */
  readonly tool: GraphDrawingTool | null
  /** True from the first press until the drawing is finished or cancelled. */
  readonly isDrawing: boolean
}
/** One finished change. A new drawing has no `before`, a removed one no `after`. */
export interface GraphDrawingChange {
  readonly id: string
  readonly before?: GraphAnnotation
  readonly after?: GraphAnnotation
}
export interface GraphDrawingOptions {
  readonly engine: GraphDrawingHost
  /** Drawings go here. It changes with every move of the pointer. */
  readonly annotations: GraphAnnotations
  /** `createEditHistory()` from the editing package, for undo and redo. */
  readonly history?: {
    recordChange(
      label: string,
      change: { undo(): boolean; redo(): boolean }
    ): unknown
  }
  /** Names of the steps in the history, for example to translate them. */
  readonly labels?: { readonly draw?: string }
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
  /** Of new drawings. */
  setColor(color: string): void
  /** Puts a shape in the middle of the view, without a pointer. */
  add(tool: 'ellipse' | 'box' | 'arrow' | 'distance'): void
  /** Ends an unfinished drawing without a trace. */
  cancel(): boolean
  dispose(): void
}

interface Session {
  readonly id: string
  /** Null between two corners of an area. */
  pointerId: number | null
  readonly start: DrawingPlace
  readonly at: ScreenPoint
  isMoved: boolean
  points: WorldPoint[]
}

/** The least distance that counts as drawing, in CSS pixels. */
const THRESHOLD = 4
const REACH = 8
const TOUCH_REACH = 18
/** An arrow or a distance holds on to the nodes at its ends. */
const connects = (tool: GraphDrawingTool | null) =>
  tool === 'arrow' || tool === 'distance'
const same = (a: GraphAnnotation | undefined, b: GraphAnnotation | undefined) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)
const distance = (a: ScreenPoint, b: ScreenPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Tools to draw on a graph with a mouse, a pen or a finger. The drawings are
 * annotations. While a tool is in use, the graph gets no presses, but the wheel
 * still zooms. Two fingers need the tool `null`.
 */
export function attachGraphDrawing(
  container: HTMLElement,
  options: GraphDrawingOptions
): GraphDrawing {
  const { engine, annotations, history, labels = {} } = options
  let tool = options.tool === undefined ? 'freehand' : options.tool
  let color = options.color
  let session: Session | null = null
  let hasPen = false
  const listeners = new Set<(state: GraphDrawingState) => void>()

  const getState = (): GraphDrawingState =>
    Object.freeze({ tool, isDrawing: session !== null })
  const { cursor } = container.style
  const notify = () => {
    container.style.cursor = tool ? 'crosshair' : cursor
    const state = getState()
    for (const listener of [...listeners]) listener(state)
  }
  const find = (id: string) =>
    annotations.getState().annotations.find((item) => item.id === id)

  const put = (id: string, drawing: GraphAnnotation | undefined) => {
    if (drawing) annotations.upsert(drawing)
    else annotations.remove(id)
  }
  const commit = (id: string) => {
    const drawn = find(id)
    const go = (
      before: GraphAnnotation | undefined,
      after: GraphAnnotation | undefined
    ) =>
      options.onCommit?.({
        id,
        ...(before && { before }),
        ...(after && { after })
      })
    const step =
      (
        before: GraphAnnotation | undefined,
        after: GraphAnnotation | undefined
      ) =>
      () => {
        if (!same(find(id), before)) return false
        put(id, after)
        go(before, after)
        return true
      }
    history?.recordChange(labels.draw ?? 'Draw', {
      undo: step(drawn, undefined),
      redo: step(undefined, drawn)
    })
    go(undefined, drawn)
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
  const begin = (at: ScreenPoint, pointerId: number) => {
    const start = placeAt(at, connects(tool))
    session = {
      id: freshId(),
      pointerId,
      start,
      at,
      isMoved: false,
      points: [start.point]
    }
    notify()
  }
  const show = (shape: Pick<GraphAnnotation, 'anchor' | 'shape'>) => {
    session!.isMoved = true
    annotations.upsert({
      id: session!.id,
      text: '',
      ...(color && { color }),
      ...shape
    })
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
    if (current.isMoved) {
      if (keeps) commit(current.id)
      else put(current.id, undefined)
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
    if (tool && tool !== 'freehand' && tool !== 'polygon')
      show(
        spanDrawing(tool, session!.start, placeAt(at, connects(tool)), isSquare)
      )
  }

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
    if (session) session.pointerId = event.pointerId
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
    if (isForGraph(event)) return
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
    if (tool && isGraphInputTarget(container, event.target)) own(event)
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
    if (!session) return
    if (session.pointerId === null && tool === 'polygon') {
      if (event.key === 'Enter') finishPolygon()
      else if (event.key === 'Escape') end(false)
      else if (event.key === 'Delete' || event.key === 'Backspace') {
        session.points.pop()
        if (session.points.length < 2) end(false)
        else showPoints('polygon', session.points)
      } else return
    } else if (event.key === 'Escape') end(false)
    else return
    own(event)
  }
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
      notify()
    },
    setColor(next: string) {
      color = next
    },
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
      commit(id)
    },
    cancel: () => end(false),
    dispose() {
      end(false)
      controller.abort()
      listeners.clear()
      container.style.cursor = cursor
    }
  })
}
