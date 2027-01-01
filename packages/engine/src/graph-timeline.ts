import type { ResolvedTheme } from '@graphspotlight/renderer'
import { renderColorScheme } from '@graphspotlight/renderer/internal'

import { setBottomInset } from './engine-camera.js'
import { setControlFilters } from './engine-view.js'
import type { GraphEngine } from './graph-engine.js'
import { createSpanSlider, keySteps } from './timeline-span.js'
import {
  createTimeFormat,
  existsAt,
  existsDuring,
  momentsOf,
  momentsUntil,
  readGraphTimes,
  sameTimes,
  type GraphTime,
  type GraphTimes,
  type GraphTimeSource
} from './timeline-times.js'
import { countBars, createBars, drawBarPath } from './value-range.js'
import type { GraphViewFilter, GraphViewFilterContext } from './view.js'
import { setViewPart } from './view-parts.js'

export interface GraphTimelineTexts {
  /** Name of the whole control. Defaults to `Timeline`. */
  readonly group?: string
  readonly play?: string
  readonly pause?: string
  /** Name of the slider. Defaults to `Time`. */
  readonly time?: string
  /** Name of the first handle with `selectSpan`. Defaults to `From`. */
  readonly from?: string
  /** Name of the second handle with `selectSpan`. Defaults to `To`. */
  readonly to?: string
}

export interface GraphTimelineOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphTimeSource<NodeData, EdgeData> {
  /** Defaults to the first and the last moment in the data. */
  readonly range?: readonly [GraphTime, GraphTime]
  /**
   * Moves in steps of this size, in milliseconds for dates. Years and other
   * whole numbers move in steps of one.
   */
  readonly step?: number
  /** Where it starts. Defaults to the end, or to the start with `autoPlay`. */
  readonly defaultTime?: GraphTime
  /**
   * Shows everything between two moments instead of one moment. Two handles set
   * the start and the end, and dragging between them moves both. Play moves the
   * span through time, or lets it grow when it covers everything.
   */
  readonly selectSpan?: boolean
  /** Where the span starts and ends. Defaults to everything. */
  readonly defaultSpan?: readonly [GraphTime, GraphTime]
  /**
   * Adds bars for the selected nodes, their edges and the selected edges, so
   * that people can compare when they were active with everything else.
   */
  readonly compareSelection?: boolean
  /**
   * Plays once the graph is arranged. Stays off for people who asked their
   * system for less motion.
   */
  readonly autoPlay?: boolean
  /** Time to play the whole range. Defaults to 15 seconds. */
  readonly playDurationMs?: number
  /** Text for a moment. Defaults to a date in the language of the browser. */
  readonly formatTime?: (time: number) => string
  /** Translate the names that screen readers announce. */
  readonly labels?: GraphTimelineTexts
  /**
   * Dates arrive in milliseconds, so use `new Date(time)`. With `selectSpan`,
   * use `onSpanChange`.
   */
  readonly onTimeChange?: (time: number) => void
  /** Reports the start and the end with `selectSpan`. Both are included. */
  readonly onSpanChange?: (span: readonly [number, number]) => void
  readonly onPlayingChange?: (playing: boolean) => void
  /** Receives an invalid time in the data. Without it, attaching throws. */
  readonly onError?: (error: unknown) => void
}

export interface GraphTimelineHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the control and shows the whole graph again. */
  (): void
  update(options: GraphTimelineOptions<NodeData, EdgeData>): void
  /** Starts again from the beginning when the end is reached. */
  play(): void
  pause(): void
  isPlaying(): boolean
  /** Null when no item has a time. With `selectSpan`, the end of the span. */
  getTime(): number | null
  setTime(time: GraphTime): void
  /** Null without `selectSpan`, and when no item has a time. */
  getSpan(): readonly [number, number] | null
  /** Does nothing without `selectSpan`. */
  setSpan(span: readonly [GraphTime, GraphTime]): void
}

/** What the history keeps of a timeline. Null shows everything. */
export type TimePart = number | readonly [number, number] | null

const DEFAULT_PLAY_DURATION = 15_000
// Long enough for one step to fade in before the next one replaces it.
const PLAY_TICK = 160
const BARS = 80
const SVG = 'http://www.w3.org/2000/svg'
const PLAY_ICON = 'M5 3.5v9l7.5-4.5z'
const PAUSE_ICON = 'M4.5 3.5h2.5v9h-2.5zM9 3.5h2.5v9h-2.5z'

/**
 * Turns an element into a timeline with a play button: it shows the graph as it
 * was at one moment, or during a span with `selectSpan`. Nodes keep their places, because layouts always arrange
 * every item, also those of another time. Inside the host of the graph, fits
 * leave the timeline free. It replaces the inline style of the element, so put
 * margins on a wrapper. Works with every renderer.
 */
export function attachGraphTimeline<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphTimelineOptions<NodeData, EdgeData>
): GraphTimelineHandle<NodeData, EdgeData> {
  const state = engine['state']
  if (state.suspendFilters.has('timeline'))
    throw new Error('This graph already has a timeline.')
  const document = element.ownerDocument
  const window = document.defaultView!
  const attributes = ['style', 'role', 'aria-label'].map(
    (name) => [name, element.getAttribute(name)] as const
  )

  let options = initialOptions
  let active = true
  let times: GraphTimes | null = null
  let timesVersion = -1
  /** The times behind the range and the bars. */
  let used: GraphTimes | null = null
  let filtered = false
  let start = 0
  let end = 0
  let step = 0
  let format: (time: number) => string = String
  /** The position of the slider. What the graph shows can lag in steps. */
  let position = 0
  let shown: number | null = null
  /** With `selectSpan`, the position of the first handle, and what is shown. */
  let from = 0
  let shownFrom = 0
  let spans = false
  /** Playing lets a span grow that covered everything, and moves any other. */
  let grows = false
  /** Names the moments that the applied filter has passed. */
  let applied = ''
  let suspended = false
  let frame: number | null = null
  let wantsAutoPlay =
    initialOptions.autoPlay === true &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== true

  // The first filter to run, so its context holds the whole graph.
  const read = ({
    sourceVersion,
    nodes,
    edges
  }: GraphViewFilterContext<NodeData, EdgeData>) => {
    if (times === null || timesVersion !== sourceVersion) {
      times = readGraphTimes(options, nodes, edges, options.selectSpan)
      timesVersion = sourceVersion
    }
    return times
  }
  const readCurrent = () => {
    const { version, nodes, edges } = engine.snapshot()
    return read({ sourceVersion: version, nodes, edges })
  }
  const createFilters = (
    time: number,
    first: number | null
  ): readonly GraphViewFilter<NodeData, EdgeData>[] => {
    const exists = (item: Parameters<typeof existsAt>[0]) =>
      first === null ? existsAt(item, time) : existsDuring(item, first, time)
    return [
      {
        id: 'graphspotlight-timeline-nodes',
        kind: 'node-filter',
        predicate: (node, context) => exists(read(context).nodes.get(node.key))
      },
      {
        id: 'graphspotlight-timeline-edges',
        kind: 'edge-filter',
        predicate: (edge) => exists(times?.edges.get(edge.key))
      }
    ]
  }

  const view = createTimelineElements(document)
  const { button, icon, slider, label } = view
  const spanSlider = createSpanSlider(document, {
    moveFrom: (progress) => moveSpan(toTime(progress), position),
    moveTo: (progress) => moveSpan(from, Math.max(from, toTime(progress))),
    shift(progress, length) {
      const width = length * (end - start)
      const first = Math.max(
        start,
        Math.min(toTime(progress), snap(end - width))
      )
      moveSpan(first, first + width)
    }
  })
  view.track.append(spanSlider.root)
  const toTime = (progress: number) =>
    snapNearest(start + progress * (end - start))

  /**
   * True when the times are the ones already in use. Moved nodes and new labels
   * do not change them, and neither do functions that an app writes inline.
   */
  function keepsTimes(): boolean {
    try {
      const next = readCurrent()
      if (used !== null && sameTimes(used, next)) {
        used = next
        return true
      }
    } catch {
      // The refresh that follows reports it.
    }
    applied = ''
    return false
  }

  /** Reads the range again. Returns false when there is nothing to move in. */
  function readRange(): boolean {
    used = readCurrent()
    const { moments, dates } = used
    const [first, last] = options.range ?? [moments[0], moments.at(-1)]
    const wasAtEnd = shown === null || position >= end
    const wasAtStart = from <= start
    start = Number(first)
    end = Number(last)
    if (!(end > start)) return false
    step = options.step ?? (!dates && moments.every(Number.isInteger) ? 1 : 0)
    if (!(step >= 0)) throw new RangeError('step must be zero or greater.')
    format = options.formatTime ?? createTimeFormat(used, [start, end])
    if (shown === null)
      position =
        options.defaultTime === undefined
          ? wantsAutoPlay
            ? start
            : end
          : clamp(Number(options.defaultTime))
    // Someone who watches live data at the end wants to stay there.
    else position = wasAtEnd ? end : clamp(position)

    const wasSpan = spans && shown !== null
    spans = options.selectSpan === true
    if (wasSpan) from = wasAtStart ? start : Math.min(clamp(from), position)
    else {
      from = start
      grows = true
      const span = shown === null && spans ? options.defaultSpan : undefined
      if (span) placeSpan(Number(span[0]), Number(span[1]))
    }
    return true
  }
  const clamp = (time: number) => Math.min(end, Math.max(start, time || 0))
  const snap = (time: number) =>
    step > 0 && time < end
      ? start + Math.floor((time - start) / step + 1e-9) * step
      : time

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }

  function placeSpan(first: number, last: number): void {
    from = clamp(Math.min(first, last))
    position = clamp(Math.max(first, last))
    grows = false
  }

  /** Shows the items of the slider position. */
  function commit(blend = false): void {
    const time = snap(position)
    const first = spans ? snap(from) : start
    const changed =
      shown !== null && (shown !== time || (spans && shownFrom !== first))
    shown = time
    shownFrom = first
    paint()
    if (!suspended) {
      const { moments } = used!
      const passed = [momentsUntil(moments, time)]
      if (spans)
        passed.push(
          momentsUntil(moments, first),
          momentsUntil(moments, first, true)
        )
      if (applied !== passed.join()) {
        applied = passed.join()
        const result = setControlFilters(
          state,
          'timeline',
          createFilters(time, spans ? first : null),
          blend
        )
        filtered = true
        if (!result.ok) report(result.error)
      }
    }
    if (!changed || !active) return
    if (spans) options.onSpanChange?.([first, time])
    else options.onTimeChange?.(time)
  }

  function paint(): void {
    // The slider glides on between two steps. The text names what is drawn.
    let text = format(shown ?? snap(position))
    const progress = (position - start) / (end - start)
    const before = spans ? (from - start) / (end - start) : 0
    if (spans) {
      const first = format(shownFrom)
      spanSlider.paint(before, progress, first, text)
      if (first !== text) text = `${first} – ${text}`
    } else {
      slider.value = String(progress)
      slider.setAttribute('aria-valuetext', text)
    }
    if (label.textContent !== text) label.textContent = text
    view.past.style.clipPath = `inset(0 ${(1 - progress) * 100}% 0 ${before * 100}%)`
  }

  /** What the bars show, to notice another selection or range. */
  let drawn: readonly unknown[] = []
  function drawBars(): void {
    const { moments } = used!
    const { selectedNodeIds, selectedEdgeIds } = state.interaction
    const next = options.compareSelection
      ? [moments, start, end, selectedNodeIds, selectedEdgeIds]
      : [moments, start, end]
    if (
      next.length === drawn.length &&
      next.every((value, index) => value === drawn[index])
    )
      return
    drawn = next
    const selected = options.compareSelection
      ? momentsOf(
          used!,
          engine.snapshot().edges,
          selectedNodeIds,
          selectedEdgeIds
        )
      : []
    view.drawBars(moments, selected, start, end)
    comparing = selected.length > 0
    colorBars(engine.getTheme())
  }

  let comparing = false
  function colorBars(theme: ResolvedTheme): void {
    // The rest turns gray, because a selection can have the color of the nodes.
    view.past.style.color = comparing ? theme.label.fill : theme.node.fill
    view.past.style.opacity = comparing ? '0.5' : '1'
    view.selected.style.color =
      engine.getInteractionStyles().selection.node?.stroke ?? theme.node.fill
  }

  /** Takes over new data or options. */
  function refresh(): void {
    let usable: boolean
    try {
      usable = readRange()
    } catch (error) {
      pause()
      hide()
      report(error)
      return
    }
    if (!usable) {
      pause()
      hide()
      return
    }
    style(engine.getTheme())
    drawBars()
    // The text of a span is long, so it gets a line of its own.
    label.style.minWidth = spans
      ? '100%'
      : `${Math.max(format(start).length, format(end).length)}ch`
    // Before the filter, so that the camera still frames the items of all times.
    reserveSpace()
    commit()
  }

  function hide(): void {
    element.style.display = 'none'
    shown = null
    applied = ''
    showAll()
    reserveSpace()
  }
  function showAll(): void {
    if (filtered) setControlFilters(state, 'timeline', [])
    filtered = false
  }

  let styled: ResolvedTheme | null = null
  function style(theme: ResolvedTheme): void {
    styled = theme
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', options.labels?.group ?? 'Timeline')
    element.style.cssText = `display:flex;flex-wrap:${spans ? 'wrap' : 'nowrap'};align-items:center;gap:${spans ? '2px' : '8px'} 8px;box-sizing:border-box;width:100%;padding:4px 12px 4px 4px;border:1px solid;border-radius:6px;font:13px/1.2 system-ui,sans-serif;`
    element.style.borderColor = theme.edge.stroke
    element.style.background = theme.backgroundColor
    element.style.color = theme.label.fill
    element.style.colorScheme = renderColorScheme(theme)
    slider.style.accentColor = theme.node.fill
    slider.setAttribute('aria-label', options.labels?.time ?? 'Time')
    slider.style.display = spans ? 'none' : 'block'
    label.style.textAlign = spans ? 'center' : 'right'
    spanSlider.style(
      spans,
      theme.node.fill,
      theme.backgroundColor,
      options.labels?.from ?? 'From',
      options.labels?.to ?? 'To'
    )
    colorBars(theme)
    paintButton()
  }

  function paintButton(): void {
    const playing = frame !== null
    const text = playing
      ? (options.labels?.pause ?? 'Pause')
      : (options.labels?.play ?? 'Play')
    button.title = text
    button.setAttribute('aria-label', text)
    icon.setAttribute('d', playing ? PAUSE_ICON : PLAY_ICON)
  }

  let reserved: HTMLElement | null = null
  /** Fits and the panels at the bottom make room for the timeline. */
  function reserveSpace(): void {
    const host = state.mountOwner?.container
    const height =
      host?.contains(element) && element.style.display !== 'none'
        ? element.offsetHeight
        : 0
    if (reserved && (height === 0 || reserved !== host))
      reserved.style.removeProperty('--graphspotlight-bottom')
    reserved = height > 0 ? host! : null
    reserved?.style.setProperty('--graphspotlight-bottom', `${height + 8}px`)
    setBottomInset(state, height > 0 ? height + 12 : 0)
  }

  function play(): void {
    if (!active || frame !== null || shown === null) return
    if (position >= end) {
      const width = position - from
      grows ||= from <= start
      from = start
      position = grows || !spans ? start : start + width
    } else if (position <= start) grows = true
    const width = position - from
    let last: number | null = null
    let committed = -Infinity
    const advance = (now: number) => {
      frame = window.requestAnimationFrame(advance)
      // Nothing moves under a pointer that holds a node.
      const waits = suspended || state.interaction.draggingNodeId !== null
      // After a pause of the page, go on instead of jumping ahead.
      const elapsed = last === null || waits ? 0 : Math.min(250, now - last)
      last = now
      const duration = options.playDurationMs ?? DEFAULT_PLAY_DURATION
      position = clamp(
        position + (elapsed / Math.max(1, duration)) * (end - start)
      )
      if (spans && !grows) from = Math.max(start, position - width)
      if (position >= end) {
        // First, so that `onPlayingChange` finds the last moment.
        commit(true)
        pause()
      } else if (!waits && now - committed >= PLAY_TICK) {
        committed = now
        commit(true)
      } else paint()
    }
    frame = window.requestAnimationFrame(advance)
    paintButton()
    options.onPlayingChange?.(true)
  }

  function pause(): void {
    wantsAutoPlay = false
    if (frame === null) return
    window.cancelAnimationFrame(frame)
    frame = null
    paintButton()
    options.onPlayingChange?.(false)
  }

  function moveTo(time: number): void {
    pause()
    position = clamp(time)
    from = Math.min(from, position)
    grows = false
    commit()
  }

  function moveSpan(first: number, last: number): void {
    pause()
    placeSpan(Math.min(first, last), last)
    commit()
  }

  /** Layouts must place the items of every time, or they would jump later. */
  function suspend(): void {
    if (!suspended) {
      suspended = true
      applied = ''
      showAll()
    }
    window.queueMicrotask(resume)
  }
  function resume(): void {
    if (!active || !suspended) return
    if (engine.getDiagnostics().runtime.activeLayouts > 0) return
    suspended = false
    if (shown !== null) commit()
    if (wantsAutoPlay) {
      wantsAutoPlay = false
      play()
    }
  }

  /** Stops where the slider is, also between two steps. */
  function stop(): void {
    if (frame === null) return
    commit()
    pause()
  }

  button.addEventListener('click', () => (frame === null ? play() : stop()))
  slider.addEventListener('input', () =>
    moveTo(snapNearest(start + Number(slider.value) * (end - start)))
  )
  const snapNearest = (time: number) =>
    step > 0 ? start + Math.round((time - start) / step) * step : time
  const moveByKey = (
    event: KeyboardEvent,
    move: (distance: number) => void
  ) => {
    const count = keySteps(event)
    if (count === 0) return
    event.preventDefault()
    move(count * (step || (end - start) / 100))
  }
  slider.addEventListener('keydown', (event) =>
    moveByKey(event, (distance) => moveTo(snap(position) + distance))
  )
  spanSlider.from.addEventListener('keydown', (event) =>
    moveByKey(event, (distance) => moveSpan(snap(from) + distance, position))
  )
  spanSlider.to.addEventListener('keydown', (event) =>
    moveByKey(event, (distance) =>
      moveSpan(from, Math.max(from, snap(position) + distance))
    )
  )

  const stopEvents = engine.onAnyLifecycle((event) => {
    if (
      event.type === 'layout:completed' ||
      event.type === 'layout:stale' ||
      event.type === 'layout:cancelled' ||
      event.type === 'layout:error'
    )
      window.queueMicrotask(resume)
    else if (event.type === 'engine:destroyed') {
      active = false
      if (frame !== null) window.cancelAnimationFrame(frame)
    } else if (event.type === 'render:after') {
      const theme = engine.getTheme()
      if (shown !== null && theme !== styled) {
        style(theme)
        paint()
      }
      if (shown !== null) drawBars()
    }
  })
  const stopGraph = engine.on('graph:changed', () => {
    if (active && !keepsTimes()) refresh()
  })

  const removePart = setViewPart(engine, 'time', {
    read() {
      // Everything, also when new data makes the timeline longer.
      if (shown === null || (position >= end && (!spans || from <= start)))
        return null
      return spans ? [shownFrom, shown] : shown
    },
    write(next) {
      if (!active || shown === null) return
      stop()
      if (spans) {
        const [first, last] = Array.isArray(next) ? next : [start, next ?? end]
        placeSpan(Number(first), Number(last))
        grows = next === null
        commit()
      } else moveTo(typeof next === 'number' ? next : end)
    },
    run() {
      if (!active || shown === null) return null
      const all = from <= start && position >= end
      if (spans) moveSpan(start, start + (all ? 0 : position - from))
      else moveTo(start)
      return { play, isPlaying: () => frame !== null }
    }
  })

  const dispose = () => {
    removePart()
    if (state.suspendFilters.get('timeline') === suspend)
      state.suspendFilters.delete('timeline')
    stopEvents()
    stopGraph()
    if (frame !== null) window.cancelAnimationFrame(frame)
    frame = null
    view.remove()
    for (const [name, value] of attributes)
      if (value === null) element.removeAttribute(name)
      else element.setAttribute(name, value)
    reserved?.style.removeProperty('--graphspotlight-bottom')
    if (active) {
      active = false
      showAll()
      setBottomInset(state, 0)
    }
  }
  element.append(button, view.track, label)
  const observer =
    window.ResizeObserver && new window.ResizeObserver(() => reserveSpace())
  state.suspendFilters.set('timeline', suspend)
  suspended = engine.getDiagnostics().runtime.activeLayouts > 0
  try {
    refresh()
  } catch (error) {
    dispose()
    throw error
  }
  observer?.observe(element)
  if (!suspended && wantsAutoPlay) {
    wantsAutoPlay = false
    play()
  }

  return Object.assign(
    () => {
      observer?.disconnect()
      dispose()
    },
    {
      update(next: GraphTimelineOptions<NodeData, EdgeData>) {
        const previous = options
        options = next
        if (!active) return
        if (
          previous.nodeTime !== next.nodeTime ||
          previous.edgeTime !== next.edgeTime ||
          previous.selectSpan !== next.selectSpan
        ) {
          times = null
          keepsTimes()
        }
        refresh()
      },
      play,
      pause: stop,
      isPlaying: () => frame !== null,
      getTime: () => shown,
      setTime(time: GraphTime) {
        if (active && shown !== null) moveTo(Number(time))
      },
      getSpan: (): readonly [number, number] | null =>
        spans && shown !== null ? [shownFrom, shown] : null,
      setSpan([first, last]: readonly [GraphTime, GraphTime]) {
        if (!active || !spans || shown === null) return
        pause()
        placeSpan(Number(first), Number(last))
        commit()
      }
    }
  )
}

function createTimelineElements(document: Document) {
  const svg = (box: string, path: SVGPathElement) => {
    const drawing = document.createElementNS(SVG, 'svg')
    drawing.setAttribute('viewBox', box)
    drawing.setAttribute('aria-hidden', 'true')
    drawing.setAttribute('fill', 'currentColor')
    drawing.append(path)
    return drawing
  }
  const button = document.createElement('button')
  button.type = 'button'
  button.style.cssText =
    'display:grid;place-items:center;flex:none;width:32px;height:32px;padding:0;border:0;border-radius:4px;background:none;color:inherit;cursor:pointer;'
  const icon = document.createElementNS(SVG, 'path')
  const picture = svg('0 0 16 16', icon)
  picture.setAttribute('width', '18')
  picture.setAttribute('height', '18')
  button.append(picture)

  const track = document.createElement('div')
  track.style.cssText = 'position:relative;flex:1;min-width:0;padding-top:13px;'
  // Everything, the part that is shown, and the selection.
  const bars = [0.25, 1, 1].map((opacity) =>
    createBars(document, BARS, opacity)
  )
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.min = '0'
  slider.max = '1'
  slider.step = 'any'
  slider.style.cssText =
    'display:block;width:100%;height:24px;margin:0;cursor:pointer;'
  track.append(...bars.map(({ drawing }) => drawing), slider)

  const label = document.createElement('span')
  // The slider announces the same text.
  label.setAttribute('aria-hidden', 'true')
  label.style.cssText =
    'flex:none;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;'

  return {
    button,
    icon,
    track,
    slider,
    label,
    past: bars[1].drawing,
    selected: bars[2].drawing,
    /** Shows when much changes, in total and for the selection. */
    drawBars(
      moments: readonly number[],
      selected: readonly number[],
      start: number,
      end: number
    ): void {
      const [all, some] = [moments, selected].map((times) =>
        countBars(times, start, end, BARS)
      )
      const most = Math.max(1, ...all)
      const toPath = (counts: readonly number[]) => drawBarPath(counts, most)
      bars[0].path.setAttribute('d', toPath(all))
      bars[1].path.setAttribute('d', toPath(all))
      bars[2].path.setAttribute('d', toPath(some))
    },
    remove() {
      for (const part of [button, track, label]) part.remove()
    }
  }
}
