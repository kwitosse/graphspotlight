import type { RawGraph } from '@graphspotlight/core'
import {
  createFlowVisuals,
  createGraphEngine,
  createGraphStructure,
  createLaneTableLayer,
  createLayoutUpdateController,
  createRegionLayer,
  startInitialLayout,
  type GraphEngineFitOptions,
  type GraphEngineLayoutRun,
  type GraphStyleRules
} from '@graphspotlight/engine'
import {
  finishLayout,
  isGroupViewNode,
  updateGraphPresentation
} from '@graphspotlight/engine/internal'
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
  createColorStyleScale
} from '@graphspotlight/renderer'
import { boxAttributes, createBoxText, measureBoxes } from './boxes'
import { createToolbar } from './controls'
import { attachExploring } from './explore'
import {
  createLayout,
  hasFixedPlaces,
  LARGE_NODES,
  nameRoom,
  needsSizes,
  nestingDepths,
  type Arrangement,
  type Size
} from './layout'
import {
  cardSize,
  CHART_RADIUS,
  createEdgeLook,
  createImages,
  createNodeLook
} from './looks'
import { exportPicture, getPng } from './pictures'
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
  getColors,
  interactionStyles,
  mix,
  renderTheme,
  watchMode
} from './theme'
import { createAxisLayer, readAxes, type Axes } from './axes'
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
      const dataUrl = getPng(renderer)
      if (model.save_image) return model.save_image(dataUrl)
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = 'graph.png'
      link.click()
    },
    toggleTable() {
      exploring.toggleTable(options)
      updateHeight()
    }
  })
  const table = document.createElement('div')
  table.className = 'graphspotlight-table'
  const timeline = document.createElement('div')
  timeline.className = 'graphspotlight-timeline'
  root.append(toolbar.element, stage, timeline, legend, table)
  el.append(root)

  let graph = model.get('_graph')
  let options = model.get('_options')
  let colors = getColors('default', 'light')
  let disposed = false
  let run = 0
  let cancelLayout = () => {}
  let arranging = false

  let boxes = getBoxes(graph, options)
  let card = getCard(graph, options)
  /** What drew the picture on screen, for its areas and bands. */
  let shown: Arrangement | undefined
  let axes: Axes | null = null
  let nodeLook: ReturnType<typeof createNodeLook> | null = null
  let edgeLook: ReturnType<typeof createEdgeLook> | null = null
  let lookKey = ''

  const boxText = createBoxText(
    () => boxes,
    () => colors.text
  )
  const images = createImages(() => renderer.invalidateVisuals())
  const flows = createFlowVisuals<EdgeData>({
    layout: {
      getFlows: () => shown?.getFlows?.() ?? [],
      getArcs: () => shown?.getArcs?.() ?? []
    }
  })
  const renderer = new CanvasGraphRenderer<NodeData, EdgeData>({
    labels: { minZoom: 0.1, edgeMinZoom: 0.6 },
    visuals: {
      node(node) {
        if (isGroupViewNode(node.key)) return null
        if (shown?.getArcs) return flows.node(node) as never
        return boxes ? boxText : drawsSizes(options) ? null : nodeLook
      },
      edge(edge, snapshot) {
        return shown?.getFlows
          ? (flows.edge(edge, snapshot) as never)
          : edgeLook
      }
    }
  })
  const engine = createGraphEngine<NodeData, EdgeData>({
    graph: toRawGraph(graph, model.get('_positions'), options, boxes ?? card),
    renderer
  })
  renderer.addLayer(
    createRegionLayer({
      layout: {
        getRegions: () =>
          shown?.getGeometry ? [] : (shown?.getRegions?.() ?? [])
      },
      fill: () => `${colors.edge}1f`,
      stroke: () => `${colors.edge}99`,
      // The nodes of a treemap have their own names.
      labels: ({ id }) => (options.layout === 'treemap' ? '' : id)
    })
  )
  renderer.addLayer(
    createLaneTableLayer({
      layout: { getGeometry: () => shown?.getGeometry?.() ?? null }
    })
  )

  renderer.addLayer(
    createAxisLayer(
      () => axes,
      () => ({ line: `${colors.edge}66`, text: colors.near })
    )
  )

  let closedGroups = options.collapsedGroups ?? []
  const structure = createGraphStructure<NodeData, EdgeData>({
    onChange() {},
    onCollapsedGroupsChange(ids) {
      closedGroups = ids
      if (updateGroups()) void arrange(true)
    },
    onCollapsedNodesChange() {},
    onError: (error) => console.error('GraphSpotlight:', error)
  })
  let presentation: ReturnType<typeof structure.update> = {}
  /** Returns true when nodes came into view that have no place yet. */
  function updateGroups(): boolean {
    const { groups = [] } = options
    const ids = new Set(groups.map(({ id }) => id))
    const next = structure.update({
      groups,
      collapsedGroupIds: closedGroups.filter((id) => ids.has(id))
    })
    const { needsLayout, errors } = updateGraphPresentation(
      engine,
      presentation,
      next
    )
    presentation = next
    for (const error of errors) console.error('GraphSpotlight:', error)
    return needsLayout
  }
  const isUnplaced = () =>
    engine.viewSnapshot().nodes.some(({ position }) => position === null)
  const updates = createLayoutUpdateController(engine)

  function select(selection: SelectionState) {
    applySelection(selection)
    // Closed groups and the lines between them are not part of the data.
    const known = new Set([...graph.nodes, ...graph.edges].map(({ id }) => id))
    model.set('_selection', {
      nodes: selection.selectedNodeIds
        .map(String)
        .filter((id) => known.has(id)),
      edges: selection.selectedEdgeIds.map(String).filter((id) => known.has(id))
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
    const { width, height } = engine.getViewport()
    const hasOpenGroups = engine
      .viewSnapshot()
      .groups?.some(({ collapsed }) => !collapsed)
    let job: { cancel(): void } | undefined
    let isCurrent = true
    cancelLayout = () => {
      isCurrent = false
      job?.cancel()
    }
    arranging = true
    const large = graph.nodes.length > LARGE_NODES
    if (!animate && large) {
      stage.style.visibility = 'hidden'
      message.textContent = 'Arranging the graph…'
    }
    const jobOptions = {
      animate: animate && graph.nodes.length <= 1000 && { durationMs: 420 },
      fitToView: isSized() ? FIT : false,
      ...((needsSizes(options) || card || options.hasSizes) &&
        // The first layouts have their own room for names.
        options.layout !== 'layers' && {
          measureNodes: {
            padding: needsSizes(options) && !card ? nameRoom(options, large) : 6
          }
        })
    } as const
    try {
      let next: Arrangement | undefined
      let finished: Promise<GraphEngineLayoutRun | null> | undefined
      if (options.layout === 'force' && hasOpenGroups) {
        // Only the automatic layout of the engine keeps groups apart.
        const started = startInitialLayout(engine, {
          ...jobOptions,
          rearrange: true
        })
        job = started
        finished = started?.finished
      } else {
        const layout = (next = createLayout(
          graph,
          options,
          boxes ?? card,
          isSized() ? { width, height } : undefined
        ))
        finished = finishLayout(
          engine,
          () => {
            const started = engine.startLayout(fromScratch(layout), jobOptions)
            job = started
            return started.finished
          },
          () => isCurrent
        )
      }
      shown = next
      axes = null
      renderer.invalidateVisuals()
      const result = await finished
      if (disposed || current !== run) return
      axes = readAxes(
        graph,
        options,
        new Map(
          engine
            .snapshot()
            .nodes.flatMap(({ key, position }) =>
              position ? [[key, position]] : []
            )
        ),
        shown?.getRegions?.() ?? []
      )
      if (axes || shown?.getRadii) {
        updateLook()
        if (isSized()) frame()
      }
      if (disposed || current !== run) return
      await result?.animation?.finished
      if (disposed || current !== run) return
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

  const createRange = () =>
    createColorStyleScale({
      domain: [0, 1],
      range: [...colors.range],
      missing: colors.other
    })
  let range = createRange()
  const color = (value: ColorValue | undefined, scale: ColorScale | null) => {
    if (typeof value === 'string') return value
    if (!scale) return undefined
    if (typeof value !== 'number') return colors.other
    return scale.kind === 'categories' ? colors.groups[value] : range.map(value)
  }

  function paint(color: string | undefined) {
    if (!boxes) return { fill: color }
    // Boxes hold text. Only a tint of the palette is quiet enough for that.
    const known = color && /^#[0-9a-f]{6}$/i.test(color) ? color : colors.other
    return {
      fill: mix(known, colors.surface, colors.mode === 'dark' ? 0.28 : 0.14),
      stroke: known,
      strokeWidth: 1.5
    }
  }

  function updateLook() {
    const mode = options.theme === 'auto' ? detectMode(el) : options.theme
    const { nodeColor, edgeColor, hasSizes, nodeStyle, edgeStyle } = options
    colors = getColors(options.palette, mode)
    range = createRange()
    root.dataset.mode = mode
    updateHeight()
    const { style } = root
    for (const [name, value] of Object.entries({
      surface: colors.surface,
      ink: colors.text
    }))
      if (options.palette && options.palette !== 'default')
        style.setProperty(`--gs-${name}`, value)
      else style.removeProperty(`--gs-${name}`)
    stage.setAttribute(
      'aria-label',
      `${options.title || 'Graph'}: ${graph.nodes.length} nodes and ${graph.edges.length} edges`
    )
    toolbar.update(graph, options)
    const key = JSON.stringify([mode, options.palette, nodeStyle, edgeStyle])
    if (key !== lookKey) {
      lookKey = key
      nodeLook = nodeStyle
        ? createNodeLook(
            nodeStyle,
            colors.visuals,
            ({ data }) =>
              color(data?.color, options.nodeColor) ?? colors.groups[0]!,
            images
          )
        : null
      edgeLook = edgeStyle ? createEdgeLook(edgeStyle) : null
    }
    renderer.invalidateVisuals()
    const large = graph.nodes.length > LARGE_NODES
    const radii = nodeStyle ? CHART_RADIUS : RADIUS
    const nesting = nestingDepths(graph, options)
    const isPack = options.layout === 'circle_pack'
    const circles = shown?.getRadii?.()
    // Bands are hard to follow when all of them have one color.
    const ownColors =
      !nodeColor && /^(sankey|chord)$/.test(options.layout)
        ? new Map(
            graph.nodes.map(({ id }, index) => [
              id,
              colors.groups[index % colors.groups.length]
            ])
          )
        : undefined
    const rules: GraphStyleRules<NodeData, EdgeData> = {
      nodes: [
        {
          id: 'data',
          appearance({ data, key }) {
            if (isGroupViewNode(key)) return {}
            const fill = color(data?.color, nodeColor) ?? ownColors?.get(key)
            // The circle of a parent is the ground for the ones inside.
            if (isPack && nesting?.parents.has(key))
              return {
                node: defined({
                  shape: 'circle' as const,
                  radius: circles?.get(key),
                  fill: `${colors.edge}2e`,
                  stroke: fill ?? colors.edge,
                  strokeWidth: 1
                })
              }
            // Cards have a ground and an outline of their own.
            if (card)
              return {
                node: {
                  fill: colors.visuals.surface!.fill,
                  stroke: colors.visuals.surface!.border,
                  strokeWidth: 1
                },
                label: { visible: false }
              }
            return {
              node: defined({
                ...paint(fill),
                shape: isPack ? 'circle' : data?.shape,
                radius:
                  circles?.get(key) ??
                  (hasSizes
                    ? radii.min +
                      // The area grows with the value, because people compare areas.
                      (radii.max - radii.min) * Math.sqrt(data?.size ?? 0)
                    : radii.default)
              }),
              ...(isPack && { label: { placement: 'inside' as const } })
            }
          }
        }
      ],
      edges: [
        {
          id: 'data',
          appearance: ({ data }) => {
            // The areas already show what is inside what.
            if (nesting && !options.layoutFields?.[0].includes('parentId'))
              return { edge: { opacity: 0 } }
            const width =
              typeof data?.size === 'number'
                ? EDGE_WIDTH.min + (EDGE_WIDTH.max - EDGE_WIDTH.min) * data.size
                : undefined
            return {
              edge: defined({
                stroke: color(data?.color, edgeColor),
                strokeWidth: width,
                // An arrowhead has to be wider than its line.
                arrow: data?.layout?.partner
                  ? { end: false }
                  : width && !large
                    ? { size: 5 + width * 1.8 }
                    : undefined
              })
            }
          }
        }
      ]
    }
    const theme = renderTheme(colors, large)
    engine.setTheme({
      ...theme,
      edge: {
        ...theme.edge,
        ...(boxes
          ? {
              shape: /[LR]/.test(options.direction[0]!)
                ? 'curve-horizontal'
                : 'curve-vertical'
            }
          : options.edgeShape && { shape: options.edgeShape })
      },
      // Below, unless the layout says where there is more room.
      label: { ...theme.label, placement: 'outside' }
    })
    engine.setInteractionStyles(interactionStyles(colors))
    engine.setStyleRules(rules)
    exploring.update(options, colors)
  }

  // The table comes on top, so that the graph keeps its room.
  function updateHeight() {
    root.style.height = `${options.height + exploring.extraHeight(options)}px`
  }

  function onData() {
    const before = options
    const known = new Set(graph.nodes.map(({ id }) => id))
    const earlier = graph
    graph = model.get('_graph')
    options = model.get('_options')
    boxes = getBoxes(graph, options)
    card = getCard(graph, options)
    const placed = engine.snapshot().nodes.length > 0
    // Positions from Python win. Everything else stays where it is.
    input.updateGraph(
      toRawGraph(graph, currentPositions(engine), options, boxes ?? card)
    )
    if (!isSame(before.collapsedGroups, options.collapsedGroups))
      closedGroups = options.collapsedGroups ?? []
    const regrouped = updateGroups()
    updateLook()
    selectionFromModel()
    message.textContent = ''
    const { nodes } = engine.snapshot()
    const added = isUnplaced()
      ? nodes.filter(({ position }) => position === null)
      : []
    const moved =
      !isSameLayout(before, options) ||
      !isSame(before.groups, options.groups) ||
      hasNewLayoutValues(earlier, graph)
    const changed =
      nodes.length !== known.size || nodes.some(({ key }) => !known.has(key))
    const explicit = graph.nodes.some(({ position }) => position)
    if (nodes.length === 0) {
      message.textContent = 'This graph has no nodes.'
    } else if (
      moved ||
      regrouped ||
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
      options.groups?.length ||
      card ||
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
    ({
      wheelAction: options.wheelZoom ? 'zoom' : 'page',
      drag: !hasFixedPlaces(options),
      dragGroups: true
    }) as const
  engine.mount(stage)
  const detachGroups = structure.mount(engine, renderer)
  stage.append(message)
  const exploring = attachExploring(
    {
      engine,
      renderer,
      model,
      stage,
      toolbar,
      legend,
      timeline,
      table,
      select
    },
    options,
    colors
  )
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
    graph.nodes.find((node) => node.id === id)?.label ||
    engine.viewSnapshot().nodes.find((node) => node.id === id)?.label ||
    String(id)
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
    boxes = getBoxes(graph, options)
    updateLook()
    if (!isSameLayout(before, options)) void arrange(true)
  }
  /** Python writes the file, because it knows the folder of the notebook. */
  async function save({ format, id }: Message) {
    try {
      const data = await exportPicture(renderer, format!, options.title)
      model.send?.({ type: 'saved', id, data })
    } catch (error) {
      model.send?.({ type: 'saved', id, error: String(error) })
    }
  }
  const onMessage = (content: Message) => {
    if (content.type === 'focus') reveal(content.ids ?? [])
    if (content.type === 'fit') frame()
    if (content.type === 'save') void save(content)
  }
  model.on('change:_graph', onData)
  model.on('change:_options', onOptions)
  model.on('change:_selection', selectionFromModel)
  model.on('msg:custom', onMessage)

  updateLook()
  updateGroups()
  selectionFromModel()
  if (graph.nodes.length === 0) message.textContent = 'This graph has no nodes.'
  else if (
    isUnplaced() ||
    (drawsMore(options) && !graph.nodes.some(({ position }) => position))
  )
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
    exploring.dispose()
    detachGroups()
    images.dispose()
    engine.destroy()
    root.remove()
  }
}

interface Message {
  readonly type?: string
  readonly ids?: string[]
  readonly format?: 'png' | 'svg' | 'pdf'
  readonly id?: number
}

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
  options.boxes && options.layout === 'layers' && !options.nodeStyle
    ? measureBoxes(graph)
    : undefined

const drawsSizes = ({ layout }: Options) =>
  /^(sankey|chord|circle_pack)$/.test(layout)

const getCard = ({ nodes }: GraphData, options: Options) =>
  drawsSizes(options) ? null : cardSize(options.nodeStyle, nodes)

/** Whether saved places are only a part of the picture, without its areas. */
const drawsMore = (options: Options) =>
  drawsSizes(options) || hasFixedPlaces(options) || options.layout === 'arc'

const isSame = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const isSameLayout = (a: Options, b: Options) =>
  isSame(
    [a.layout, a.direction, a.layoutOptions, cardless(a)],
    [b.layout, b.direction, b.layoutOptions, cardless(b)]
  )
/** Cards need more room than circles. */
const cardless = ({ nodeStyle }: Options) => nodeStyle?.name

/** Whether a value that the layout reads changed for an item that stays. */
function hasNewLayoutValues(before: GraphData, after: GraphData): boolean {
  const known = new Map(
    [...before.nodes, ...before.edges].map(({ id, layout }) => [id, layout])
  )
  return [...after.nodes, ...after.edges].some(
    ({ id, layout }) => known.has(id) && !isSame(known.get(id), layout)
  )
}

/** "Arrange again" does not depend on where the nodes are now. */
function fromScratch(layout: Arrangement): Arrangement {
  return {
    name: layout.name,
    ...(layout.capabilities && { capabilities: layout.capabilities }),
    run: (input, context) =>
      layout.run(
        {
          ...input,
          nodes: input.nodes.map((node) => ({ ...node, position: null })),
          bounds: null
        } as never,
        context as never
      )
  }
}

function toRawGraph(
  { nodes, edges }: GraphData,
  positions: Readonly<Record<string, readonly [number, number]>>,
  options: Options,
  size: Size | null | undefined
): RawGraph<NodeData, EdgeData> {
  // Names compete for space, and the first nodes win. The other layouts use
  // the order of the data.
  const { layout, hasSizes } = options
  // Large circles go below the ones inside them.
  const depths = nestingDepths({ nodes, edges }, options)?.depths
  const ordered = depths
    ? [...nodes].sort((a, b) => depths.get(a.id)! - depths.get(b.id)!)
    : layout === 'force'
      ? byWeight(nodes, edges, hasSizes)
      : nodes
  const isBox = getBoxes({ nodes, edges }, options) !== undefined
  return {
    nodes: ordered.map(({ id, label, position, ...data }) => {
      const at = position ?? positions[id]
      return {
        id,
        ...(size && { attributes: boxAttributes(size) }),
        // Boxes draw their own names.
        ...(isBox ? {} : { label }),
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
