import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createLayoutUpdateController,
  type GraphEngineFitOptions,
  type GraphStyleRules
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  type GraphListItem,
  createSelectionState,
  selectionToInteractionRenderState,
  type SelectionState
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createColorStyleScale,
  exportGraphImage
} from '@graphspotlight/renderer'
import {
  boxAttributes,
  createBoxText,
  measureBoxes,
  tint,
  type Boxes
} from './boxes'
import { createToolbar, renderLegend } from './controls'
import { createLayout, LARGE_NODES } from './layout'
import type {
  ColorScale,
  ColorValue,
  EdgeData,
  GraphData,
  Model,
  NodeData,
  Options
} from './model'
import {
  detectMode,
  interactionStyles,
  OTHER,
  PALETTE,
  RANGE,
  renderTheme,
  SURFACE,
  watchMode,
  type Mode
} from './theme'
import './widget.css'

const PADDING = 24
const FIT: GraphEngineFitOptions = {
  extent: 'rendered',
  maxZoom: 1.25,
  padding: PADDING
}
const RADIUS = { default: 14, min: 8, max: 30 }
const EDGE_WIDTH = { min: 1, max: 7 }
// What the controller for new nodes accepts in one step.
const PLACED_TOGETHER = { nodes: 2000, edges: 6000, added: 256 }

function render({ model, el }: { model: Model; el: HTMLElement }) {
  const { ownerDocument: document } = el
  const root = document.createElement('div')
  root.className = 'graphspotlight'
  const stage = document.createElement('div')
  stage.className = 'graphspotlight-stage'
  stage.setAttribute('role', 'region')
  const message = document.createElement('div')
  message.className = 'graphspotlight-message'
  message.setAttribute('role', 'status')
  const legend = document.createElement('div')
  legend.className = 'graphspotlight-legend'
  const toolbar = createToolbar(document, {
    zoom(factor) {
      const { center, zoom } = engine.getViewport()
      engine.setZoomViewport({ center, zoom: zoom * factor })
    },
    fit: () => frame(),
    arrange: () => void arrange(true),
    saveImage() {
      const { dataUrl } = exportGraphImage(renderer, {
        scope: 'graph',
        scale: 'fit',
        pixelRatio: 2,
        padding: 32
      })
      if (model.save_image) return model.save_image(dataUrl)
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = 'graph.png'
      link.click()
    },
    find(name) {
      const wanted = name.toLowerCase()
      const { nodes } = graph
      const node =
        nodes.find(({ label }) => label.toLowerCase() === wanted) ??
        nodes.find(({ label }) => label.toLowerCase().includes(wanted))
      if (!node) return false
      select({ selectedNodeIds: [node.id], selectedEdgeIds: [] })
      reveal([node.id])
      return true
    }
  })
  root.append(toolbar.element, stage, legend)
  el.append(root)

  let graph = model.get('_graph')
  let options = model.get('_options')
  let mode: Mode = 'light'
  let disposed = false
  let run = 0
  let cancelLayout = () => {}
  let arranging = false

  let boxes = getBoxes(graph, options)

  const boxText = createBoxText(
    () => boxes,
    () => renderTheme(mode, false).label!.fill!
  )
  const renderer = new CanvasGraphRenderer<NodeData, EdgeData>({
    labels: { minZoom: 0.1, edgeMinZoom: 0.6 },
    visuals: { node: () => (boxes ? boxText : null) }
  })
  const engine = createGraphEngine<NodeData, EdgeData>({
    graph: toRawGraph(graph, model.get('_positions'), options, boxes),
    renderer
  })
  const updates = createLayoutUpdateController(engine)

  function select(selection: SelectionState) {
    applySelection(selection)
    model.set('_selection', {
      nodes: selection.selectedNodeIds.map(String),
      edges: selection.selectedEdgeIds.map(String)
    })
    model.save_changes()
  }
  function applySelection(selection: SelectionState) {
    engine.setInteractionState(
      selectionToInteractionRenderState(
        createSelectionState(selection),
        engine.getInteractionState()
      )
    )
  }
  function selectionFromModel() {
    const { nodes, edges } = model.get('_selection')
    applySelection({ selectedNodeIds: nodes, selectedEdgeIds: edges })
  }

  function savePositions() {
    const positions: Record<string, [number, number]> = {}
    for (const { key, position } of engine.snapshot().nodes)
      if (position)
        positions[key] = [
          Math.round(position.x * 100) / 100,
          Math.round(position.y * 100) / 100
        ]
    model.set('_positions', positions)
    model.save_changes()
  }

  function reveal(ids: readonly string[]) {
    const points = engine
      .snapshot()
      .nodes.flatMap(({ key, position }) =>
        ids.includes(key) && position ? [position] : []
      )
    if (points.length === 0 || !isSized()) return
    const xs = points.map(({ x }) => x)
    const ys = points.map(({ y }) => y)
    const [left, right] = [Math.min(...xs), Math.max(...xs)]
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
    const { width, height, zoom } = engine.getViewport()
    engine.animateViewport(
      {
        center: { x: (left + right) / 2, y: (top + bottom) / 2 },
        // Zooms out when the nodes need it, and in until names are readable.
        zoom: Math.min(
          Math.max(zoom, 0.9),
          (width * 0.8) / Math.max(1, right - left),
          (height * 0.8) / Math.max(1, bottom - top)
        )
      },
      { durationMs: 300, reducedMotion: reducedMotion() }
    )
  }

  // Notebooks create the output before it has a size.
  const isSized = () => {
    const { width, height } = engine.getViewport()
    return Math.min(width, height) > 2 * PADDING
  }
  let waiting: ResizeObserver | undefined
  /** Shows the whole graph, at the latest when there is room for it. */
  function frame() {
    waiting?.disconnect()
    waiting = undefined
    if (isSized()) return void engine.fitToView(FIT)
    waiting = new ResizeObserver(() => {
      if (isSized()) frame()
    })
    waiting.observe(stage)
  }

  /** Runs the chosen layout. Later calls and new data replace earlier ones. */
  async function arrange(animate: boolean) {
    cancelLayout()
    const current = ++run
    const layout = createLayout(graph, options, boxes)
    const controller = new AbortController()
    cancelLayout = () => controller.abort()
    arranging = true
    if (!animate && graph.nodes.length > LARGE_NODES) {
      stage.style.visibility = 'hidden'
      message.textContent = 'Arranging the graph…'
    }
    try {
      const store = engine.snapshot()
      // "Arrange again" starts from scratch, like the first time.
      const input = {
        ...engine.viewSnapshot(),
        nodes: store.nodes.map((node) => ({ ...node, position: null })),
        bounds: null
      }
      const result = await layout.run(
        input as never,
        {
          signal: controller.signal
        } as never
      )
      if (disposed || current !== run) return
      const motion = engine.animateLayoutResult(result, {
        durationMs: animate && graph.nodes.length <= 1000 ? 420 : 0,
        reducedMotion: reducedMotion(),
        fitToView: animate && isSized() ? FIT : false
      })
      cancelLayout = () => motion.cancel()
      const { status } = await motion.finished
      if (disposed || current !== run) return
      // Zooming meanwhile must not leave the nodes halfway.
      if (status === 'cancelled') engine.applyLayoutResult(result)
      arranging = false
      if (!animate || !isSized()) frame()
      savePositions()
      message.textContent = ''
    } catch (error) {
      if (disposed || current !== run) return
      arranging = false
      message.textContent =
        'The layout failed. The browser console has details.'
      console.error('GraphSpotlight: the layout failed.', error)
    } finally {
      if (current === run) stage.style.visibility = ''
    }
  }

  const color = (value: ColorValue | undefined, scale: ColorScale | null) => {
    if (typeof value === 'string') return value
    if (!scale) return undefined
    if (typeof value !== 'number') return OTHER[mode]
    return scale.kind === 'categories'
      ? PALETTE[mode][value]
      : ranges[mode].map(value)
  }

  function paint(color: string | undefined) {
    if (!boxes) return { fill: color }
    // Boxes hold text. Only a tint of the palette is quiet enough for that.
    const known = color && /^#[0-9a-f]{6}$/i.test(color) ? color : OTHER[mode]
    return {
      fill: tint(known, SURFACE[mode], mode === 'dark' ? 0.28 : 0.14),
      stroke: known,
      strokeWidth: 1.5
    }
  }

  function updateLook() {
    mode = options.theme === 'auto' ? detectMode(el) : options.theme
    root.dataset.mode = mode
    root.style.height = `${options.height}px`
    stage.setAttribute(
      'aria-label',
      `${options.title || 'Graph'}: ${graph.nodes.length} nodes and ${graph.edges.length} edges`
    )
    toolbar.update(graph, options)
    renderLegend(legend, options, mode)
    const large = graph.nodes.length > LARGE_NODES
    const { nodeColor, edgeColor, hasSizes } = options
    const rules: GraphStyleRules<NodeData, EdgeData> = {
      nodes: [
        {
          id: 'data',
          appearance: ({ data }) => ({
            node: defined({
              ...paint(color(data?.color, nodeColor)),
              radius: hasSizes
                ? RADIUS.min +
                  // The area grows with the value, because people compare areas.
                  (RADIUS.max - RADIUS.min) * Math.sqrt(data?.size ?? 0)
                : RADIUS.default
            })
          })
        }
      ],
      edges: [
        {
          id: 'data',
          appearance: ({ data }) => {
            const width =
              typeof data?.size === 'number'
                ? EDGE_WIDTH.min + (EDGE_WIDTH.max - EDGE_WIDTH.min) * data.size
                : undefined
            return {
              edge: defined({
                stroke: color(data?.color, edgeColor),
                strokeWidth: width,
                // An arrowhead has to be wider than its line.
                arrow: width && !large ? { size: 5 + width * 1.8 } : undefined
              })
            }
          }
        }
      ]
    }
    const theme = renderTheme(mode, large)
    engine.setTheme(
      boxes
        ? {
            ...theme,
            edge: {
              ...theme.edge,
              shape: /[LR]/.test(options.direction[0]!)
                ? 'curve-horizontal'
                : 'curve-vertical'
            }
          }
        : theme
    )
    engine.setInteractionStyles(interactionStyles(mode))
    engine.setStyleRules(rules)
  }

  function onData() {
    const before = options
    const known = new Set(graph.nodes.map(({ id }) => id))
    graph = model.get('_graph')
    options = model.get('_options')
    boxes = getBoxes(graph, options)
    const placed = engine.snapshot().nodes.length > 0
    // Positions from Python win. Everything else stays where it is.
    input.updateGraph(
      toRawGraph(graph, currentPositions(engine), options, boxes)
    )
    updateLook()
    selectionFromModel()
    message.textContent = ''
    const { nodes } = engine.snapshot()
    const added = nodes.filter(({ position }) => position === null)
    const moved =
      before.layout !== options.layout || before.direction !== options.direction
    const changed =
      nodes.length !== known.size || nodes.some(({ key }) => !known.has(key))
    const explicit = graph.nodes.some(({ position }) => position)
    if (nodes.length === 0) {
      message.textContent = 'This graph has no nodes.'
    } else if (
      moved ||
      // An update stops the layout before all nodes are in their places.
      arranging ||
      !placed ||
      (options.layout !== 'force' && changed && !explicit)
    ) {
      void arrange(placed)
    } else if (added.length > 0) {
      void placeNew(added.map(({ id }) => String(id)))
    } else savePositions()
  }

  /** Places only the new nodes, next to their neighbors. */
  async function placeNew(ids: readonly string[]) {
    cancelLayout()
    const current = ++run
    if (
      ids.length > PLACED_TOGETHER.added ||
      ids.length * 2 > graph.nodes.length ||
      graph.nodes.length > PLACED_TOGETHER.nodes ||
      graph.edges.length > PLACED_TOGETHER.edges
    )
      return arrange(true)
    const job = updates.request({ addedNodeIds: ids, kind: 'new-nodes' })
    cancelLayout = () => job.cancel()
    try {
      await job.finished
    } catch (error) {
      console.error('GraphSpotlight: new nodes could not be placed.', error)
    }
    if (disposed || current !== run) return
    if (engine.snapshot().nodes.some(({ position }) => position === null))
      return arrange(true)
    savePositions()
  }

  const policy = () =>
    ({ wheelAction: options.wheelZoom ? 'zoom' : 'page' }) as const
  engine.mount(stage)
  stage.append(message)
  // Large graphs need to fit as well.
  engine.setViewport({ minZoom: 0.02 })
  const input = attachGraphInput(stage, engine, renderer, {
    policy,
    get highlightNeighbors() {
      return options.highlightNeighbors
    },
    tooltip: (item) =>
      (item.type === 'node:tooltip'
        ? item.node.data?.tooltip
        : item.edge.data?.tooltip) || null,
    onSelectionChange: select,
    onDragLifecycle: ({ phase }) => {
      if (phase === 'completed') savePositions()
    }
  })
  const nameOf = (id: unknown) =>
    graph.nodes.find((node) => node.id === id)?.label || String(id)
  // Boxes draw the name themselves, so the nodes have no label.
  const itemLabel = (item: GraphListItem<NodeData, EdgeData>) => {
    if (item.type === 'node') return nameOf(item.node.id)
    const { edge } = item
    const ends = `${nameOf(edge.source)} ${edge.directed ? '→' : '—'} ${nameOf(edge.target)}`
    return edge.label ? `${edge.label}, ${ends}` : ends
  }
  const list = attachGraphItemList(
    stage,
    engine,
    { policy, onSelectionChange: select },
    { itemLabel }
  )
  const stopWatching = watchMode(el, updateLook)
  // Notebooks bind arrow keys and single letters to their cells.
  const keepKeys = (event: KeyboardEvent) => event.stopPropagation()
  stage.addEventListener('keydown', keepKeys)

  const onOptions = () => {
    const before = options
    options = model.get('_options')
    updateLook()
    if (
      before.layout !== options.layout ||
      before.direction !== options.direction
    )
      void arrange(true)
  }
  const onMessage = (content: { type?: string; ids?: string[] }) => {
    if (content.type === 'focus') reveal(content.ids ?? [])
    if (content.type === 'fit') frame()
  }
  model.on('change:_graph', onData)
  model.on('change:_options', onOptions)
  model.on('change:_selection', selectionFromModel)
  model.on('msg:custom', onMessage)

  updateLook()
  selectionFromModel()
  if (graph.nodes.length === 0) message.textContent = 'This graph has no nodes.'
  else if (engine.snapshot().nodes.some(({ position }) => position === null))
    void arrange(false)
  else frame()

  return () => {
    disposed = true
    cancelLayout()
    waiting?.disconnect()
    model.off('change:_graph', onData)
    model.off('change:_options', onOptions)
    model.off('change:_selection', selectionFromModel)
    model.off('msg:custom', onMessage)
    stopWatching()
    list()
    input()
    updates.dispose()
    engine.destroy()
    root.remove()
  }
}

const range = (mode: Mode) =>
  createColorStyleScale({
    domain: [0, 1],
    range: RANGE[mode],
    missing: OTHER[mode]
  })
const ranges = { light: range('light'), dark: range('dark') }

const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches

function defined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as T
}

function currentPositions(engine: {
  snapshot(): {
    readonly nodes: readonly {
      readonly key: string
      readonly position: { readonly x: number; readonly y: number } | null
    }[]
  }
}) {
  return Object.fromEntries(
    engine
      .snapshot()
      .nodes.flatMap(({ key, position }) =>
        position ? [[key, [position.x, position.y] as const]] : []
      )
  )
}

const getBoxes = (graph: GraphData, options: Options) =>
  options.boxes && options.layout === 'layers' ? measureBoxes(graph) : undefined

function toRawGraph(
  { nodes, edges }: GraphData,
  positions: Readonly<Record<string, readonly [number, number]>>,
  { layout, hasSizes }: Options,
  boxes: Boxes | undefined
): RawGraph<NodeData, EdgeData> {
  // Names compete for space, and the first nodes win. The other layouts use
  // the order of the data.
  const ordered = layout === 'force' ? byWeight(nodes, edges, hasSizes) : nodes
  return {
    nodes: ordered.map(({ id, label, position, ...data }) => {
      const at = position ?? positions[id]
      return {
        id,
        ...(boxes ? { attributes: boxAttributes(boxes) } : { label }),
        data,
        ...(at ? { position: { x: at[0], y: at[1] } } : {})
      }
    }),
    edges: edges.map(({ id, source, target, directed, label, ...data }) => ({
      id,
      source,
      target,
      directed,
      data,
      ...(label ? { label } : {})
    }))
  }
}

/** Large nodes first, or the ones with many connections. */
function byWeight(
  nodes: GraphData['nodes'],
  edges: GraphData['edges'],
  hasSizes: boolean
): GraphData['nodes'] {
  const weights = new Map<string, number>()
  if (hasSizes) for (const { id, size } of nodes) weights.set(id, size ?? 0)
  else
    for (const { source, target } of edges)
      for (const id of [source, target])
        weights.set(id, (weights.get(id) ?? 0) + 1)
  return [...nodes].sort(
    (a, b) => (weights.get(b.id) ?? 0) - (weights.get(a.id) ?? 0)
  )
}

export default { render }
