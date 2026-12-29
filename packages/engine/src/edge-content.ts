import type { GraphId } from '@graphspotlight/core'
import type {
  EdgePathGeometry,
  RenderEdge,
  RenderSnapshot,
  ScreenPoint,
  WorldPoint
} from '@graphspotlight/renderer'
import {
  CARD_ATTRIBUTE,
  createEdgeShaper,
  flattenEdgePath,
  isZoomDependentEdge,
  screenToWorld,
  worldToScreen
} from '@graphspotlight/renderer/internal'

import { setControlRules } from './control-rules.js'
import { edgeContentPicks } from './edge-content-picks.js'
import { createPresentationSnapshot } from './engine-render-snapshot.js'
import type { GraphEngine } from './graph-engine.js'
import { create, graphSurface } from './graph-items.js'
import { CARD_AREA_STYLE, CARD_LAYER_STYLE } from './node-card-host.js'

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
  Options extends GraphEdgeContentOptions<never>
> {
  /** Takes the content away. */
  (): void
  /** Call it too when `when` would answer differently than before. */
  update(options: Options): void
}

/** The content of one edge as a component of an app sees it. */
export interface EdgeContentEntry<EdgeData = unknown> {
  readonly key: string
  /** The same object until something in it changes. */
  readonly edge: GraphEdgeContentItem<EdgeData>
}

/** The contents of one component for frameworks that write their own elements. */
export interface EdgeContentHost<EdgeData = unknown> {
  readonly entries: () => readonly EdgeContentEntry<EdgeData>[]
  /** Places the element of an edge until the returned function runs. */
  attachItem(key: string, element: HTMLElement): () => void
  /** `layer` is the element around all contents. */
  connect(
    engine: GraphEngine<never, never>,
    layer: HTMLElement,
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
/** Enough points for every curve that fits on a screen. */
const MAX_POINTS = 4096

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
}

const ALONE = { index: 0, count: 1 }

/** The point at a share of the length of a path. */
function pointOnPath(
  geometry: EdgePathGeometry,
  share: number
): ScreenPoint | null {
  const points = flattenEdgePath(geometry, MAX_POINTS)?.points
  if (!points || points.length < 2) return null
  const lengthTo = (at: number) =>
    Math.hypot(
      points[at].x - points[at - 1].x,
      points[at].y - points[at - 1].y
    )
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

/**
 * Finds the edges with content in view and writes the places of their elements
 * itself, so that the framework only renders when a content comes, goes or
 * changes. `onChange` tells about that.
 */
export function createEdgeContentHost<EdgeData = unknown>(
  onChange: (entries: readonly EdgeContentEntry<EdgeData>[]) => void
): EdgeContentHost<EdgeData> {
  type Item = GraphEdgeContentItem<EdgeData>
  type Snapshot = RenderSnapshot<unknown, EdgeData>
  const control = `edge-content-${++nextId}`
  const elements = new Map<string, HTMLElement>()
  /** Without the zoom, in CSS pixels. */
  const sizes = new Map<string, { width: number; height: number }>()
  let observer: ResizeObserver | undefined
  let entries: readonly EdgeContentEntry<EdgeData>[] = []
  let slots: readonly Slot<EdgeData>[] = []
  /** The edges that have content, whether or not it is in view. */
  let covered: ReadonlyMap<string, Slot<EdgeData>> = new Map()
  let spots = new Map<string, Spot>()
  /** How much larger the coordinates in the layer are than those of the graph. */
  let unit = 1

  const readSize = (key: string, element: HTMLElement) =>
    // Offsets are free of the camera zoom.
    sizes.set(key, { width: element.offsetWidth, height: element.offsetHeight })

  /** What the styles of each element say already. */
  const placed = new WeakMap<HTMLElement, readonly unknown[]>()

  const placeItem = (key: string, element: HTMLElement) => {
    const spot = spots.get(key)
    const item = covered.get(key)
    const old = placed.get(element)
    if (old && old[0] === spot && old[1] === item && old[2] === unit) return
    placed.set(element, [spot, item, unit])
    const { style } = element
    style.visibility = spot && item ? 'visible' : 'hidden'
    if (!spot || !item) return
    const { x, y } = spot.world
    style.transform = `translate(${x * unit}px,${y * unit}px) translate(-50%,-50%)`
    style.opacity = item.opacity === 1 ? '' : String(item.opacity)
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
    entries = next
    onChange(next)
  }

  return {
    entries: () => entries,
    attachItem(key, element) {
      // Like a drawn part of the edge, except for buttons, links and fields.
      element.setAttribute(CARD_ATTRIBUTE, '')
      element.style.cssText = ITEM_STYLE
      elements.set(key, element)
      placed.delete(element)
      placeItem(key, element)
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
      }
    },
    connect(givenEngine, layer, initialOptions) {
      checkOptions(initialOptions as GraphEdgeContentOptions<never>)
      const engine = givenEngine as unknown as GraphEngine<unknown, EdgeData>
      const state = engine['state']
      let options = initialOptions
      let active = true
      let seen: readonly unknown[] = []
      let hiddenNames: ReadonlySet<string> = new Set()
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

      /** The names below the contents. Changing them styles the graph again. */
      const hideNames = () => {
        const next = new Set<string>()
        if (!options.keepLabel)
          for (const { key, edge } of covered.values())
            if (edge.label) next.add(key)
        if (
          next.size === hiddenNames.size &&
          [...next].every((key) => hiddenNames.has(key))
        )
          return
        hiddenNames = next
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
                    appearance: { label: { visible: false } }
                  }
                ]
              }
        )
      }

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
          const point = pointOnPath(geometry, share)
          if (!point) continue
          next.set(key, {
            record,
            source,
            target,
            lane,
            lanes,
            world: screenToWorld(viewport, point),
            zoom: isZoomDependentEdge(record, geometry.kind)
              ? viewport.zoom
              : null
          })
        }
        spots = next
      }

      const isWithin = (key: string, reach: number) => {
        const spot = spots.get(key)
        if (!spot) return false
        const { zoom, center, width, height } = lastView
        return (
          Math.abs(spot.world.x - center.x) * zoom < width / 2 + reach &&
          Math.abs(spot.world.y - center.y) * zoom < height / 2 + reach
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
        publish(wanted)
        if (!isComplete) nextStep = setTimeout(refresh, STEP_DELAY_MS)
        // Last, because it draws the graph again.
        if (isNew) hideNames()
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
      const picks = edgeContentPicks.get(engine) ?? new Set()
      edgeContentPicks.set(engine, picks)
      picks.add(contentAt)

      const area = layer.parentElement
      const onScroll = ({ target }: Event) => {
        // The browser scrolls to a focused element, but here the camera moves.
        if (target === area) area?.scrollTo(0, 0)
      }
      area?.addEventListener('scroll', onScroll)
      const stop = () => {
        if (!active) return
        active = false
        clearTimeout(nextStep)
        clearTimeout(endOfPan)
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

/**
 * Puts your own HTML on edges, for example a button or a field. It follows the
 * line when the camera or a node moves. A click on it is a click on the edge,
 * except on its buttons, links and fields. The drawn name of an edge with
 * content is hidden. Exported images do not contain it. Works with Canvas and
 * WebGL. Call it once the graph is on the page.
 */
export function attachGraphEdgeContent<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphEdgeContentRenderOptions<EdgeData>
): GraphEdgeContentHandle<GraphEdgeContentRenderOptions<EdgeData>> {
  const surface = graphSurface(engine)
  if (!surface)
    throw new Error('Show the graph before you put content on its edges.')
  const document = surface.ownerDocument
  const area = create(document, 'div', CARD_AREA_STYLE)
  const layer = create(document, 'div', CARD_LAYER_STYLE)
  area.append(layer)
  surface.append(area)
  let options = initialOptions
  interface Shown {
    readonly element: HTMLElement
    readonly detach: () => void
    edge: GraphEdgeContentItem<EdgeData>
    clean: void | (() => void)
  }
  const shown = new Map<string, Shown>()
  const host = createEdgeContentHost<EdgeData>((entries) => {
    const keys = new Set(entries.map(({ key }) => key))
    for (const [key, item] of shown) {
      if (keys.has(key)) continue
      shown.delete(key)
      const hadFocus = item.element.contains(document.activeElement)
      item.clean?.()
      item.detach()
      item.element.remove()
      if (hadFocus) surface.focus({ preventScroll: true })
    }
    for (const { key, edge } of entries) {
      const old = shown.get(key)
      if (old?.edge === edge) continue
      if (old) {
        old.clean?.()
        old.edge = edge
        old.clean = options.render(old.element, edge)
        continue
      }
      const element = create(document, 'div')
      const clean = options.render(element, edge)
      layer.append(element)
      const detach = host.attachItem(key, element)
      shown.set(key, { element, detach, edge, clean })
    }
  })
  const handle = host.connect(
    engine as unknown as GraphEngine<never, never>,
    layer,
    options
  )
  return Object.assign(
    () => {
      handle()
      area.remove()
    },
    {
      update(next: GraphEdgeContentRenderOptions<EdgeData>) {
        const isNewContent = next.render !== options.render
        options = next
        handle.update(next)
        if (!isNewContent) return
        for (const item of shown.values()) {
          item.clean?.()
          item.clean = next.render(item.element, item.edge)
        }
      }
    }
  )
}
