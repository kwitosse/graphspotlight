import type { GraphId } from '@graphspotlight/core'
import type {
  EdgePathGeometry,
  RenderEdge,
  RenderSnapshot,
  ScreenPoint,
  ViewportState,
  WorldPoint
} from '@graphspotlight/renderer'
import {
  CARD_ATTRIBUTE,
  createEdgeShaper,
  edgePathBounds,
  edgePathToSvgPath,
  flattenEdgePath,
  isZoomDependentEdge,
  largestSizeZoom,
  OWN_LINE_STROKE,
  screenToWorld,
  worldToScreen
} from '@graphspotlight/renderer/internal'

import { setControlRules } from './control-rules.js'
import { edgeContentPicks } from './edge-content-picks.js'
import { createPresentationSnapshot } from './engine-render-snapshot.js'
import type { GraphEngine } from './graph-engine.js'
import { create, graphSurface } from './graph-items.js'
import { CARD_AREA_STYLE, CARD_LAYER_STYLE } from './node-card-host.js'
import { LINES_Z_INDEX, openUnderlay } from './underlay.js'

/** What your content knows about the edge that it belongs to. */
export interface GraphEdgeContentItem<EdgeData = unknown> {
  readonly id: GraphId
  readonly sourceId: GraphId
  readonly targetId: GraphId
  readonly label: string | null
  /** The `data` of the edge in your graph. */
  readonly data: EdgeData | undefined
  readonly selected: boolean
  readonly hovered: boolean
}

export interface GraphEdgeContentOptions<EdgeData = unknown> {
  /**
   * Which edges have content, for example `(edge) => edge.selected`. The others
   * keep their drawn name. Defaults to all edges.
   */
  readonly when?: (edge: GraphEdgeContentItem<EdgeData>) => boolean
  /**
   * Where the center of the content lies on the line, from 0 at the source to 1
   * at the target. Defaults to 0.5.
   */
  readonly at?: number
  /**
   * Keeps the size of the content while people zoom, for example for a toolbar.
   * By default, it grows and shrinks with the graph.
   */
  readonly fixedSize?: boolean
  /** Draws the name of an edge although it has content. Off by default. */
  readonly keepLabel?: boolean
  /**
   * Below this zoom there is no content, because nobody could read it. Defaults
   * to 0.3, and to 0 with `fixedSize`.
   */
  readonly minZoom?: number
}

/** What your own drawing of a line knows about its edge. */
export interface GraphEdgeLineItem<
  EdgeData = unknown
> extends GraphEdgeContentItem<EdgeData> {
  /**
   * The course of the line for the `d` of a `<path>`. It follows the shape,
   * the route and the parallel lines, and ends at the borders of the nodes.
   */
  readonly path: string
  /** Where the line begins and ends, for a course of your own. */
  readonly sourcePoint: WorldPoint
  readonly targetPoint: WorldPoint
  /** Halfway along the line. */
  readonly middlePoint: WorldPoint
}

export interface GraphEdgeLineOptions<EdgeData = unknown> {
  /**
   * Which edges you draw yourself, for example `(edge) => edge.data.isPipe`. The
   * graph draws the others. Defaults to all edges.
   */
  readonly when?: (edge: GraphEdgeContentItem<EdgeData>) => boolean
  /**
   * Below this zoom, the graph draws ordinary lines instead, which keeps large
   * graphs fast. Defaults to 0.3.
   */
  readonly minZoom?: number
}

export interface GraphEdgeLineRenderOptions<
  EdgeData = unknown
> extends GraphEdgeLineOptions<EdgeData> {
  /**
   * Fills the group of one edge with SVG elements. It runs again with the same
   * group when something in `edge` changes. A function that it returns runs
   * before the next call and when the line goes away.
   */
  readonly render: (
    group: SVGGElement,
    edge: GraphEdgeLineItem<EdgeData>
  ) => void | (() => void)
}

export interface GraphEdgeContentRenderOptions<
  EdgeData = unknown
> extends GraphEdgeContentOptions<EdgeData> {
  /**
   * Fills the element of one edge. It runs again with the same element when
   * something in `edge` changes. A function that it returns runs before the next
   * call and when the content goes away.
   */
  readonly render: (
    element: HTMLElement,
    edge: GraphEdgeContentItem<EdgeData>
  ) => void | (() => void)
}

export interface GraphEdgeContentHandle<
  Options extends GraphEdgeContentOptions<never> | GraphEdgeLineOptions<never>
> {
  /** Takes the content away. */
  (): void
  /** Call it too when `when` would answer differently than before. */
  update(options: Options): void
}

/** The content of one edge as a component of an app sees it. */
export interface EdgeContentEntry<
  EdgeData = unknown,
  Item = GraphEdgeContentItem<EdgeData>
> {
  readonly key: string
  /** The same object until something in it changes. */
  readonly edge: Item
}
export type EdgeLineEntry<EdgeData = unknown> = EdgeContentEntry<
  EdgeData,
  GraphEdgeLineItem<EdgeData>
>

/** The contents of one component for frameworks that write their own elements. */
export interface EdgeContentHost<
  EdgeData = unknown,
  Item = GraphEdgeContentItem<EdgeData>
> {
  readonly entries: () => readonly EdgeContentEntry<EdgeData, Item>[]
  /** Places the element of an edge until the returned function runs. */
  attachItem(key: string, element: HTMLElement | SVGGElement): () => void
  /** `layer` is the element around all contents. */
  connect(
    engine: GraphEngine<never, never>,
    layer: HTMLElement | SVGSVGElement,
    options: GraphEdgeContentOptions<EdgeData>
  ): GraphEdgeContentHandle<GraphEdgeContentOptions<EdgeData>>
}

/** Content this close to the visible area is there before it comes into view. */
const NEAR_PX = 100
/** Content that is there already stays for longer, so that a pan stays calm. */
const KEEP_PX = 400
/** More new contents than this come in steps, so that the page still answers. */
const STEP = 60
const STEP_DELAY_MS = 16
/** After the last step of a pan. */
const LAYER_REST_MS = 200
const MIN_ZOOM = 0.3
const SVG = 'http://www.w3.org/2000/svg'
/** Enough points for every curve that fits on a screen. */
const MAX_POINTS = 4096

/** The elements around the lines of an app. */
export const LINE_AREA_STYLE = `position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:${LINES_Z_INDEX}`
export const LINE_LAYER_STYLE = `${CARD_LAYER_STYLE};width:1px;height:1px;overflow:visible`

const ITEM_STYLE =
  'position:absolute;left:0;top:0;width:max-content;pointer-events:auto;' +
  // A drag that begins here moves the graph instead of selecting text.
  '-webkit-user-select:none;user-select:none'

/** What is known about the edge at one place of the graph. */
interface Slot<EdgeData> extends EdgeContentEntry<EdgeData> {
  readonly place: number
  readonly record: RenderEdge<EdgeData>
  readonly hasContent: boolean
  readonly opacity: number
}

interface Spot {
  readonly record: object
  readonly source: object
  readonly target: object
  /** The place among the edges between the same two nodes. */
  readonly lane: number
  readonly lanes: number
  readonly world: WorldPoint
  /** The zoom for which `world` is exact. Null when it is for all. */
  readonly zoom: number | null
  /** Half of the space that a line needs around `world`. */
  readonly reach: WorldPoint | null
  readonly course: EdgePathGeometry | null
  /** What the drawing of a line gets, once it is in view. */
  readonly line: (() => LineShape) | null
}

type LineShape = Pick<
  GraphEdgeLineItem,
  'path' | 'sourcePoint' | 'targetPoint' | 'middlePoint'
>

const ALONE = { index: 0, count: 1 }
const CENTER = { x: 0, y: 0 }
/** Two digits are finer than any screen, also far zoomed in. */
const round = (value: number) => Math.round(value * 100) / 100

/** The same course in the coordinates of the graph. */
function inWorld(
  geometry: EdgePathGeometry,
  viewport: ViewportState
): EdgePathGeometry {
  const at = (point: ScreenPoint) => {
    const { x, y } = screenToWorld(viewport, point)
    return { x: round(x), y: round(y) }
  }
  return Object.fromEntries(
    Object.entries(geometry).map(([name, value]) => [
      name,
      Array.isArray(value)
        ? value.map(at)
        : typeof value === 'object'
          ? at(value as ScreenPoint)
          : name === 'radius'
            ? (value as number) / viewport.zoom
            : value
    ])
  ) as unknown as EdgePathGeometry
}

function lineShape(course: EdgePathGeometry): LineShape {
  const points = flattenEdgePath(course, MAX_POINTS)!.points
  const middle = pointOnPath(course, 0.5)!
  return {
    path: edgePathToSvgPath(course),
    sourcePoint: points[0],
    targetPoint: points[points.length - 1],
    middlePoint: { x: round(middle.x), y: round(middle.y) }
  }
}

/** The point at a share of the length of a path. */
function pointOnPath(
  geometry: EdgePathGeometry,
  share: number
): ScreenPoint | null {
  const points = flattenEdgePath(geometry, MAX_POINTS)?.points
  if (!points || points.length < 2) return null
  const lengthTo = (at: number) =>
    Math.hypot(points[at].x - points[at - 1].x, points[at].y - points[at - 1].y)
  let total = 0
  for (let at = 1; at < points.length; at++) total += lengthTo(at)
  if (!Number.isFinite(total)) return null
  let rest = total * share
  for (let at = 1; at < points.length; at++) {
    const length = lengthTo(at)
    if (rest > length && at < points.length - 1) {
      rest -= length
      continue
    }
    const part = length > 0 ? Math.min(1, rest / length) : 0
    const from = points[at - 1]
    const to = points[at]
    return {
      x: from.x + (to.x - from.x) * part,
      y: from.y + (to.y - from.y) * part
    }
  }
  return null
}

function checkOptions(options: GraphEdgeContentOptions<never>): void {
  const { at = 0.5, minZoom = 0 } = options
  if (!(at >= 0 && at <= 1))
    throw new RangeError('`at` of an edge content must be from 0 to 1.')
  if (!(minZoom >= 0))
    throw new RangeError('`minZoom` of an edge content must not be negative.')
}

const isSameItem = <EdgeData>(
  a: GraphEdgeContentItem<EdgeData>,
  b: GraphEdgeContentItem<EdgeData>
): boolean =>
  (Object.keys(a) as (keyof typeof a)[]).every((name) => a[name] === b[name])

let nextId = 0

const picksByEngine = new WeakMap<
  object,
  Set<(point: ScreenPoint) => string | null>
>()

/** The contents of several components on one graph are asked one by one. */
function picksOf(engine: object) {
  const known = picksByEngine.get(engine)
  if (known) return known
  const picks = new Set<(point: ScreenPoint) => string | null>()
  picksByEngine.set(engine, picks)
  edgeContentPicks.set(engine, (point, { edges, viewport }, skip) => {
    for (const contentAt of picks) {
      const key = contentAt(point)
      const edge =
        key === null || skip?.('edge', key)
          ? undefined
          : edges.find((candidate) => candidate.key === key)
      if (edge)
        return {
          type: 'edge',
          edgeId: edge.id,
          edge,
          screenPoint: point,
          worldPoint: screenToWorld(viewport, point),
          distance: 0
        }
    }
    return null
  })
  return picks
}

/**
 * Finds the edges with content in view and writes the places of their elements
 * itself, so that the framework only renders when a content comes, goes or
 * changes. `onChange` tells about that.
 */
export const createEdgeContentHost = <EdgeData = unknown>(
  onChange: (entries: readonly EdgeContentEntry<EdgeData>[]) => void
): EdgeContentHost<EdgeData> => createHost(false, onChange)

/** The same for drawings of the lines, which lie below the nodes. */
export const createEdgeLineHost = <EdgeData = unknown>(
  onChange: (entries: readonly EdgeLineEntry<EdgeData>[]) => void
): EdgeContentHost<EdgeData, GraphEdgeLineItem<EdgeData>> =>
  createHost(true, onChange as never) as never

function createHost<EdgeData>(
  isLine: boolean,
  onChange: (entries: readonly EdgeContentEntry<EdgeData>[]) => void
): EdgeContentHost<EdgeData> {
  type Item = GraphEdgeContentItem<EdgeData>
  type Snapshot = RenderSnapshot<unknown, EdgeData>
  const control = `edge-content-${++nextId}`
  const elements = new Map<string, HTMLElement | SVGGElement>()
  /** Without the zoom, in CSS pixels. */
  const sizes = new Map<string, { width: number; height: number }>()
  let observer: ResizeObserver | undefined
  let entries: readonly EdgeContentEntry<EdgeData>[] = []
  let slots: readonly Slot<EdgeData>[] = []
  /** The edges that have content, whether or not it is in view. */
  let covered: ReadonlyMap<string, Slot<EdgeData>> = new Map()
  let spots = new Map<string, Spot>()
  let surface: HTMLElement | null = null
  /** Content that had the focus when its edge lost it. */
  let left: Element | null = null
  /** How much larger the coordinates in the layer are than those of the graph. */
  let unit = 1

  const readSize = (key: string, element: Element) => {
    // Offsets are free of the camera zoom.
    const { offsetWidth: width, offsetHeight: height } = element as HTMLElement
    sizes.set(key, { width, height })
  }

  /** What the styles of each element say already. */
  const placed = new WeakMap<Element, readonly unknown[]>()

  const placeItem = (key: string, element: HTMLElement | SVGGElement) => {
    const spot = spots.get(key)
    const item = covered.get(key)
    const old = placed.get(element)
    if (old && old[0] === spot && old[1] === item && old[2] === unit) return
    placed.set(element, [spot, item, unit])
    const { style } = element
    style.visibility = spot && item ? 'visible' : 'hidden'
    if (!spot || !item) return
    style.opacity = item.opacity === 1 ? '' : String(item.opacity)
    if (isLine) return
    const { x, y } = spot.world
    style.transform = `translate(${x * unit}px,${y * unit}px) translate(-50%,-50%)`
    // Where two contents meet, the one that a person looks at is on top.
    style.zIndex = item.edge.selected || item.edge.hovered ? '1' : ''
  }

  const publish = (next: readonly EdgeContentEntry<EdgeData>[]) => {
    if (
      next.length === entries.length &&
      next.every(
        ({ key, edge }, i) => key === entries[i].key && edge === entries[i].edge
      )
    )
      return
    const [first] = elements.values()
    const root = first?.getRootNode() as Document | ShadowRoot | undefined
    const active = root?.activeElement ?? null
    const stays = new Set(next.map(({ key }) => key))
    for (const [key, element] of active ? elements : [])
      if (!stays.has(key) && element.contains(active)) left = element
    entries = next
    onChange(next)
  }

  return {
    entries: () => entries,
    attachItem(key, element) {
      if (!isLine) {
        // Like a drawn part of the edge, except for buttons, links and fields.
        element.setAttribute(CARD_ATTRIBUTE, '')
        element.style.cssText = ITEM_STYLE
      }
      elements.set(key, element)
      placed.delete(element)
      placeItem(key, element)
      if (isLine) return () => void elements.delete(key)
      readSize(key, element)
      if (typeof ResizeObserver !== 'undefined')
        observer ??= new ResizeObserver((changes) => {
          const changed = new Set(changes.map(({ target }) => target))
          for (const [key, element] of elements)
            if (changed.has(element)) readSize(key, element)
        })
      observer?.observe(element)
      return () => {
        observer?.unobserve(element)
        if (elements.get(key) !== element) return
        elements.delete(key)
        sizes.delete(key)
        if (element !== left) return
        left = null
        // Frameworks remove the element right before or after this.
        queueMicrotask(() => {
          const { activeElement, body } = element.ownerDocument
          if (!element.isConnected && (activeElement ?? body) === body)
            surface?.focus({ preventScroll: true })
        })
      }
    },
    connect(givenEngine, layer, initialOptions) {
      checkOptions(initialOptions as GraphEdgeContentOptions<never>)
      const engine = givenEngine as unknown as GraphEngine<unknown, EdgeData>
      const state = engine['state']
      let options = initialOptions
      let active = true
      let seen: readonly unknown[] = []
      let hidden: ReadonlySet<string> = new Set()
      surface = graphSurface(givenEngine)
      const { renderer } = givenEngine['state']
      if (isLine && !renderer?.setBackdrop)
        throw new Error('This renderer cannot show your own lines.')
      const underlay = isLine ? openUnderlay(renderer as never, surface!) : null
      let nextStep: ReturnType<typeof setTimeout> | undefined
      let endOfPan: ReturnType<typeof setTimeout> | undefined
      let lastView = engine.getViewport()

      /** Takes over what changed in the graph, the selection or the options. */
      const readEdges = (snapshot: Snapshot, isSameChoice: boolean) => {
        const { interaction } = snapshot
        const selected = new Set(interaction.selectedEdgeIds.map(String))
        const lit = new Set(interaction.highlightedEdgeIds.map(String))
        const fades =
          interaction.highlightedNodeIds.length + lit.size > 0
            ? (state.interactionStyles.dimmed.edge?.opacity ?? 1)
            : 1
        const hovered = String(interaction.hoveredEdgeId)
        let isSame = slots.length === snapshot.edges.length
        const next = snapshot.edges.map((record, place): Slot<EdgeData> => {
          const { key, style } = record
          const isSelected = selected.has(key)
          const isHovered = hovered === key
          const isLit = isSelected || isHovered || lit.has(key)
          const opacity = isLit ? 1 : fades
          const old = slots[place]
          if (
            isSameChoice &&
            old?.record === record &&
            old.opacity === opacity &&
            old.edge.selected === isSelected &&
            old.edge.hovered === isHovered
          )
            return old
          isSame = false
          const now: Item = {
            id: record.id,
            sourceId: record.sourceId,
            targetId: record.targetId,
            label: record.label ?? null,
            data: record.data,
            selected: isSelected,
            hovered: isHovered
          }
          const before = old?.key === key ? old : covered.get(key)
          const edge =
            before && isSameItem(before.edge, now) ? before.edge : now
          const hasContent =
            style.visible &&
            style.opacity > 0 &&
            // A line that stands for several edges is none of the app's records.
            engine.store.getEdge(key) !== undefined &&
            (options.when?.(edge) ?? true)
          return { key, edge, place, record, opacity, hasContent }
        })
        if (isSame) return
        slots = next
        covered = new Map(
          next.filter((slot) => slot.hasContent).map((slot) => [slot.key, slot])
        )
      }

      /**
       * The drawn names or lines that the app replaces. Changing them styles the
       * graph again.
       */
      const hideDrawn = (isFar: boolean) => {
        const next = new Set<string>()
        if (isLine ? !isFar : !options.keepLabel)
          for (const { key, edge } of covered.values())
            if (isLine || edge.label) next.add(key)
        if (
          next.size === hidden.size &&
          [...next].every((key) => hidden.has(key))
        )
          return
        hidden = next
        setControlRules(
          state,
          control,
          next.size === 0
            ? null
            : {
                edges: [
                  {
                    id: `graphspotlight-${control}`,
                    when: ({ key }) => next.has(key),
                    appearance: isLine
                      ? { edge: { stroke: OWN_LINE_STROKE } }
                      : { label: { visible: false } }
                  }
                ]
              }
        )
      }

      const lines = new WeakMap<
        object,
        { item: object; entry: EdgeLineEntry<EdgeData> }
      >()
      let halos: SVGGElement | undefined
      let shownHalos = '[]'
      let share = options.at ?? 0.5
      const locate = (snapshot: Snapshot, only?: ReadonlySet<string>) => {
        const { viewport } = snapshot
        const next = only ? spots : new Map<string, Spot>()
        if (covered.size === 0) {
          spots = next
          return
        }
        const shaper = createEdgeShaper(snapshot)
        for (const { key, place, record } of covered.values()) {
          if (only && !only.has(key)) continue
          const [source, target] = shaper.endsAt(place)
          if (!source || !target || source.needsLayout || target.needsLayout)
            continue
          const { index: lane, count: lanes } = shaper.fans?.at(place) ?? ALONE
          const old = spots.get(key)
          if (
            old &&
            old.record === record &&
            old.source === source &&
            old.target === target &&
            old.lane === lane &&
            old.lanes === lanes &&
            (old.zoom === null || old.zoom === viewport.zoom)
          ) {
            next.set(key, old)
            continue
          }
          const geometry = shaper.shapeAt(place)
          const at = isLine ? null : pointOnPath(geometry, share)
          // Also refuses a course without any length.
          if (isLine ? !pointOnPath(geometry, 0.5) : !at) continue
          const ends = {
            record,
            source,
            target,
            lane,
            lanes,
            zoom:
              isZoomDependentEdge(record, geometry.kind) ||
              [source, target].some((node) => largestSizeZoom(node) < Infinity)
                ? viewport.zoom
                : null
          }
          if (at) {
            next.set(key, {
              ...ends,
              world: screenToWorld(viewport, at),
              reach: null,
              course: null,
              line: null
            })
            continue
          }
          const course = inWorld(geometry, viewport)
          const { minX, minY, maxX, maxY } = edgePathBounds(course, 0)
          let shape: LineShape | undefined
          next.set(key, {
            ...ends,
            world: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
            reach: { x: (maxX - minX) / 2, y: (maxY - minY) / 2 },
            course,
            // A new style of the edge alone draws nothing again.
            line:
              old?.course &&
              JSON.stringify(old.course) === JSON.stringify(course)
                ? old.line
                : () => (shape ??= lineShape(course))
          })
        }
        spots = next
      }

      const isWithin = (key: string, reach: number) => {
        const spot = spots.get(key)
        if (!spot) return false
        const { zoom, center, width, height } = lastView
        const { x, y } = spot.reach ?? CENTER
        return (
          (Math.abs(spot.world.x - center.x) - x) * zoom < width / 2 + reach &&
          (Math.abs(spot.world.y - center.y) - y) * zoom < height / 2 + reach
        )
      }

      /**
       * In a pan, the browser only has to move a layer of its own. Text in it
       * would stay blurred in a zoom, and at rest it would only take memory.
       */
      const moveLayer = (isPan: boolean) => {
        const { zoom, center, width, height } = lastView
        const scale = options.fixedSize ? 1 : zoom
        const x = width / 2 - center.x * zoom
        const y = height / 2 - center.y * zoom
        const transform = `matrix(${scale},0,0,${scale},${x},${y})`
        if (layer.style.transform !== transform)
          layer.style.transform = transform
        clearTimeout(endOfPan)
        layer.style.willChange = isPan ? 'transform' : ''
        if (isPan)
          endOfPan = setTimeout(() => {
            layer.style.willChange = ''
          }, LAYER_REST_MS)
      }

      /** The entry of a line also knows its course. */
      const asLine = ({ key, edge }: Slot<EdgeData>) => {
        const line = spots.get(key)!.line!
        const old = lines.get(line)
        if (old?.item === edge) return old.entry
        const entry = { key, edge: { ...edge, ...line() } }
        lines.set(line, { item: edge, entry })
        return entry
      }

      /** A soft glow below active lines, as the drawn ones have it. */
      const drawHalos = ({ interaction }: Snapshot) => {
        const { hover, focus, selection } = state.interactionStyles
        const looks = new Map<string, typeof hover>([
          ...(interaction.hoveredEdgeId === null
            ? []
            : ([[String(interaction.hoveredEdgeId), hover]] as const)),
          ...interaction.selectedEdgeIds.map(
            (id) => [String(id), selection] as const
          ),
          ...(interaction.focusedEdgeId === null
            ? []
            : ([[String(interaction.focusedEdgeId), focus]] as const))
        ])
        const wanted = entries.flatMap(({ key, edge }) => {
          const look = looks.get(key)?.edge
          if (!look?.stroke) return []
          const { path } = edge as GraphEdgeLineItem
          const width = (look.strokeWidth ?? 2) + 2 * (look.haloWidth ?? 3) + 6
          return [{ path, width, color: look.stroke }]
        })
        const text = JSON.stringify(wanted)
        if (text === shownHalos) return
        shownHalos = text
        const document = layer.ownerDocument
        if (!halos) {
          halos = document.createElementNS(SVG, 'g')
          halos.setAttribute('fill', 'none')
          halos.setAttribute('stroke-linecap', 'round')
          halos.setAttribute('stroke-opacity', '0.3')
          layer.prepend(halos)
        }
        halos.replaceChildren(
          ...wanted.map(({ path, width, color }) => {
            const element = document.createElementNS(SVG, 'path')
            element.setAttribute('d', path)
            element.setAttribute('stroke', color)
            element.setAttribute('stroke-width', String(width))
            return element
          })
        )
      }

      const refresh = () => {
        if (!active) return
        clearTimeout(nextStep)
        if (
          state.concealment !== null ||
          engine.getViewState().status !== 'current'
        )
          return publish([])
        const snapshot = createPresentationSnapshot(state) as Snapshot
        const { viewport } = snapshot
        const previous = lastView
        lastView = viewport
        const isZoom = viewport.zoom !== previous.zoom
        underlay?.color(snapshot.theme.backgroundColor)
        const now = [
          snapshot.edges,
          snapshot.nodes,
          // The theme itself is a new object in each frame.
          snapshot.theme.parallelEdges,
          snapshot.interaction,
          options
        ]
        const isNew = now.some((value, i) => value !== seen[i])
        if (isNew) {
          if (share !== (options.at ?? 0.5) || now[2] !== seen[2]) {
            share = options.at ?? 0.5
            spots = new Map()
          }
          readEdges(snapshot, options === seen[4])
          seen = now
          locate(snapshot)
        }
        const nextUnit = options.fixedSize ? viewport.zoom : 1
        const movesItems = isNew || isZoom || nextUnit !== unit
        unit = nextUnit
        moveLayer(
          !isZoom &&
            (viewport.center.x !== previous.center.x ||
              viewport.center.y !== previous.center.y)
        )
        const minZoom = options.minZoom ?? (options.fixedSize ? 0 : MIN_ZOOM)
        const isShown = new Set(entries.map(({ key }) => key))
        let room = isShown.size === 0 ? STEP * 4 : STEP
        let isComplete = true
        const { activeElement } = layer.getRootNode() as Document | ShadowRoot
        const wanted = [...covered.values()].filter(({ key }) => {
          if (!spots.has(key)) return false
          if (isShown.has(key))
            return (
              (viewport.zoom >= minZoom && isWithin(key, KEEP_PX)) ||
              // Nobody loses the field in which they are typing.
              elements.get(key)?.contains(activeElement) === true
            )
          if (viewport.zoom < minZoom || !isWithin(key, NEAR_PX)) return false
          if (room-- > 0) return true
          isComplete = false
          return false
        })
        if (isZoom && !isNew)
          locate(snapshot, new Set(wanted.map(({ key }) => key)))
        if (movesItems)
          for (const [key, element] of elements) placeItem(key, element)
        publish(isLine ? wanted.map(asLine) : wanted)
        if (isLine) drawHalos(snapshot)
        if (!isComplete) nextStep = setTimeout(refresh, STEP_DELAY_MS)
        // Last, because it draws the graph again.
        if (isNew || isLine) hideDrawn(viewport.zoom < minZoom)
      }

      const contentAt = (point: ScreenPoint): string | null => {
        const scale = options.fixedSize ? 1 : lastView.zoom
        let found: string | null = null
        for (const { key, edge } of entries) {
          const spot = spots.get(key)
          const size = sizes.get(key)
          if (!spot || !size) continue
          const { x, y } = worldToScreen(lastView, spot.world)
          if (
            Math.abs(point.x - x) * 2 < size.width * scale &&
            Math.abs(point.y - y) * 2 < size.height * scale
          ) {
            found = key
            if (edge.selected || edge.hovered) break
          }
        }
        return found
      }
      const picks = picksOf(engine)
      // The renderer knows the course of the lines.
      if (!isLine) picks.add(contentAt)

      const area = layer.parentElement
      const onScroll = ({ target }: Event) => {
        // The browser scrolls to a focused element, but here the camera moves.
        if (target === area) area?.scrollTo(0, 0)
      }
      area?.addEventListener('scroll', onScroll)
      const stop = () => {
        if (!active) return
        active = false
        surface = null
        clearTimeout(nextStep)
        clearTimeout(endOfPan)
        halos?.remove()
        underlay?.close()
        stopRender()
        stopDestroy()
        area?.removeEventListener('scroll', onScroll)
        picks.delete(contentAt)
        slots = []
        covered = new Map()
        spots = new Map()
        publish([])
      }
      const stopRender = engine.onLifecycle('render:after', refresh)
      const stopDestroy = engine.onLifecycle('engine:destroyed', stop)
      refresh()
      return Object.assign(
        () => {
          const wasActive = active
          stop()
          if (wasActive) setControlRules(state, control, null)
        },
        {
          update(next: GraphEdgeContentOptions<EdgeData>) {
            const names = ['at', 'fixedSize', 'keepLabel', 'minZoom', 'when']
            const isSame = (names as (keyof typeof next)[]).every(
              (name) => next[name] === options[name]
            )
            if (!active || (isSame && !next.when)) return
            checkOptions(next as GraphEdgeContentOptions<never>)
            options = { ...next }
            refresh()
          }
        }
      )
    }
  }
}

type AnyEdge<EdgeData> = GraphEdgeLineItem<EdgeData>

/** Lets a function of an app fill the elements of a host. */
function attachRendered<
  EdgeData,
  Options extends { readonly minZoom?: number }
>(
  engine: GraphEngine<never, never>,
  isLine: boolean,
  initialOptions: Options & {
    readonly render: (
      element: never,
      edge: AnyEdge<EdgeData>
    ) => void | (() => void)
  }
): GraphEdgeContentHandle<Options> {
  const surface = graphSurface(engine)
  if (!surface)
    throw new Error('Show the graph before you put content on its edges.')
  const document = surface.ownerDocument
  const area = create(
    document,
    'div',
    isLine ? LINE_AREA_STYLE : CARD_AREA_STYLE
  )
  const layer = isLine
    ? document.createElementNS(SVG, 'svg')
    : create(document, 'div')
  layer.style.cssText = isLine ? LINE_LAYER_STYLE : CARD_LAYER_STYLE
  if (isLine) area.setAttribute('aria-hidden', 'true')
  area.append(layer)
  surface.append(area)
  let options = initialOptions
  interface Shown {
    readonly element: HTMLElement | SVGGElement
    readonly detach: () => void
    edge: AnyEdge<EdgeData>
    clean: void | (() => void)
  }
  const shown = new Map<string, Shown>()
  const host = createHost<EdgeData>(isLine, (entries) => {
    const keys = new Set(entries.map(({ key }) => key))
    for (const [key, item] of shown) {
      if (keys.has(key)) continue
      shown.delete(key)
      item.clean?.()
      item.detach()
      item.element.remove()
    }
    for (const entry of entries) {
      const { key } = entry
      const edge = entry.edge as AnyEdge<EdgeData>
      const old = shown.get(key)
      if (old?.edge === edge) continue
      if (old) {
        old.clean?.()
        old.edge = edge
        old.clean = options.render(old.element as never, edge)
        continue
      }
      const element = isLine
        ? document.createElementNS(SVG, 'g')
        : create(document, 'div')
      const clean = options.render(element as never, edge)
      layer.append(element)
      const detach = host.attachItem(key, element)
      shown.set(key, { element, detach, edge, clean })
    }
  })
  let handle: GraphEdgeContentHandle<GraphEdgeContentOptions<EdgeData>>
  try {
    handle = host.connect(engine, layer, options)
  } catch (error) {
    area.remove()
    throw error
  }
  return Object.assign(
    () => {
      handle()
      area.remove()
    },
    {
      update(next: typeof options) {
        const isNewContent = next.render !== options.render
        options = next
        handle.update(next)
        if (!isNewContent) return
        for (const item of shown.values()) {
          item.clean?.()
          item.clean = next.render(item.element as never, item.edge)
        }
      }
    }
  ) as GraphEdgeContentHandle<Options>
}

/**
 * Puts your own HTML on edges, for example a button or a field. It follows the
 * line when the camera or a node moves. A click on it is a click on the edge,
 * except on its buttons, links and fields. The drawn name of an edge with
 * content is hidden. Exported images do not contain it. Works with Canvas and
 * WebGL. Call it once the graph is on the page.
 */
export const attachGraphEdgeContent = <NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphEdgeContentRenderOptions<EdgeData>
): GraphEdgeContentHandle<GraphEdgeContentRenderOptions<EdgeData>> =>
  attachRendered(engine as never, false, options)

/**
 * Draws the lines of edges with your own SVG elements. They lie below the nodes
 * and follow them. Hovering, clicking and the keyboard work as with drawn lines.
 * Exported images show ordinary lines instead. Works with Canvas and WebGL. Call
 * it once the graph is on the page.
 */
export const attachGraphEdgeLine = <NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphEdgeLineRenderOptions<EdgeData>
): GraphEdgeContentHandle<GraphEdgeLineRenderOptions<EdgeData>> =>
  attachRendered(engine as never, true, options)
