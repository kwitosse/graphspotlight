import type { RawGraph } from '@graphspotlight/core'
import type {
  GraphEdgeAnchorResolver,
  GraphStyleRules,
  GraphViewFilter
} from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref
} from 'react'
import { useMedia } from './hooks'
import { iconPaths } from './icon'
import { neighborsOf, planRun, type Link } from './layout'
import type { Player } from './player'
import { baseName, type Kind, type Run, type Step } from './run'

interface NodeData {
  /** Index of the step that makes this node appear. */
  from: number
  step: Step | null
  path: string
  touches: number
  /** Index of the first step that changed the file. */
  changedFrom: number
  radius: number
}
interface EdgeData {
  link: Link
  change: boolean
}
export interface StageHandle {
  fit(): void
  /** The node of a file next to a step. */
  fileNear(path: string, step: number): string | null
  toImage(): string | undefined
}

const palettes = {
  light: {
    background: '#fafbfe',
    prompt: '#101932',
    message: '#101932',
    read: '#257de0',
    search: '#0f8a8a',
    edit: '#c77700',
    run: '#55617a',
    agent: '#6a4fd8',
    other: '#55617a',
    failed: '#d1293d',
    file: '#ffffff',
    changed: '#fff1d6',
    line: '#a3aec3',
    icon: '#ffffff',
    label: '#1b2540',
    quiet: '#66728c',
    accent: '#324fe5'
  },
  dark: {
    background: '#0d1426',
    prompt: '#f1f5fb',
    message: '#f1f5fb',
    read: '#4b9bf0',
    search: '#3bbcb6',
    edit: '#ffbd62',
    run: '#93a0b8',
    agent: '#a693ff',
    other: '#93a0b8',
    failed: '#ff7f8a',
    file: '#16213a',
    changed: '#46341a',
    line: '#4d5b77',
    icon: '#0d1426',
    label: '#e8edf7',
    quiet: '#93a0b8',
    accent: '#9bb2ff'
  }
}
type Palette = (typeof palettes)['light']

const POP = 280
const LARGE = 1200
const WINDOW = 300
const RING = 7
const icons = Object.fromEntries(
  Object.entries(iconPaths).map(([name, path]) => [name, new Path2D(path)])
) as Record<keyof typeof iconPaths, Path2D>

/** What the drawing code needs to know about the current moment. */
interface Moment {
  at: number
  /** Steps before `first` are left out while a long run plays. */
  first: number
  shown: number
  still: boolean
}

export function RunGraph({
  handle,
  run,
  player,
  shown,
  dark,
  selected,
  onSelect
}: {
  handle: Ref<StageHandle>
  run: Run
  player: Player
  /** How many steps have started. */
  shown: number
  dark: boolean
  selected: string | null
  onSelect(id: string | null): void
}) {
  const view = useRef<GraphRef<NodeData, EdgeData>>(null)
  const renderer = useRef<CanvasGraphRenderer<NodeData, EdgeData> | null>(null)
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const touch = useMedia('(pointer: coarse)')
  const narrow = useMedia('(max-width: 800px)')
  const colors = dark ? palettes.dark : palettes.light
  const [following, setFollowing] = useState(true)
  const isMoving = useRef(false)

  const plan = useMemo(() => planRun(run), [run])
  const graph = useMemo(() => toGraph(run, plan), [run, plan])
  const { timeline } = player
  const moment = useMemo<Moment>(
    () => ({ at: player.at(), first: 0, shown: 0, still: reducedMotion }),
    [player, reducedMotion]
  )

  const camera = useMemo(() => createCamera(run, plan), [run, plan])
  const setCamera = useCallback((viewport: Frame) => {
    isMoving.current = true
    // A long run needs a smaller scale than the default allows.
    view.current?.setViewport({
      ...viewport,
      minZoom: Math.min(0.1, viewport.zoom)
    })
    isMoving.current = false
  }, [])
  const padding = useMemo(
    () =>
      narrow
        ? { top: 56, right: 44, bottom: 40, left: 44 }
        : { top: 64, right: 64, bottom: 72, left: 64 },
    [narrow]
  )
  const target = useCallback(
    (whole = false): Frame | null => {
      const viewport = view.current?.getViewport()
      if (!viewport) return null
      const { at } = moment
      return camera({
        width: viewport.width,
        height: viewport.height,
        shown: moment.shown,
        padding,
        // The finished graph is worth a look as a whole.
        smallest:
          whole || at >= timeline.length - 1000 ? 0 : narrow ? 0.62 : 0.7
      })
    },
    [camera, moment, padding, narrow, timeline]
  )

  useImperativeHandle(handle, () => ({
    fit() {
      setFollowing(false)
      const frame = target(true)
      if (frame) setCamera(frame)
    },
    fileNear: (path, step) =>
      plan.files.find((file) => file.path === path && file.steps.includes(step))
        ?.id ?? null,
    toImage: () =>
      view.current?.exportImage({
        scope: 'graph',
        scale: 'fit',
        pixelRatio: 2,
        padding: 40
      })?.dataUrl
  }))

  // Nodes stay where they are. Growing only means that a filter lets more of
  // them through.
  const viewFilters = useMemo<readonly GraphViewFilter<NodeData, EdgeData>[]>(
    () => [
      {
        id: 'steps',
        kind: 'node-filter',
        predicate: ({ data }) =>
          data!.from >= moment.first && data!.from < moment.shown
      },
      {
        id: 'links',
        kind: 'edge-filter',
        predicate: ({ data }) => data!.link.step < moment.shown
      }
    ],
    [moment]
  )

  // One loop for the clock, the camera and the drawing.
  useEffect(() => {
    let frame = 0
    let last = performance.now()
    const large = run.steps.length > LARGE
    function draw(now: number) {
      frame = 0
      const engine = view.current?.getEngine()
      if (!engine) return
      const passed = Math.min(100, now - last)
      last = now
      moment.at = player.at()
      const started = timeline.started(moment.at)
      // The camera shows a small part then, and each step costs less.
      const first =
        large && following && player.isPlaying()
          ? Math.max(0, started - WINDOW)
          : 0
      const changed = started !== moment.shown || first !== moment.first
      moment.shown = started
      moment.first = first
      if (changed) engine.refreshView()

      let isCameraMoving = false
      if (following) {
        const to = target()
        const from = engine.getViewport()
        if (to) {
          // Without motion, the camera jumps. Otherwise it closes a part of
          // the distance in each frame, which never starts or stops hard.
          const share = moment.still ? 1 : 1 - Math.exp(-passed / 420)
          const zoom = from.zoom * (to.zoom / from.zoom) ** share
          const x = from.center.x + (to.center.x - from.center.x) * share
          const y = from.center.y + (to.center.y - from.center.y) * share
          const distance =
            Math.hypot(to.center.x - x, to.center.y - y) * zoom +
            Math.abs(Math.log(to.zoom / zoom)) * 300
          isCameraMoving = distance > 0.5
          if (
            Math.hypot(from.center.x - x, from.center.y - y) * zoom > 0.05 ||
            Math.abs(from.zoom - zoom) > 0.0002
          )
            setCamera({ center: { x, y }, zoom })
        }
      }
      const playing = player.isPlaying()
      if (changed || (playing && !large && !moment.still))
        engine.invalidateRender()
      if (playing || isCameraMoving) request()
    }
    function request() {
      if (frame === 0) frame = requestAnimationFrame(draw)
    }
    function wake() {
      if (frame !== 0) return
      last = performance.now()
      request()
    }
    wake()
    const stop = player.subscribe(wake)
    const observer = new ResizeObserver(wake)
    observer.observe(host.current!)
    return () => {
      cancelAnimationFrame(frame)
      frame = 0
      stop()
      observer.disconnect()
    }
  }, [player, timeline, run, moment, following, target, setCamera, colors])

  // Bring a step that was chosen in the list into view.
  const isFollowing = useRef(following)
  isFollowing.current = following
  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine || selected === null) return
    const point =
      plan.steps[run.steps.findIndex(({ id }) => id === selected)] ??
      plan.files.find(({ id }) => id === selected)
    if (!point) return
    moment.at = player.at()
    moment.shown = timeline.started(moment.at)
    moment.first = 0
    engine.refreshView()
    const { width, height, ...current } = engine.getViewport()
    // The camera may still be on its way to where it will stop.
    const { center, zoom } = (isFollowing.current && target()) || current
    if (
      Math.abs(point.x - center.x) * zoom < width / 2 - 60 &&
      Math.abs(point.y - center.y) * zoom < height / 2 - 60 &&
      zoom > 0.35
    )
      return
    setFollowing(false)
    setCamera({ center: { x: point.x, y: point.y }, zoom: Math.max(zoom, 0.8) })
  }, [selected, plan, run, player, timeline, moment, target, setCamera])

  const createRenderer = useCallback(() => {
    const visual = createStepVisual(colors, moment, timeline)
    renderer.current = new CanvasGraphRenderer<NodeData, EdgeData>({
      visuals: { node: () => visual },
      worldEdgeStroke: { minPixels: 0.75 },
      labels: {
        mode: 'automatic',
        avoidNodeOverlap: true,
        minZoom: 0.42,
        collisionPadding: 1,
        nodeGap: 3
      }
    })
    return renderer.current
  }, [colors, moment, timeline])

  const theme = useMemo(
    () => ({ backgroundColor: colors.background }),
    [colors]
  )
  const styleRules = useMemo<GraphStyleRules<NodeData, EdgeData>>(
    () => ({
      nodes: [
        {
          id: 'item',
          appearance: ({ data }) => {
            const { step, radius } = data!
            const isBig = step?.kind === 'prompt' || step?.kind === 'agent'
            return {
              node: {
                fill: step ? colors[toneOf(step)] : colors.file,
                stroke: step ? colors.background : colors.line,
                strokeWidth: step ? 2 : 1.5,
                // Room for the ring of a running step.
                radius: radius + RING
              },
              label: {
                fill: step ? colors.label : colors.quiet,
                fontSize: isBig ? 12.5 : 11.5,
                fontWeight: isBig ? '650' : '500',
                maxWidth: isBig ? 170 : 100,
                maxLines: step?.kind === 'prompt' ? 2 : 1
              }
            }
          }
        }
      ],
      edges: [
        {
          id: 'link',
          appearance: ({ data }) => {
            const { link, change } = data!
            const isFile = link.type === 'file'
            return {
              edge: {
                stroke: isFile
                  ? change
                    ? colors.edit
                    : colors.read
                  : colors.line,
                strokeWidth: isFile ? (change ? 1.75 : 1.25) : 2.5,
                opacity: isFile ? (change ? 0.7 : 0.32) : 1,
                shape: isFile ? 'curve-vertical' : 'curve-horizontal',
                arrow: { end: false, size: 5 },
                ...(link.type === 'turn' ? { strokeDash: [2, 6] } : {})
              }
            }
          }
        }
      ]
    }),
    [colors]
  )
  const interactionStyles = useMemo(
    () => ({
      dimmed: {
        node: { opacity: 0.2 },
        edge: { opacity: 0.08 },
        label: { fill: colors.quiet, opacity: 0.35 }
      },
      highlight: {
        node: { stroke: colors.background, strokeWidth: 2 },
        edge: { stroke: colors.quiet, strokeWidth: 2.5, opacity: 1 },
        label: { fill: colors.label, fontWeight: '600' }
      },
      hover: { node: { stroke: colors.accent, strokeWidth: 3 } },
      selection: { node: { stroke: colors.accent, strokeWidth: 4 } }
    }),
    [colors]
  )
  const highlight = useMemo(() => {
    if (selected === null) return {}
    const { nodes, edges } = neighborsOf(plan, selected)
    return { highlightedNodeIds: nodes, highlightedEdgeIds: edges }
  }, [plan, selected])
  const selection = useMemo(
    () => ({ selectedNodeIds: selected === null ? [] : [selected] }),
    [selected]
  )
  const edgeAnchors = useCallback<GraphEdgeAnchorResolver<NodeData, EdgeData>>(
    ({ edge, source, target }) => {
      const { type, waypoints } = edge.data!.link
      if (waypoints) return { waypoints }
      // Lines end at the visible circle, not at the ring around it.
      const from = source.style.radius - RING
      const to = target.style.radius - RING
      if (type === 'file') {
        const down = target.position.y > source.position.y ? 1 : -1
        return {
          source: offset(source.position, 0, down * from),
          target: offset(target.position, 0, -down * to)
        }
      }
      return {
        source: offset(source.position, from, 0),
        target: offset(target.position, -to, 0)
      }
    },
    []
  )

  // Dots run towards the steps that work right now.
  useEffect(() => {
    const incoming = Map.groupBy(
      plan.links.filter(({ type }) => type !== 'turn'),
      ({ step }) => step
    )
    let current = ''
    function update() {
      const engine = view.current?.getEngine()
      if (!engine || !renderer.current) return
      const at = player.at()
      const active: string[] = []
      if (player.isPlaying())
        for (let step = timeline.started(at) - 1; step >= 0; step--)
          if (timeline.end[step]! > at)
            active.push(...(incoming.get(step) ?? []).map(({ id }) => id))
      const key = active.join()
      if (key === current) return
      current = key
      renderer.current.setEdgeFlow(
        active.length > 0
          ? {
              enabled: true,
              activeEdgeIds: active.slice(0, 60),
              dotColor: colors.accent,
              dotRadius: 2.5,
              spacing: 18,
              speed: 70,
              sourceContext: () => ({
                source: engine.snapshot(),
                view: engine.viewSnapshot()
              })
            }
          : { enabled: false }
      )
    }
    update()
    return player.subscribe(update)
  }, [player, plan, timeline, colors])

  const host = useRef<HTMLDivElement>(null)
  return (
    <div className="graph-host" ref={host}>
      <Graph
        ref={view}
        className="graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        rendererFactory={createRenderer}
        theme={theme}
        focusOnPointerDown={!touch}
        styleRules={styleRules}
        viewFilters={viewFilters}
        edgeAnchors={edgeAnchors}
        interactionStyles={interactionStyles}
        highlight={highlight}
        selection={selection}
        tooltip={(item) =>
          item.type === 'node:tooltip' && item.node.data
            ? (
                item.node.data.step?.input ||
                item.node.data.path ||
                item.node.data.step?.label ||
                ''
              ).slice(0, 160)
            : null
        }
        onViewportChange={() => {
          if (!isMoving.current) setFollowing(false)
        }}
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          onSelect(id === undefined ? null : String(id))
        }
        ariaLabel={`${run.title}: ${shown} of ${run.steps.length} steps. The list next to the graph has the same information.`}
      />
      {!following && (
        <button
          type="button"
          className="button follow"
          onClick={() => setFollowing(true)}
        >
          Follow the agent
        </button>
      )}
    </div>
  )
}

const offset = (
  { x, y }: { x: number; y: number },
  right: number,
  down: number
) => ({
  x: x + right,
  y: y + down
})

function toneOf(step: Step): Kind | 'failed' {
  return step.failed ? 'failed' : step.kind
}

function toGraph(
  run: Run,
  plan: ReturnType<typeof planRun>
): RawGraph<NodeData, EdgeData> {
  return {
    nodes: [
      ...run.steps.map((step, index) => ({
        id: step.id,
        label: step.label,
        position: plan.steps[index]!,
        data: {
          from: index,
          step,
          path: '',
          touches: 0,
          changedFrom: Infinity,
          radius:
            step.kind === 'prompt' || step.kind === 'agent'
              ? 23
              : step.kind === 'message'
                ? 15
                : 18
        }
      })),
      ...plan.files.map((file) => ({
        id: file.id,
        label: baseName(file.path),
        position: { x: file.x, y: file.y },
        data: {
          from: Math.min(...file.steps),
          step: null,
          path: file.path,
          touches: file.steps.length,
          changedFrom:
            file.steps.find((at) => run.steps[at]!.kind === 'edit') ?? Infinity,
          radius: Math.min(22, 13 + file.steps.length * 1.5)
        }
      }))
    ],
    edges: plan.links.map((link) => ({
      id: link.id,
      source: link.source,
      target: link.target,
      directed: true,
      data: {
        link,
        change: link.type === 'file' && run.steps[link.step]!.kind === 'edit'
      }
    }))
  }
}

interface Frame {
  center: { x: number; y: number }
  zoom: number
}

/** Shows everything while that is readable, then stays with the newest steps. */
function createCamera(run: Run, plan: ReturnType<typeof planRun>) {
  const boxes = [{ minX: 0, minY: 0, maxX: 0, maxY: 0 }]
  const fileSpots = new Map<number, { x: number; y: number }[]>()
  for (const file of plan.files) {
    const first = Math.min(...file.steps)
    fileSpots.set(first, [...(fileSpots.get(first) ?? []), file])
  }
  let box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  run.steps.forEach((_, index) => {
    box = { ...box }
    for (const { x, y } of [
      plan.steps[index]!,
      ...(fileSpots.get(index) ?? [])
    ]) {
      box.minX = Math.min(box.minX, x)
      box.maxX = Math.max(box.maxX, x)
      box.minY = Math.min(box.minY, y)
      box.maxY = Math.max(box.maxY, y)
    }
    boxes.push(box)
  })
  return ({
    width,
    height,
    shown,
    padding,
    smallest
  }: {
    width: number
    height: number
    shown: number
    padding: { top: number; right: number; bottom: number; left: number }
    smallest: number
  }): Frame | null => {
    if (width === 0 || height === 0) return null
    const all = boxes[Math.max(1, shown)]!
    const roomX = Math.max(40, width - padding.left - padding.right)
    const roomY = Math.max(40, height - padding.top - padding.bottom)
    const fitting = Math.min(
      1.15,
      roomX / Math.max(1, all.maxX - all.minX),
      roomY / Math.max(1, all.maxY - all.minY)
    )
    const zoom = Math.max(smallest, fitting)
    const shift = {
      x: (padding.right - padding.left) / 2 / zoom,
      y: (padding.bottom - padding.top) / 2 / zoom
    }
    // The newest steps decide where to look when not everything fits.
    const recent = plan.steps.slice(Math.max(0, shown - 6), Math.max(1, shown))
    const along = (
      low: number,
      high: number,
      room: number,
      values: number[]
    ) => {
      const half = room / 2 / zoom
      if (high - low <= half * 2) return (low + high) / 2
      const wanted =
        values.reduce((sum, value) => sum + value, 0) / values.length
      return Math.min(high - half, Math.max(low + half, wanted))
    }
    return {
      center: {
        x:
          along(
            all.minX,
            all.maxX,
            roomX,
            recent.map(({ x }) => x)
          ) + shift.x,
        y:
          along(
            all.minY,
            all.maxY,
            roomY,
            recent.map(({ y }) => y)
          ) + shift.y
      },
      zoom
    }
  }
}

function createStepVisual(
  colors: Palette,
  moment: Moment,
  timeline: Player['timeline']
): CanvasNodeVisual<NodeData, EdgeData> {
  return {
    bounds: ({ style }) => ({
      minX: -style.radius,
      minY: -style.radius,
      maxX: style.radius,
      maxY: style.radius
    }),
    hitTest: ({ x, y }, { node }) => Math.hypot(x, y) <= node.style.radius,
    draw(context, { node }) {
      const { data, style } = node
      if (!data) return
      const radius = style.radius - RING
      const age = moment.at - timeline.start[data.from]!
      const pop =
        moment.still || age >= POP ? 1 : easeOut(Math.max(0, age) / POP)
      context.save()
      context.scale(pop, pop)
      if (data.step) {
        const { step } = data
        const running =
          step.end > step.start && moment.at < timeline.end[data.from]!
        // A step can only be known as failed once it is over.
        const fill = running && step.failed ? colors[step.kind] : style.fill
        if (running) {
          const wave = moment.still ? 0.5 : (moment.at % 900) / 900
          context.beginPath()
          context.arc(0, 0, radius + 1 + wave * (RING - 2), 0, Math.PI * 2)
          context.strokeStyle = fill
          context.globalAlpha *= 1 - wave
          context.lineWidth = 2.5
          context.stroke()
          context.globalAlpha /= 1 - wave || 1
        }
        const isMessage = step.kind === 'message'
        context.beginPath()
        context.arc(0, 0, radius, 0, Math.PI * 2)
        context.fillStyle = isMessage ? colors.background : fill
        context.fill()
        context.lineWidth = isMessage
          ? Math.max(2, style.strokeWidth)
          : style.strokeWidth
        context.strokeStyle =
          isMessage && style.stroke !== colors.accent ? fill : style.stroke
        context.stroke()
        icon(context, step.kind, isMessage ? fill : colors.icon, radius / 20)
        if (step.failed && !running) failedMark(context, radius, colors)
      } else {
        const changed = data.changedFrom < moment.shown
        const width = radius * 0.84
        context.beginPath()
        context.roundRect(-width, -radius, width * 2, radius * 2, 4)
        context.fillStyle = changed ? colors.changed : style.fill
        context.fill()
        context.lineWidth = Math.max(changed ? 2 : 0, style.strokeWidth)
        context.strokeStyle =
          style.stroke === colors.accent
            ? colors.accent
            : changed
              ? colors.edit
              : colors.line
        context.stroke()
        // Three lines of text make it a page.
        context.beginPath()
        for (const [y, end] of [
          [-0.36, 0.42],
          [0, 0.42],
          [0.36, 0.05]
        ] as const) {
          context.moveTo(-radius * 0.42, y * radius)
          context.lineTo(radius * end, y * radius)
        }
        context.lineWidth = 1.75
        context.lineCap = 'round'
        context.strokeStyle = changed ? colors.edit : colors.quiet
        context.stroke()
      }
      context.restore()
    }
  }
}

function icon(
  context: CanvasRenderingContext2D,
  name: Kind,
  color: string,
  size: number
) {
  context.save()
  context.scale(size, size)
  context.translate(-12, -12)
  context.lineWidth = 2
  context.lineCap = context.lineJoin = 'round'
  context.strokeStyle = color
  context.stroke(icons[name])
  context.restore()
}

/** The mark says the same as the red color. */
function failedMark(
  context: CanvasRenderingContext2D,
  radius: number,
  colors: Palette
) {
  const at = radius * 0.74
  context.beginPath()
  context.arc(at, -at, 8, 0, Math.PI * 2)
  context.fillStyle = colors.background
  context.fill()
  context.lineWidth = 1.75
  context.strokeStyle = colors.failed
  context.stroke()
  context.beginPath()
  context.moveTo(at, -at - 3.5)
  context.lineTo(at, -at + 0.5)
  context.moveTo(at, -at + 3.6)
  context.lineTo(at, -at + 3.7)
  context.lineWidth = 2
  context.lineCap = 'round'
  context.stroke()
}

/** Ends slightly above its size first, which makes a node pop in. */
const easeOut = (share: number) =>
  1 + 2.7 * (share - 1) ** 3 + 1.7 * (share - 1) ** 2
