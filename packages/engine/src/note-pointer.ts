import type {
  GraphAnnotation,
  GraphAnnotationLayer,
  ResolvedGraphAnnotation,
  ScreenPoint
} from '@graphspotlight/renderer'
import { graphScreenPoint } from '@graphspotlight/renderer/internal'

/** A press that moves further is a drag. */
const MAX_PRESS_PX = 5

export interface NotePointerActions {
  readonly layer: () => GraphAnnotationLayer
  readonly canDrag: () => boolean
  press(annotation: GraphAnnotation): void
  /** `by` counts from where the note was, in CSS pixels. */
  drag(from: GraphAnnotation, by: ScreenPoint): void
}

/** The topmost note or badge at a place. */
function noteAt(
  layer: GraphAnnotationLayer,
  at: ScreenPoint
): ResolvedGraphAnnotation | undefined {
  return layer
    .getResolution()
    ?.annotations.filter(
      ({ status, center, textLayout, annotation }) =>
        status === 'visible' &&
        (annotation.text !== '' || !annotation.shape) &&
        Math.abs(at.x - center!.x) <= textLayout!.width / 2 &&
        Math.abs(at.y - center!.y) <= textLayout!.height / 2
    )
    .at(-1)
}

/**
 * Lets people press and drag the notes in the graph. The graph gets every other
 * press, and all of them while a drawing tool is in use.
 */
export function attachNotePointer(
  surface: HTMLElement,
  actions: NotePointerActions
): () => void {
  const controller = new AbortController()
  let held: {
    readonly pointerId: number
    readonly note: ResolvedGraphAnnotation
    readonly from: ScreenPoint
    isMoved: boolean
  } | null = null
  /** The click that follows a press on a note is not for the graph either. */
  let ownsClick = false

  const isDrawing = (target: EventTarget | null) =>
    target === surface || (target as Element | null)?.localName === 'canvas'
  const own = (event: Event) => {
    event.stopImmediatePropagation()
    event.preventDefault()
  }
  const listen = <Name extends keyof HTMLElementEventMap>(
    name: Name,
    listener: (event: HTMLElementEventMap[Name]) => void
  ) =>
    surface.addEventListener(name, listener, {
      capture: true,
      signal: controller.signal
    })

  listen('pointerdown', (event) => {
    ownsClick = false
    if (held) {
      // A second finger zooms the graph.
      held = null
      return
    }
    if (
      event.button !== 0 ||
      event.shiftKey ||
      !isDrawing(event.target) ||
      surface.hasAttribute('data-graphspotlight-drawing')
    )
      return
    const from = graphScreenPoint(surface, event)
    const note = noteAt(actions.layer(), from)
    if (!note) return
    held = { pointerId: event.pointerId, note, from, isMoved: false }
    ownsClick = true
    own(event)
    try {
      surface.setPointerCapture?.(event.pointerId)
    } catch {
      // Synthetic pointers cannot be captured.
    }
  })
  listen('pointermove', (event) => {
    if (!held || event.pointerId !== held.pointerId) return
    own(event)
    const { note, from } = held
    const at = graphScreenPoint(surface, event)
    const by = { x: at.x - from.x, y: at.y - from.y }
    held.isMoved ||= Math.hypot(by.x, by.y) > MAX_PRESS_PX
    // A badge has its place at the corner of its node.
    if (held.isMoved && !note.isBadge && actions.canDrag())
      actions.drag(note.annotation, by)
  })
  listen('pointerup', (event) => {
    if (!held || event.pointerId !== held.pointerId) return
    own(event)
    const { note, isMoved } = held
    held = null
    if (!isMoved) actions.press(note.annotation)
  })
  listen('pointercancel', () => {
    held = null
  })
  for (const name of ['click', 'dblclick'] as const)
    listen(name, (event) => {
      if (ownsClick && isDrawing(event.target)) own(event)
    })
  return () => controller.abort()
}
