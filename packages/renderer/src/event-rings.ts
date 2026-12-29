import type { GraphId } from '@graphspotlight/core'
import type { RenderSnapshot } from './contract.js'
import { renderNodesByKey } from './edge-geometry.js'
import type { GraphLayer, GraphLayerHandle } from './layers.js'
import { nodeExtent, nodeZoom, paintedNodeShape } from './node-shapes.js'
import { PresentationEnvironment } from './presentation-environment.js'
import type { GraphSvgPrimitive } from './svg-primitives.js'
import { rejectUnknownKeys } from './unknown-key.js'
import { worldToScreen, type ScreenPoint, type WorldPoint } from './viewport.js'

export interface EventMarkLook {
  /** Any CSS color. Defaults to a red that shows on light and dark. */
  readonly color?: string
  /** How far the ring spreads, in CSS pixels. Defaults to 24. */
  readonly spread?: number
}

/** An event at a node, or at a place `at` in the graph or on the map. */
export type EventMark<Place = WorldPoint> = EventMarkLook &
  (
    | { readonly nodeId: GraphId; readonly at?: undefined }
    | { readonly at: Place; readonly nodeId?: undefined }
  )

export interface EventRingsOptions<Place = WorldPoint> {
  readonly marks: readonly EventMark<Place>[]
  /**
   * Turns the place of a mark into a point in CSS pixels. By default places are
   * graph coordinates. On a map, pass `projectGeo` of its adapter. Null hides
   * the mark.
   */
  readonly project?: (place: Place) => ScreenPoint | null
  /** `static` stops the spreading rings, for example for a pause button. */
  readonly motion?: 'auto' | 'static'
  /** Time that one ring takes to spread. Defaults to 1800. */
  readonly durationMs?: number
  /** Defaults to `event-rings`. A second set of rings needs another one. */
  readonly id?: string
}

export interface EventRings<Place = WorldPoint> {
  /** Changes only the given options. */
  update(options: Partial<Omit<EventRingsOptions<Place>, 'id'>>): void
  dispose(): void
}

/** The part of a renderer that the rings need. */
export interface EventRingsRenderer<NodeData = unknown, EdgeData = unknown> {
  addLayer(layer: GraphLayer<NodeData, EdgeData>): GraphLayerHandle
}

const COLOR = '#e5484d'
const SPREAD = 24
const DURATION = 1800
/** From the body of the node to the ring that stays. */
const GAP = 3
const LINE = 2
/** The ring around a place without a node. */
const PLACE_RADIUS = 5

interface PlacedRing extends ScreenPoint {
  /** Half the size of the ring that stays. */
  readonly halfWidth: number
  readonly halfHeight: number
  /** Radius of its corners. */
  readonly corner: number
  readonly spread: number
  readonly color: string
}

const optionKeys = ['marks', 'project', 'motion', 'durationMs', 'id']

function check<Place>(options: EventRingsOptions<Place>): void {
  rejectUnknownKeys('Event ring options', options, optionKeys)
  const { marks, motion = 'auto', durationMs = DURATION, project } = options
  if (!Array.isArray(marks))
    throw new TypeError('The marks of event rings must be a list.')
  if (motion !== 'auto' && motion !== 'static')
    throw new TypeError("The motion of event rings is 'auto' or 'static'.")
  if (!(durationMs > 0 && Number.isFinite(durationMs)))
    throw new RangeError('durationMs of event rings must be above 0.')
  if (project !== undefined && typeof project !== 'function')
    throw new TypeError('project of event rings must be a function.')
  for (const mark of marks as readonly EventMark<Place>[]) {
    rejectUnknownKeys('An event mark', mark, [
      'nodeId',
      'at',
      'color',
      'spread'
    ])
    if ((mark.nodeId === undefined) === (mark.at === undefined))
      throw new TypeError(
        'An event mark needs either a nodeId or a place `at`.'
      )
    const { spread = SPREAD } = mark
    if (!(spread >= 0 && Number.isFinite(spread)))
      throw new RangeError('The spread of an event mark must be 0 or more.')
  }
}

/**
 * Marks events with a ring around a node or a place. A second ring spreads from
 * it. It moves without painting the graph again, and stands still for people who
 * prefer less motion. The first ring is part of image, SVG and PDF exports.
 *
 * The rings say nothing to a screen reader. Name the events in your page too.
 */
export function attachEventRings<Place = WorldPoint, N = unknown, E = unknown>(
  renderer: EventRingsRenderer<N, E>,
  options: EventRingsOptions<Place>
): EventRings<Place> {
  check(options)
  let current = options,
    repaint: (() => void) | undefined
  const id = options.id ?? 'event-rings'

  const place = (snapshot: RenderSnapshot<N, E>): readonly PlacedRing[] => {
    const nodes = renderNodesByKey(snapshot.nodes),
      { viewport } = snapshot,
      rings: PlacedRing[] = []
    for (const mark of current.marks) {
      const { color = COLOR, spread = SPREAD } = mark
      let center: ScreenPoint | null,
        halfWidth = PLACE_RADIUS,
        halfHeight = PLACE_RADIUS,
        isRound = true
      if (mark.nodeId === undefined)
        center = current.project
          ? projectNow(current.project, mark.at)
          : worldToScreen(viewport, mark.at as unknown as WorldPoint)
      else {
        const node = nodes.get(String(mark.nodeId))
        if (!node?.style.visible || !(node.style.opacity > 0)) continue
        const extent = nodeExtent(node),
          zoom = nodeZoom(node, viewport.zoom),
          shape = paintedNodeShape(node)
        center = worldToScreen(viewport, node.position)
        halfWidth = extent.x * zoom + GAP
        halfHeight = extent.y * zoom + GAP
        isRound =
          shape !== 'square' && shape !== 'rounded-rect' && shape !== 'pill'
        // Around a hexagon or a star, a circle looks calmer than its box.
        if (isRound && shape !== 'ellipse')
          halfWidth = halfHeight = Math.max(halfWidth, halfHeight)
      }
      if (!center) continue
      const { x, y } = center
      if (
        x + halfWidth + spread < 0 ||
        y + halfHeight + spread < 0 ||
        x - halfWidth - spread > viewport.width ||
        y - halfHeight - spread > viewport.height
      )
        continue
      rings.push({
        x,
        y,
        halfWidth,
        halfHeight,
        corner: isRound
          ? Infinity
          : Math.min(halfWidth, halfHeight, 6 * viewport.zoom + GAP),
        spread,
        color
      })
    }
    return rings
  }

  const still = renderer.addLayer({
    id,
    type: 'canvas',
    order: 'decoration',
    fitsMaps: true,
    mount(context) {
      repaint = context.invalidate
      return () => (repaint = undefined)
    },
    draw(context, { snapshot }) {
      for (const ring of place(snapshot)) {
        const { x, y, halfWidth, halfHeight } = ring,
          corner = Math.min(ring.corner, halfWidth, halfHeight)
        context.beginPath()
        if (ring.corner === Infinity)
          context.ellipse(x, y, halfWidth, halfHeight, 0, 0, 2 * Math.PI)
        else
          context.roundRect(
            x - halfWidth,
            y - halfHeight,
            2 * halfWidth,
            2 * halfHeight,
            corner
          )
        context.strokeStyle = ring.color
        context.lineWidth = LINE
        context.stroke()
      }
    },
    bounds: ({ snapshot }) => {
      const nodes = renderNodesByKey(snapshot.nodes)
      const margin = GAP + LINE
      return current.marks.flatMap(({ nodeId }) => {
        const node =
          nodeId === undefined ? undefined : nodes.get(String(nodeId))
        if (!node) return []
        const { x, y } = nodeExtent(node)
        return {
          x: node.position.x - x,
          y: node.position.y - y,
          width: 2 * x,
          height: 2 * y,
          margin: { top: margin, right: margin, bottom: margin, left: margin }
        }
      })
    },
    svg: ({ snapshot }) =>
      place(snapshot).map((ring): GraphSvgPrimitive => {
        const { x, y, halfWidth, halfHeight, color } = ring,
          corner = Math.min(ring.corner, halfWidth, halfHeight)
        const paint = { fill: 'none', stroke: color, strokeWidth: LINE }
        return ring.corner === Infinity
          ? {
              type: 'ellipse',
              cx: x,
              cy: y,
              rx: halfWidth,
              ry: halfHeight,
              ...paint
            }
          : {
              type: 'rect',
              x: x - halfWidth,
              y: y - halfHeight,
              width: 2 * halfWidth,
              height: 2 * halfHeight,
              rx: corner,
              ...paint
            }
      })
  })
  // HTML, so that the browser moves the rings and the graph rests meanwhile.
  let moving: GraphLayerHandle
  try {
    moving = renderer.addLayer(spreadingRings(id, place, () => current))
  } catch (error) {
    still.dispose()
    throw error
  }
  return {
    update(options) {
      if (still.disposed) throw new Error('These event rings are disposed.')
      if ('id' in options)
        throw new TypeError('The id of event rings cannot change.')
      const next = { ...current, ...options }
      check(next)
      current = next
      repaint?.()
    },
    dispose() {
      moving.dispose()
      still.dispose()
    }
  }
}

/** On a map, places have no point while the map is switched off or still loads. */
function projectNow<Place>(
  project: (place: Place) => ScreenPoint | null,
  place: Place
): ScreenPoint | null {
  try {
    return project(place)
  } catch (error) {
    const kind = (error as { kind?: unknown } | null)?.kind
    if (kind === 'state' || kind === 'stale') return null
    throw error
  }
}

function spreadingRings<N, E>(
  id: string,
  place: (snapshot: RenderSnapshot<N, E>) => readonly PlacedRing[],
  options: () => Pick<EventRingsOptions, 'motion' | 'durationMs'>
): GraphLayer<N, E> {
  const rings: { element: HTMLElement; animation: Animation | undefined }[] = []
  let environment: PresentationEnvironment | undefined
  return {
    id: `${id}-motion`,
    type: 'html',
    coordinates: 'screen',
    fitsMaps: true,
    mount(root, { invalidate, onCleanup }) {
      root.setAttribute('aria-hidden', 'true')
      const mounted = (environment = new PresentationEnvironment(invalidate))
      onCleanup(() => {
        mounted.unmount()
        rings.length = 0
      })
      mounted.setEnabled(true)
      mounted.mount(root.ownerDocument)
    },
    update(root, { snapshot }) {
      const { motion = 'auto', durationMs = DURATION } = options()
      const placed =
        motion === 'static' || environment!.reduced ? [] : place(snapshot)
      for (const { element } of rings.splice(placed.length)) element.remove()
      for (const [index, ring] of placed.entries()) {
        let shown = rings[index]
        if (!shown) {
          const element = root.ownerDocument.createElement('div')
          element.style.cssText =
            'position:absolute;left:0;top:0;box-sizing:border-box;pointer-events:none;opacity:0'
          root.append(element)
          rings.push((shown = { element, animation: undefined }))
        }
        shown.animation = move(shown.element, shown.animation, ring, durationMs)
      }
    }
  }
}

/** Places a ring and keeps its movement going while the graph or the map moves. */
function move(
  element: HTMLElement,
  animation: Animation | undefined,
  { x, y, halfWidth, halfHeight, corner, spread, color }: PlacedRing,
  durationMs: number
): Animation | undefined {
  const width = halfWidth + spread,
    height = halfHeight + spread,
    { style } = element
  style.width = `${2 * width}px`
  style.height = `${2 * height}px`
  style.border = `${LINE}px solid ${color}`
  style.borderRadius = corner === Infinity ? '50%' : `${corner + spread}px`
  const at = `translate(${x - width}px,${y - height}px)`,
    frames = [
      {
        transform: `${at} scale(${halfWidth / width},${halfHeight / height})`,
        opacity: 0.9
      },
      { transform: at, opacity: 0 }
    ]
  const effect = animation?.effect as KeyframeEffect | undefined
  if (effect?.getTiming().duration === durationMs) {
    effect.setKeyframes(frames)
    return animation
  }
  animation?.cancel()
  // Old browsers and test pages without animations keep the ring that stays.
  return element.animate?.(frames, {
    duration: durationMs,
    iterations: Infinity,
    easing: 'ease-out'
  })
}
