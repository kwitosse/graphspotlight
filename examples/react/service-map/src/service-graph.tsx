import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent
} from 'react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type RawGraph
} from '@graphspotlight/core'
import type {
  GraphEdgeAnchorResolver,
  GraphEngine
} from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  type CustomGraphLayout,
  type GraphLayout
} from '@graphspotlight/layouts'
import {
  Graph,
  type GraphItemListOptions,
  type GraphRef
} from '@graphspotlight/react'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  CanvasGraphRenderer,
  createWaterpipeEdgeVisual,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import {
  exampleCall,
  findPath,
  traceSteps,
  type Call,
  type Health,
  type Metrics,
  type Peer,
  type ServiceMap,
  type Trace
} from './service-map'
import { loadHealth, type Load } from './load'
import { ContextMenu, type Menu, type MenuItem } from './context-menu'
import {
  cardSummary,
  healthMark,
  healthText,
  loadText,
  percent,
  rate
} from './format'
import { Icon, iconPaths } from './icon'
import {
  createOutlineLanes,
  outlineCard,
  outlineHeight,
  outlineLayout,
  placeOutline
} from './outline'
import { ReplayBar } from './replay-bar'

/** What the connections show: response health or how full they are. */
export type Mode = 'health' | 'load'

export type Selection =
  { type: 'peer'; id: string } | { type: 'connection'; id: string } | null

interface NodeData {
  peer: Peer
  health: Health
  detail: string
}
interface EdgeData {
  /** Percentage for the pipe. Without it, the edge is a plain line. */
  load?: number
}
interface Props {
  map: ServiceMap
  metrics: ReadonlyMap<string, Metrics>
  calls: ReadonlyMap<string, readonly Call[]>
  mode: Mode
  loads: ReadonlyMap<string, Load>
  /** 1 is the traffic in the traces. */
  traffic: number
  onMode: (mode: Mode) => void
  onTraffic: (traffic: number) => void
  selection: Selection
  /** The trace to play step by step, if any. */
  replay: Trace | null
  dark: boolean
  onReplay: (trace: Trace | null) => void
  onSelect: (selection: Selection) => void
}

interface Measures {
  width: number
  height: number
  /** Free space between two columns, where the connections turn. */
  gap: number
  /** Distance of the last turn from the target, and between two lanes. */
  turn: number
  lane: number
  layout: GraphLayout<NodeData> | CustomGraphLayout
  pipe: number
  fit: { padding: number; extent: 'rendered' }
}
const maxTraffic = 3
const wide: Measures = {
  width: 200,
  height: 66,
  gap: 72,
  turn: 18,
  lane: 15,
  pipe: 13,
  // Used through <Graph>, the layout spaces node centers, so the distances
  // include the card itself.
  layout: createHierarchicalLayout<NodeData>({
    direction: 'LR',
    rankSpacing: 200 + 72,
    nodeSpacing: 66 + 30
  }),
  fit: { padding: 32, extent: 'rendered' }
}
// Six columns side by side would shrink the names on a phone to 6 px. There
// the map is an indented list that keeps its size and scrolls with the page.
const compact: Measures = {
  ...outlineCard,
  gap: 0,
  turn: 0,
  lane: 0,
  pipe: 5,
  layout: outlineLayout,
  fit: { padding: 8, extent: 'rendered' }
}
const narrowScreen = '(max-width: 600px)'
function useMeasures() {
  return useSyncExternalStore(
    (notify) => {
      const query = matchMedia(narrowScreen)
      query.addEventListener('change', notify)
      return () => query.removeEventListener('change', notify)
    },
    () => (matchMedia(narrowScreen).matches ? compact : wide)
  )
}
/**
 * Connections leave a card on the right, turn in the gap before the target and
 * arrive on its left. Each one gets its own lane, so pipes never cover each
 * other. A connection that skips a column goes around the cards there. A target dragged behind its source gets a straight line.
 */
function createLanes(
  engine: GraphEngine<NodeData, EdgeData>,
  card: Measures
): GraphEdgeAnchorResolver<NodeData, EdgeData> {
  const step = card.lane
  let version = -1
  let lanes = new Map<string, { port: number; turn: number }>()
  let centers: { x: number; y: number }[] = []
  function update() {
    const snapshot = engine.snapshot()
    if (snapshot.version === version) return
    version = snapshot.version
    lanes = new Map()
    centers = snapshot.nodes.flatMap(({ position }) => position ?? [])
    const y = new Map(
      snapshot.nodes.map((node) => [node.id, node.position?.y ?? 0])
    )
    const bySource = Map.groupBy(snapshot.edges, (edge) => edge.source)
    for (const [source, edges] of bySource) {
      const from = y.get(source) ?? 0
      const sorted = edges
        .map((edge) => ({ id: edge.id, to: y.get(edge.target) ?? 0 }))
        .sort((a, b) => a.to - b.to)
      const spread = Math.min(step, (card.height - 6) / sorted.length)
      const above = sorted.filter(({ to }) => to < from).length
      sorted.forEach(({ id, to }, index) => {
        // The farthest target turns first, so lanes do not cross.
        const rank = to < from ? above - 1 - index : index - above
        lanes.set(String(id), {
          port: (index - (sorted.length - 1) / 2) * spread,
          turn: card.turn + Math.min(rank * step, card.gap - card.turn - 14)
        })
      })
    }
  }
  /** The closest free height for a line from one x to another. */
  function clearHeight(y: number, from: number, to: number) {
    const reach = card.height / 2 + step
    const between = centers.filter(
      ({ x }) => x - card.width / 2 > from && x + card.width / 2 < to
    )
    const free = (at: number) =>
      between.every((center) => Math.abs(center.y - at) >= reach)
    return (
      [y, ...between.flatMap((center) => [center.y - reach, center.y + reach])]
        .filter(free)
        .sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0] ?? y
    )
  }
  return ({ edge, source, target }) => {
    update()
    const lane = lanes.get(String(edge.id))
    const right = source.position.x + card.width / 2
    const turn = target.position.x - card.width / 2 - (lane?.turn ?? card.turn)
    if (!lane || turn < right) return null
    // A level connection stays level instead of bending by a few pixels.
    const level = Math.abs(source.position.y - target.position.y) < 1
    const port = source.position.y + (level ? 0 : lane.port)
    const height = clearHeight(port, right, turn)
    return {
      waypoints: [
        { x: right, y: port },
        ...(height === port
          ? []
          : [
              { x: right + step, y: port },
              { x: right + step, y: height }
            ]),
        { x: turn, y: height },
        { x: turn, y: target.position.y }
      ]
    }
  }
}
function createOutlineAnchors(engine: GraphEngine<NodeData, EdgeData>) {
  const node = (id: unknown) =>
    engine.snapshot().nodes.find((item) => item.id === id)?.position ??
    undefined
  return createOutlineLanes<NodeData, EdgeData>(
    () => engine.snapshot().edges,
    node
  )
}
// A canvas has a size limit. A longer map is zoomed and moved with fingers.
const maxMapHeight = 4000
const pageTouch = { touchOwnership: 'page' } as const
const palettes = {
  light: {
    background: '#f8faff',
    card: '#ffffff',
    border: '#ccd4e4',
    tile: '#f0f3fa',
    text: '#101932',
    muted: '#52607a',
    edge: '#9aa6bd',
    accent: '#324fe5',
    failing: '#d1293d',
    slow: '#b36200',
    healthy: '#52607a',
    idle: '#8793a9',
    onState: '#ffffff',
    pipe: '#a9b5cc',
    track: '#e6ebf5',
    fill: '#3455ef'
  },
  dark: {
    background: '#0a1020',
    card: '#131e34',
    border: '#30405b',
    tile: '#1d2a45',
    text: '#f1f5fb',
    muted: '#b6c1d2',
    edge: '#5c6c88',
    accent: '#9bb2ff',
    failing: '#ff7f8a',
    slow: '#ffbd62',
    healthy: '#b6c1d2',
    idle: '#8290a6',
    onState: '#0a1020',
    pipe: '#465877',
    track: '#18243d',
    fill: '#7f9bff'
  }
}
type Palette = (typeof palettes)['light']

export function ServiceGraph(props: Props) {
  const {
    map,
    metrics,
    calls,
    mode,
    loads,
    traffic,
    onMode,
    onTraffic,
    selection,
    replay,
    dark,
    onSelect,
    onReplay
  } = props
  const view = useRef<GraphRef<NodeData, EdgeData>>(null)
  const renderer = useRef<CanvasGraphRenderer<NodeData, EdgeData> | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const colors = dark ? palettes.dark : palettes.light
  const card = useMeasures()
  const { fit } = card
  const isOutline = card === compact
  const mapHeight = useMemo(
    () =>
      outlineHeight(
        placeOutline(
          map.peers.map(({ id }) => id),
          map.connections
        ).rows
      ),
    [map]
  )

  const steps = useMemo(
    () => (replay ? traceSteps(map, replay) : []),
    [map, replay]
  )
  const step = steps[Math.min(stepIndex, steps.length - 1)]
  useEffect(() => {
    setStepIndex(0)
    if (replay) setFocusId(null)
  }, [replay])

  // Showing only one service's paths removes the rest from the graph.
  const visible = useMemo(() => {
    if (focusId === null) return null
    const path = findPath(map, focusId)
    return new Set([...path.nodes, ...path.edges])
  }, [map, focusId])
  const shows = (id: string) => visible === null || visible.has(id)
  useEffect(() => {
    if (selection && visible && !visible.has(selection.id)) setFocusId(null)
  }, [selection, visible])
  useEffect(() => {
    view.current?.fitToView(fit)
  }, [visible, fit])

  // Selecting a service keeps every request path through it in full color.
  const active = useMemo(() => {
    if (step) {
      const ends = map.connections
        .filter(({ id }) => step.path.includes(id))
        .flatMap(({ source, target }) => [source, target])
      return new Set([...step.path, ...ends])
    }
    if (!selection) return null
    const connection = map.connections.find(({ id }) => id === selection.id)
    const path = connection
      ? {
          nodes: [connection.source, connection.target],
          edges: [connection.id]
        }
      : findPath(map, selection.id)
    return new Set([...path.nodes, ...path.edges])
  }, [map, selection, step])
  const faded = (id: string) => active !== null && !active.has(id)

  // Same IDs in every time window: only data and styles change, so
  // graphUpdatePolicy="preserve" keeps each service where it is.
  const graph = useMemo<RawGraph<NodeData, EdgeData>>(
    () => ({
      nodes: map.peers
        .filter(({ id }) => shows(id))
        .map((peer) => {
          const values = metrics.get(peer.id)!
          // A service is as busy as the fullest connection that leads to it.
          const incoming = map.connections
            .filter(({ target }) => target === peer.id)
            .map(({ id }) => loads.get(id)!.share)
          const busiest = incoming.length > 0 ? Math.max(...incoming) : null
          const showsLoad = mode === 'load' && !step
          const health = showsLoad ? loadHealth(busiest ?? 0) : values.health
          return {
            id: peer.id,
            // The card draws the name, so there is no separate label.
            data: {
              peer,
              health,
              detail: !showsLoad
                ? cardSummary(values)
                : busiest === null
                  ? `${rate(values.perMinute * traffic)} calls per min`
                  : `${percent(busiest)} load`
            },
            attributes: {
              [GRAPHORA_NODE_SIZE_ATTRIBUTE]: {
                width: card.width,
                height: card.height
              },
              [GRAPHORA_STYLE_ATTRIBUTE]: {
                opacity: faded(peer.id) ? 0.3 : 1,
                ...(health === 'failing' || health === 'slow'
                  ? { stroke: colors[health] }
                  : {})
              }
            }
          }
        }),
      edges: map.connections
        .filter(({ id }) => shows(id))
        .map((connection) => {
          const values = metrics.get(connection.id)!
          const load =
            mode === 'load' && !step ? loads.get(connection.id) : undefined
          const current = step?.connection === connection.id
          const bad = values.health === 'failing' || values.health === 'slow'
          return {
            id: connection.id,
            source: connection.source,
            target: connection.target,
            directed: true,
            data: load ? { load: load.share * 100 } : {},
            attributes: {
              [GRAPHORA_STYLE_ATTRIBUTE]: {
                stroke: step
                  ? current && step.span.failed
                    ? colors.failing
                    : step.path.includes(connection.id)
                      ? colors.accent
                      : colors.edge
                  : load
                    ? colors.pipe
                    : bad && mode === 'health'
                      ? colors[values.health]
                      : colors.edge,
                strokeWidth: 1.25 + Math.log10(1 + values.perMinute) * 1.25,
                opacity: faded(connection.id)
                  ? 0.15
                  : values.calls === 0
                    ? 0.4
                    : 1,
                ...(connection.async ? { strokeDash: [6, 5] } : {})
              }
            }
          }
        })
    }),
    [map, metrics, active, visible, mode, loads, traffic, step, colors, card]
  )

  const selected = useMemo(
    () => ({
      selectedNodeIds: selection?.type === 'peer' ? [selection.id] : [],
      selectedEdgeIds: selection?.type === 'connection' ? [selection.id] : []
    }),
    [selection]
  )

  const theme = useMemo(
    () => ({
      backgroundColor: colors.background,
      node: {
        shape: 'rounded-rect' as const,
        fill: colors.card,
        stroke: colors.border,
        strokeWidth: 1
      },
      edge: { stroke: colors.edge, arrow: { size: 8 } }
    }),
    [colors]
  )
  const interactionStyles = useMemo(
    () => ({
      hover: {
        node: { stroke: colors.accent, strokeWidth: 2 },
        edge: { stroke: colors.accent, strokeWidth: 4 }
      },
      selection: {
        node: { stroke: colors.accent, strokeWidth: 3 },
        edge: { stroke: colors.accent, strokeWidth: 5 }
      }
    }),
    [colors]
  )
  const createRenderer = useCallback(() => {
    const visual = createCardVisual(colors, card)
    renderer.current = new CanvasGraphRenderer<NodeData, EdgeData>({
      visuals: {
        node: () => visual,
        edge: createWaterpipeEdgeVisual<NodeData, EdgeData>({
          utilization: 'load',
          width: card.pipe,
          widthUnit: 'world',
          trackColor: colors.track,
          // Amber when busy, red when over capacity.
          fillColor: (edge) => {
            const health = loadHealth((edge.data?.load ?? 0) / 100)
            return health === 'healthy' ? colors.fill : colors[health]
          },
          override: (edge) => (edge.data?.load === undefined ? null : undefined)
        })
      },
      // Lines shrink with the cards when the map is zoomed out.
      worldEdgeStroke: { minPixels: 1 }
    })
    return renderer.current
  }, [colors, card])

  // Frame the whole map again when the page gives it a different size.
  useEffect(() => {
    const engine = view.current?.getEngine()
    return engine?.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize')) engine.fitToView(fit)
    })
  }, [colors, fit])

  // Dots run along the current call. They stand still with reduced motion.
  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine || !renderer.current) return
    renderer.current.setEdgeFlow(
      step
        ? {
            enabled: true,
            activeEdgeIds: [step.connection],
            dotColor: step.span.failed ? colors.failing : colors.accent,
            dotRadius: 4,
            spacing: 22,
            speed: 60,
            sourceContext: () => ({
              source: engine.snapshot(),
              view: engine.viewSnapshot()
            })
          }
        : { enabled: false }
    )
  }, [step, colors, card])

  const peerName = (id: string) =>
    map.peers.find((peer) => peer.id === id)?.name ?? id
  const connectionName = (id: string) => {
    const connection = map.connections.find((item) => item.id === id)
    return connection
      ? `${peerName(connection.source)} → ${peerName(connection.target)}`
      : id
  }

  // Keyboard and screen reader users hear the text that the cards draw.
  const itemList = useMemo<GraphItemListOptions<NodeData, EdgeData>>(
    () => ({
      label: 'Services and connections',
      nodesLabel: 'Services',
      edgesLabel: 'Connections',
      itemLabel: (item) => {
        if (item.type === 'edge') {
          const load = item.edge.data?.load
          const name = connectionName(String(item.edge.id))
          return load === undefined
            ? name
            : `${name}, ${percent(load / 100)} load`
        }
        const { peer, health, detail } = item.node.data!
        const texts = mode === 'load' && !step ? loadText : healthText
        const bad = health === 'failing' || health === 'slow'
        return [peer.name, bad && texts[health], detail]
          .filter(Boolean)
          .join(', ')
      }
    }),
    [map, mode, step]
  )

  function openMenu(
    point: { x: number; y: number },
    target: { type: 'node' | 'edge'; id: string } | null
  ) {
    const showAll: MenuItem = {
      label: 'Show whole map',
      run: () => setFocusId(null)
    }
    if (!target) {
      setMenu({
        ...point,
        title: 'Service map',
        items: [
          { label: 'Fit map', run: () => view.current?.fitToView(fit) },
          mode === 'health'
            ? { label: 'Show load', run: () => onMode('load') }
            : { label: 'Show health', run: () => onMode('health') },
          ...(focusId === null ? [] : [showAll])
        ]
      })
      return
    }
    const { type, id } = target
    const name = type === 'node' ? peerName(id) : connectionName(id)
    const example = exampleCall(calls.get(id) ?? [])
    setMenu({
      ...point,
      title: name,
      items: [
        {
          label: 'Show details',
          run: () =>
            onSelect({ type: type === 'node' ? 'peer' : 'connection', id })
        },
        ...(example
          ? [
              {
                label: example.failed
                  ? 'Play slowest failed trace'
                  : 'Play slowest trace',
                run: () => onReplay(example.trace)
              }
            ]
          : []),
        ...(type === 'node'
          ? [
              focusId === id
                ? showAll
                : { label: 'Show only its paths', run: () => setFocusId(id) }
            ]
          : []),
        {
          label: 'Copy name',
          run: () => void navigator.clipboard?.writeText(name).catch(() => {})
        }
      ]
    })
  }

  const scrollsWithPage = isOutline && mapHeight <= maxMapHeight
  // The library leaves touches to the page here, so the app times a long press.
  const press = useRef<ReturnType<typeof setTimeout>>()
  const endPress = () => clearTimeout(press.current)
  useEffect(() => endPress, [])
  function startPress(event: PointerEvent<HTMLElement>) {
    endPress()
    if (!scrollsWithPage || event.pointerType !== 'touch') return
    if (!(event.target instanceof HTMLCanvasElement)) return
    const box = event.currentTarget.getBoundingClientRect()
    const point = { x: event.clientX - box.left, y: event.clientY - box.top }
    press.current = setTimeout(() => {
      const hit = view.current?.getEngine()?.pick(point)
      openMenu(
        point,
        hit?.type === 'node'
          ? { type: 'node', id: String(hit.nodeId) }
          : hit?.type === 'edge'
            ? { type: 'edge', id: String(hit.edgeId) }
            : null
      )
    }, 450)
  }

  // The traffic at which the first connection reaches its capacity.
  const limit = Math.min(
    ...map.connections.map(
      ({ id }) => loads.get(id)!.capacity / metrics.get(id)!.perMinute
    )
  )
  const shownTraffic = Math.round(traffic * 100)

  return (
    <>
      <div className="toolbar">
        {step ? (
          <ReplayBar
            key={replay?.id}
            name={connectionName(step.connection)}
            step={step}
            index={Math.min(stepIndex, steps.length - 1)}
            count={steps.length}
            onStep={setStepIndex}
            onClose={() => onReplay(null)}
          />
        ) : (
          <>
            <fieldset className="tabs">
              <legend className="sr-only">Connections show</legend>
              {(['health', 'load'] as const).map((value) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === value}
                    onChange={() => onMode(value)}
                  />
                  {value === 'health' ? 'Health' : 'Load'}
                </label>
              ))}
            </fieldset>
            {mode === 'load' ? (
              <label className="traffic">
                <span>Traffic</span>
                <span className="traffic-range">
                  {limit <= maxTraffic && (
                    <span
                      className={
                        traffic > limit
                          ? 'traffic-limit traffic-over'
                          : 'traffic-limit'
                      }
                      style={{ '--at': limit / maxTraffic }}
                    >
                      Full at {Math.ceil(limit * 100)}%
                    </span>
                  )}
                  <input
                    className="range"
                    type="range"
                    min={0}
                    max={maxTraffic * 100}
                    step={5}
                    value={shownTraffic}
                    style={{ '--fill': `${shownTraffic / maxTraffic}%` }}
                    onChange={(event) =>
                      onTraffic(Number(event.target.value) / 100)
                    }
                  />
                </span>
                <output>{shownTraffic}%</output>
              </label>
            ) : (
              <p className="hint">
                Right-click or long-press the map for more.
              </p>
            )}
            {focusId !== null && (
              <button
                className="button"
                type="button"
                onClick={() => setFocusId(null)}
              >
                Show whole map
              </button>
            )}
          </>
        )}
        <button
          className="button quiet icon"
          type="button"
          aria-label="Fit map"
          title="Fit map"
          onClick={() => view.current?.fitToView(fit)}
        >
          <Icon name="fit" />
        </button>
      </div>
      <div
        className="map"
        style={
          isOutline ? { height: Math.min(mapHeight, maxMapHeight) } : undefined
        }
        onPointerDown={startPress}
        onPointerUp={endPress}
        // The browser cancels the pointer when it starts to scroll.
        onPointerCancel={endPress}
        onContextMenu={(event) => {
          if (scrollsWithPage) event.preventDefault()
        }}
      >
        <Graph<NodeData, EdgeData>
          // Another card size needs a new layout.
          key={card.width}
          ref={view}
          className="map-surface"
          ariaLabel={`Service map with ${map.peers.length} services and dependencies. The list next to it has the same information.`}
          graph={graph}
          graphUpdatePolicy="preserve"
          layout={card.layout}
          fitToViewOnLayout={fit}
          theme={theme}
          interactionStyles={interactionStyles}
          interactive={scrollsWithPage ? pageTouch : true}
          itemList={itemList}
          rendererFactory={createRenderer}
          selection={selected}
          onReady={(api) => {
            const engine = api.getEngine()
            engine?.setEdgeAnchors(
              isOutline
                ? createOutlineAnchors(engine)
                : createLanes(engine, card)
            )
          }}
          onContextMenu={(event) => {
            event.nativeEvent.preventDefault()
            openMenu(
              event.screenPoint,
              event.type === 'node:context-menu'
                ? { type: 'node', id: String(event.nodeId) }
                : event.type === 'edge:context-menu'
                  ? { type: 'edge', id: String(event.edgeId) }
                  : null
            )
          }}
          onLongPress={({ screenPoint, target }) =>
            openMenu(
              screenPoint,
              target?.type === 'node'
                ? { type: 'node', id: String(target.nodeId) }
                : target?.type === 'edge'
                  ? { type: 'edge', id: String(target.edgeId) }
                  : null
            )
          }
          onSelectionChange={({ selectedNodeIds, selectedEdgeIds }) => {
            const [node] = selectedNodeIds
            const [edge] = selectedEdgeIds
            if (node !== undefined) onSelect({ type: 'peer', id: String(node) })
            else if (edge !== undefined)
              onSelect({ type: 'connection', id: String(edge) })
            else onSelect(null)
          }}
        />
        {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
      </div>
    </>
  )
}

/** Draws a service card. Selection and hover still come from the node style. */
function createCardVisual(
  colors: Palette,
  { width, height }: Measures
): CanvasNodeVisual<NodeData> {
  const small = width < 200
  const left = -width / 2
  const top = -height / 2
  const font = 'system-ui, sans-serif'
  const icons = {
    service: new Path2D(iconPaths.service),
    database: new Path2D(iconPaths.database),
    external: new Path2D(iconPaths.external)
  }
  return {
    measuredBody: 'replace',
    bounds: () => ({ minX: left, minY: top, maxX: -left, maxY: -top }),
    hitTest: ({ x, y }) =>
      Math.abs(x) <= width / 2 && Math.abs(y) <= height / 2,
    draw(context, { node }) {
      const data = node.data
      if (!data) return
      const inset = node.style.strokeWidth / 2
      context.beginPath()
      context.roundRect(
        left + inset,
        top + inset,
        width - inset * 2,
        height - inset * 2,
        8
      )
      context.fillStyle = node.style.fill
      context.fill()
      context.strokeStyle = node.style.stroke
      context.lineWidth = node.style.strokeWidth
      if (data.peer.kind === 'external') context.setLineDash([5, 4])
      context.stroke()
      context.setLineDash([])

      // Only problems get color, so they stand out on a large map.
      const bad = data.health === 'failing' || data.health === 'slow'
      const color = colors[data.health]
      context.beginPath()
      // Without room for an icon, a filled edge marks a problem.
      if (small) context.roundRect(left, top, bad ? 5 : 0, height, [8, 0, 0, 8])
      else context.roundRect(left + 11, -19, 38, 38, 6)
      context.fillStyle = bad ? color : colors.tile
      context.fill()
      if (!small) {
        context.save()
        context.translate(left + 30, 0)
        context.scale(0.92, 0.92)
        context.translate(-12, -12)
        context.lineWidth = 1.75
        context.lineCap = context.lineJoin = 'round'
        context.strokeStyle = bad ? colors.onState : colors.text
        context.stroke(icons[data.peer.kind])
        context.restore()
      }

      const textLeft = left + (small ? 11 : 58)
      const room = width / 2 - textLeft - 5
      context.textAlign = 'left'
      context.textBaseline = 'middle'
      context.fillStyle = colors.text
      context.font = `600 ${small ? 14 : 17}px ${font}`
      context.fillText(
        shorten(context, data.peer.name, room),
        textLeft,
        small ? -8 : -10
      )
      context.fillStyle = bad ? color : colors.muted
      context.font = `${bad ? 600 : 450} ${small ? 12 : 14}px ${font}`
      // The mark says the same as the color.
      const detail = bad
        ? `${healthMark[data.health]} ${data.detail}`
        : data.detail
      context.fillText(shorten(context, detail, room), textLeft, small ? 9 : 11)
    }
  }
}

function shorten(
  context: CanvasRenderingContext2D,
  text: string,
  width: number
): string {
  if (context.measureText(text).width <= width) return text
  let end = text.length
  while (end > 1 && context.measureText(`${text.slice(0, end)}…`).width > width)
    end--
  return `${text.slice(0, end)}…`
}
