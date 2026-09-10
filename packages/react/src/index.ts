import * as React from 'react'

import {
  corePackageName,
  type GraphEvent,
  type GraphId,
  type PackageInfo,
  type Point,
  type RawGraph
} from '@graphora/core'
import {
  createGraphEngine,
  createGraphPositionMemory,
  enginePackageName,
  type GraphEngine,
  type GraphEngineLayoutOptions,
  type GraphEngineLayoutRun,
  type GraphPositionMemory
} from '@graphora/engine'
import {
  applyNodeDragPosition,
  clickEventFromPick,
  clearHover,
  clearSelection,
  createHoverState,
  createHighlightState,
  createSelectionState,
  dragToInteractionRenderState,
  endNodeDrag,
  endPan,
  hoverTargetFromPick,
  highlightToInteractionRenderState,
  interactionsPackageName,
  isClickWithinDragThreshold,
  selectionToInteractionRenderState,
  startNodeDrag,
  startPan,
  updateHoverFromPick,
  updateNodeDrag,
  updatePan,
  zoomViewportByWheel,
  type HoverState,
  type HoverTarget,
  type HighlightStateInput,
  type NodeDragState,
  type PanState,
  type SelectionState,
  type SelectionStateInput
} from '@graphora/interactions'
import { layoutsPackageName, type GraphLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  fitBounds,
  rendererPackageName,
  screenToWorld,
  type FitBoundsOptions,
  type GraphRenderer,
  type InteractionStyleInput,
  type PickResult,
  type RenderThemeInput,
  type ScreenPoint,
  type ViewportPartial,
  type ViewportState,
  type WorldPoint
} from '@graphora/renderer'

export const reactPackageName = '@graphora/react'

export const reactPackageInfo: PackageInfo = {
  name: reactPackageName,
  area: 'react'
}

export const reactPackageDependencies = [
  corePackageName,
  enginePackageName,
  rendererPackageName,
  layoutsPackageName,
  interactionsPackageName
] as const

export type GraphRendererFactory<NodeData, EdgeData> = () => GraphRenderer<
  NodeData,
  EdgeData
>

export interface GraphInteractionOptions {
  readonly hover?: boolean
  readonly click?: boolean
  readonly selection?: boolean
  readonly drag?: boolean
  readonly pan?: boolean
  readonly zoom?: boolean
}

export type GraphSelectionInput = SelectionStateInput
export type GraphSelectionState = SelectionState
export type GraphHoverTarget = HoverTarget
export type GraphUpdatePolicy = 'relayout' | 'preserve'

export interface GraphNodeClickEvent<
  NodeData = unknown
> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  readonly data: NodeData | undefined
}

export interface GraphEdgeClickEvent<
  EdgeData = unknown
> extends GraphPointerEventBase {
  readonly edgeId: GraphId
  readonly data: EdgeData | undefined
}

export type GraphCanvasClickEvent = GraphPointerEventBase

export interface GraphNodeDragEvent<
  NodeData = unknown
> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  readonly data: NodeData | undefined
  readonly position: Point
  readonly previousPosition: Point | null
}

export interface GraphPointerEventBase {
  readonly screenPoint: ScreenPoint
  readonly worldPoint: WorldPoint
  readonly viewport: ViewportState
  readonly nativeEvent: PointerEvent | MouseEvent | WheelEvent
}

export interface GraphProps<NodeData = unknown, EdgeData = unknown> {
  readonly graph: RawGraph<NodeData, EdgeData>
  readonly graphUpdatePolicy?: GraphUpdatePolicy
  readonly layout?: GraphLayout<NodeData, EdgeData>
  readonly layoutOptions?: GraphEngineLayoutOptions
  readonly fitToViewOnLayout?: boolean | FitBoundsOptions
  readonly theme?: RenderThemeInput
  readonly interactionStyles?: InteractionStyleInput
  readonly highlight?: HighlightStateInput
  readonly viewport?: ViewportPartial
  readonly defaultViewport?: ViewportPartial
  readonly selection?: GraphSelectionInput
  readonly defaultSelection?: GraphSelectionInput
  readonly interactive?: boolean | GraphInteractionOptions
  readonly rendererFactory?: GraphRendererFactory<NodeData, EdgeData>
  readonly className?: string
  readonly style?: React.CSSProperties
  readonly ariaLabel?: string
  readonly onReady?: (api: GraphRef<NodeData, EdgeData>) => void
  readonly onGraphEvent?: (event: GraphEvent<NodeData, EdgeData>) => void
  readonly onViewportChange?: (viewport: ViewportState) => void
  readonly onSelectionChange?: (selection: GraphSelectionState) => void
  readonly onHoverChange?: (target: GraphHoverTarget | null) => void
  readonly onNodeClick?: (event: GraphNodeClickEvent<NodeData>) => void
  readonly onEdgeClick?: (event: GraphEdgeClickEvent<EdgeData>) => void
  readonly onCanvasClick?: (event: GraphCanvasClickEvent) => void
  readonly onNodeDragStart?: (event: GraphNodeDragEvent<NodeData>) => void
  readonly onNodeDrag?: (event: GraphNodeDragEvent<NodeData>) => void
  readonly onNodeDragEnd?: (event: GraphNodeDragEvent<NodeData>) => void
  readonly onError?: (error: unknown) => void
}

export interface GraphRef<NodeData = unknown, EdgeData = unknown> {
  getEngine(): GraphEngine<NodeData, EdgeData> | null
  getViewport(): ViewportState | null
  setViewport(viewport: ViewportPartial): ViewportState | null
  fitToView(options?: FitBoundsOptions): ViewportState | null
  runLayout(
    options?: GraphEngineLayoutOptions
  ): Promise<GraphEngineLayoutRun | null>
  clearPositionMemory(): void
  render(): void
  getSelection(): GraphSelectionState
  setSelection(selection: GraphSelectionInput): GraphSelectionState
  clearSelection(): GraphSelectionState
}

export type GraphComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphProps<NodeData, EdgeData> &
    React.RefAttributes<GraphRef<NodeData, EdgeData>>
) => React.ReactElement | null

interface Runtime<NodeData, EdgeData> {
  readonly engine: GraphEngine<NodeData, EdgeData>
  readonly renderer: GraphRenderer<NodeData, EdgeData>
  readonly positionMemory: GraphPositionMemory
  selection: SelectionState
  hover: HoverState
  drag: NodeDragState
  pan: PanState
  pointerId: number | null
  pointerDownPoint: ScreenPoint | null
}

interface ResolvedInteractionOptions {
  readonly hover: boolean
  readonly click: boolean
  readonly selection: boolean
  readonly drag: boolean
  readonly pan: boolean
  readonly zoom: boolean
}

const DEFAULT_INTERACTION_OPTIONS: ResolvedInteractionOptions = Object.freeze({
  hover: true,
  click: true,
  selection: true,
  drag: true,
  pan: true,
  zoom: true
})

function GraphInner<NodeData = unknown, EdgeData = unknown>(
  props: GraphProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphRef<NodeData, EdgeData>>
): React.ReactElement {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const runtimeRef = React.useRef<Runtime<NodeData, EdgeData> | null>(null)
  const latestPropsRef = React.useRef(props)
  const lastGraphRef = React.useRef<RawGraph<NodeData, EdgeData> | null>(null)
  const positionMemoryRef = React.useRef<GraphPositionMemory | null>(null)
  const preservedViewportRef = React.useRef<ViewportState | null>(null)
  const previousLayoutRef = React.useRef<
    GraphLayout<NodeData, EdgeData> | undefined
  >(undefined)

  if (positionMemoryRef.current === null) {
    positionMemoryRef.current = createGraphPositionMemory()
  }

  latestPropsRef.current = props

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime !== null) {
      graphRuntimeProps.set(runtime, props)
    }
  }, [props])

  React.useImperativeHandle(
    ref,
    () => createGraphRef(runtimeRef, latestPropsRef),
    []
  )

  React.useEffect(() => {
    const container = containerRef.current

    if (container === null) {
      return undefined
    }

    const initialSelection = createSelectionState(
      props.selection ?? props.defaultSelection
    )
    const renderer = props.rendererFactory?.() ?? new CanvasGraphRenderer()
    const positionMemory = positionMemoryRef.current!
    const preserveUpdates = props.graphUpdatePolicy === 'preserve'
    const initialGraph = preserveUpdates
      ? positionMemory.prepare(props.graph)
      : props.graph
    const engine = createGraphEngine({
      graph: initialGraph,
      renderer,
      layout: props.layout,
      viewport:
        props.viewport !== undefined
          ? createViewport(props.viewport)
          : preserveUpdates && preservedViewportRef.current !== null
            ? preservedViewportRef.current
            : createViewport(props.defaultViewport),
      theme: props.theme,
      interaction: highlightToInteractionRenderState(
        createHighlightState(props.highlight),
        selectionToInteractionRenderState(initialSelection)
      ),
      interactionStyles: props.interactionStyles
    })
    const runtime: Runtime<NodeData, EdgeData> = {
      engine,
      renderer,
      positionMemory,
      selection: initialSelection,
      hover: createHoverState(),
      drag: defaultNodeDragState(),
      pan: defaultPanState(),
      pointerId: null,
      pointerDownPoint: null
    }
    const graphCleanup = engine.onAny((event) => {
      latestPropsRef.current.onGraphEvent?.(event)
    })

    runtimeRef.current = runtime
    graphRuntimeProps.set(runtime, latestPropsRef.current)
    lastGraphRef.current = props.graph

    try {
      engine.mount(container)
      latestPropsRef.current.onReady?.(
        createGraphRef(runtimeRef, latestPropsRef)
      )
      const layoutChanged = previousLayoutRef.current !== props.layout
      previousLayoutRef.current = props.layout
      if (!preserveUpdates || layoutChanged) {
        void runLayoutForProps(runtime, latestPropsRef.current)
      }
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }

    return () => {
      if (latestPropsRef.current.graphUpdatePolicy === 'preserve') {
        positionMemory.capture(runtime.engine.snapshot())
        preservedViewportRef.current = runtime.engine.getViewport()
      }
      graphCleanup()
      runtime.engine.destroy()
      runtimeRef.current = null
      lastGraphRef.current = null
    }
  }, [
    props.rendererFactory,
    props.layout,
    props.theme,
    props.interactionStyles
  ])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null || lastGraphRef.current === props.graph) {
      return
    }

    lastGraphRef.current = props.graph

    try {
      if (props.graphUpdatePolicy === 'preserve') {
        runtime.positionMemory.capture(runtime.engine.snapshot())
        runtime.engine.loadGraph(runtime.positionMemory.prepare(props.graph))
      } else {
        runtime.engine.loadGraph(props.graph)
        void runLayoutForProps(runtime, latestPropsRef.current)
      }
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.graph])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null || props.viewport === undefined) {
      return
    }

    try {
      const viewport = runtime.engine.setViewport(props.viewport)
      latestPropsRef.current.onViewportChange?.(viewport)
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.viewport])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null || props.selection === undefined) {
      return
    }

    setRuntimeSelection(runtime, props.selection, latestPropsRef.current, false)
  }, [props.selection])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null) return

    runtime.engine.setInteractionState(
      highlightToInteractionRenderState(
        createHighlightState(props.highlight),
        runtime.engine.getInteractionState()
      )
    )
  }, [props.highlight])

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const runtime = runtimeRef.current
      const options = resolveInteractionOptions(
        latestPropsRef.current.interactive
      )

      if (
        runtime === null ||
        (runtime.pointerId !== null && runtime.pointerId !== event.pointerId)
      ) {
        return
      }

      const point = screenPointFromEvent(event)

      if (runtime.drag.draggingNodeId !== null && options.drag) {
        updateRuntimeDrag(runtime, point, event)
        return
      }

      if (runtime.pan.startViewport !== null && options.pan) {
        updateRuntimePan(runtime, point, event)
        return
      }

      if (!options.hover) {
        return
      }

      updateRuntimeHover(runtime, runtime.renderer.pick(point))
    },
    []
  )

  const handlePointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const runtime = runtimeRef.current
      const options = resolveInteractionOptions(
        latestPropsRef.current.interactive
      )

      if (
        runtime === null ||
        !hasAnyPointerInteraction(options) ||
        event.button !== 0 ||
        !event.isPrimary ||
        runtime.pointerId !== null
      ) {
        return
      }

      const point = screenPointFromEvent(event)
      const pick = runtime.renderer.pick(point)

      runtime.pointerId = event.pointerId
      runtime.pointerDownPoint = point

      if (pick?.type === 'node' && options.drag) {
        const update = startNodeDrag({
          nodeId: pick.nodeId,
          pointerId: event.pointerId,
          screenPoint: point,
          nodePosition: pick.node.position,
          viewport: runtime.engine.getViewport()
        })

        runtime.drag = update.state
        runtime.engine.setInteractionState(
          dragToInteractionRenderState(
            runtime.drag,
            runtime.engine.getInteractionState()
          )
        )
        latestPropsRef.current.onNodeDragStart?.(
          nodeDragEventFromState(runtime, event, pick.node.data, null)
        )
        event.currentTarget.setPointerCapture?.(event.pointerId)
        event.preventDefault()
        return
      }

      if (options.pan) {
        runtime.pan = startPan({
          pointerId: event.pointerId,
          screenPoint: point,
          viewport: runtime.engine.getViewport()
        }).state
        event.currentTarget.setPointerCapture?.(event.pointerId)
        event.preventDefault()
      }
    },
    []
  )

  const handlePointerUp = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const runtime = runtimeRef.current
      const options = resolveInteractionOptions(
        latestPropsRef.current.interactive
      )

      if (runtime === null || runtime.pointerId !== event.pointerId) {
        return
      }

      const point = screenPointFromEvent(event)
      const startPoint = runtime.pointerDownPoint
      const shouldClick =
        options.click &&
        startPoint !== null &&
        isClickWithinDragThreshold(startPoint, point)
      const pick = shouldClick ? runtime.renderer.pick(point) : null

      if (runtime.drag.draggingNodeId !== null) {
        const dragData = dragNodeData(runtime)

        runtime.drag = endNodeDrag(runtime.drag, {
          pointerId: event.pointerId
        }).state
        runtime.engine.setInteractionState(
          dragToInteractionRenderState(
            runtime.drag,
            runtime.engine.getInteractionState()
          )
        )

        if (dragData !== null) {
          latestPropsRef.current.onNodeDragEnd?.(
            nodeDragEventFromPoint(runtime, event, dragData)
          )
        }
      } else if (runtime.pan.startViewport !== null) {
        runtime.pan = endPan(runtime.pan, { pointerId: event.pointerId }).state
      }

      runtime.pointerId = null
      runtime.pointerDownPoint = null
      event.currentTarget.releasePointerCapture?.(event.pointerId)

      if (pick !== null) {
        handleRuntimeClick(runtime, pick, event)
      }
    },
    []
  )

  const handlePointerLeave = React.useCallback(() => {
    const runtime = runtimeRef.current

    if (runtime === null) {
      return
    }

    const update = clearHover(runtime.hover)

    if (!update.changed) {
      return
    }

    runtime.hover = update.state
    applyHoverToEngine(runtime)
    latestPropsRef.current.onHoverChange?.(null)
  }, [])

  const handlePointerCancel = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const runtime = runtimeRef.current
      if (!runtime || runtime.pointerId !== event.pointerId) return
      runtime.pointerId = null
      runtime.pointerDownPoint = null
      runtime.drag = defaultNodeDragState()
      runtime.pan = defaultPanState()
      runtime.engine.setInteractionState({
        ...runtime.engine.getInteractionState(),
        draggingNodeId: null
      })
      if (event.currentTarget.hasPointerCapture?.(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId)
    },
    []
  )

  React.useEffect(() => {
    const surface = containerRef.current
    if (!surface) return
    const wheel = (event: WheelEvent) => {
      const runtime = runtimeRef.current
      if (
        !runtime ||
        runtime.pointerId !== null ||
        !resolveInteractionOptions(latestPropsRef.current.interactive).zoom
      )
        return
      event.preventDefault()
      const box = surface.getBoundingClientRect()
      const deltaY =
        event.deltaY *
        (event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? surface.clientHeight
            : 1)
      const update = zoomViewportByWheel(runtime.engine.getViewport(), {
        screenPoint: {
          x: event.clientX - box.left,
          y: event.clientY - box.top
        },
        deltaY
      })
      if (update.changed) {
        const viewport = runtime.engine.setViewport(update.viewport)
        latestPropsRef.current.onViewportChange?.(viewport)
      }
    }
    surface.addEventListener('wheel', wheel, { passive: false })
    return () => surface.removeEventListener('wheel', wheel)
  }, [])

  return React.createElement('div', {
    ref: containerRef,
    role: 'img',
    'aria-label': props.ariaLabel ?? 'Graph visualization',
    tabIndex: 0,
    className: props.className,
    style: { touchAction: 'none', ...props.style },
    onPointerMove: handlePointerMove,
    onPointerDown: handlePointerDown,
    onPointerUp: handlePointerUp,
    onPointerLeave: handlePointerLeave,
    onPointerCancel: handlePointerCancel,
    onLostPointerCapture: handlePointerCancel
  })
}

export const Graph = React.forwardRef(GraphInner) as GraphComponent

function createGraphRef<NodeData, EdgeData>(
  runtimeRef: React.MutableRefObject<Runtime<NodeData, EdgeData> | null>,
  latestPropsRef: React.MutableRefObject<GraphProps<NodeData, EdgeData>>
): GraphRef<NodeData, EdgeData> {
  return {
    getEngine() {
      return runtimeRef.current?.engine ?? null
    },
    getViewport() {
      return runtimeRef.current?.engine.getViewport() ?? null
    },
    setViewport(viewport) {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return null
      }

      const nextViewport = runtime.engine.setViewport(viewport)
      latestPropsRef.current.onViewportChange?.(nextViewport)

      return nextViewport
    },
    fitToView(options) {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return null
      }

      const viewport = runtime.engine.setViewport(
        fitBounds(
          runtime.engine.getViewport(),
          runtime.engine.snapshot().bounds,
          options
        )
      )
      latestPropsRef.current.onViewportChange?.(viewport)

      return viewport
    },
    runLayout(options) {
      const runtime = runtimeRef.current
      if (runtime === null) return Promise.resolve(null)
      return runtime.engine.runLayout(options).then((result) => {
        runtime.positionMemory.capture(runtime.engine.snapshot())
        return result
      })
    },
    clearPositionMemory() {
      runtimeRef.current?.positionMemory.clear()
    },
    render() {
      runtimeRef.current?.engine.render()
    },
    getSelection() {
      return runtimeRef.current?.selection ?? createSelectionState()
    },
    setSelection(selection) {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return createSelectionState(selection)
      }

      return setRuntimeSelection(
        runtime,
        selection,
        latestPropsRef.current,
        true
      )
    },
    clearSelection() {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return createSelectionState()
      }

      const update = clearSelection(runtime.selection)

      return setRuntimeSelection(
        runtime,
        update.state,
        latestPropsRef.current,
        true
      )
    }
  }
}

async function runLayoutForProps<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  props: GraphProps<NodeData, EdgeData>
): Promise<void> {
  if (props.layout === undefined) {
    return
  }

  try {
    await runtime.engine.runLayout(layoutOptionsForProps(props))
    runtime.positionMemory.capture(runtime.engine.snapshot())
  } catch (error) {
    handleError(error, props)
  }
}

function layoutOptionsForProps<NodeData, EdgeData>(
  props: GraphProps<NodeData, EdgeData>
): GraphEngineLayoutOptions | undefined {
  if (props.fitToViewOnLayout === undefined) {
    return props.layoutOptions
  }

  return {
    ...props.layoutOptions,
    fitToView: props.fitToViewOnLayout
  }
}

function setRuntimeSelection<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  selection: GraphSelectionInput,
  props: GraphProps<NodeData, EdgeData>,
  notify: boolean
): GraphSelectionState {
  runtime.selection = createSelectionState(selection)
  runtime.engine.setInteractionState(
    selectionToInteractionRenderState(
      runtime.selection,
      runtime.engine.getInteractionState()
    )
  )

  if (notify) {
    props.onSelectionChange?.(runtime.selection)
  }

  return runtime.selection
}

function updateRuntimeHover<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  pick: PickResult<NodeData, EdgeData> | null
): void {
  const update = updateHoverFromPick(runtime.hover, pick)

  if (!update.changed) {
    return
  }

  runtime.hover = update.state
  applyHoverToEngine(runtime)
  latestProps(runtime).onHoverChange?.(hoverTargetFromPick(pick))
}

function applyHoverToEngine<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>
): void {
  runtime.engine.setInteractionState({
    ...runtime.engine.getInteractionState(),
    hoveredNodeId: runtime.hover.hoveredNodeId,
    hoveredEdgeId: runtime.hover.hoveredEdgeId
  })
}

function updateRuntimeDrag<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  point: ScreenPoint,
  event: React.PointerEvent<HTMLDivElement>
): void {
  const previousPosition = runtime.drag.currentNodePosition
  const update = updateNodeDrag(runtime.drag, {
    pointerId: event.pointerId,
    screenPoint: point,
    viewport: runtime.engine.getViewport()
  })

  if (!update.changed) {
    return
  }

  runtime.drag = update.state
  applyNodeDragPosition(runtime.engine.store, runtime.drag)
  runtime.engine.setInteractionState(
    dragToInteractionRenderState(
      runtime.drag,
      runtime.engine.getInteractionState()
    )
  )

  const dragData = dragNodeData(runtime)

  if (dragData !== null) {
    latestProps(runtime).onNodeDrag?.(
      nodeDragEventFromPoint(runtime, event, {
        ...dragData,
        previousPosition
      })
    )
  }
}

function updateRuntimePan<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  point: ScreenPoint,
  event: React.PointerEvent<HTMLDivElement>
): void {
  const update = updatePan(runtime.pan, {
    pointerId: event.pointerId,
    screenPoint: point
  })

  if (!update.changed || update.viewport === null) {
    return
  }

  runtime.pan = update.state
  const viewport = runtime.engine.setViewport(update.viewport)
  latestProps(runtime).onViewportChange?.(viewport)
}

function handleRuntimeClick<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  pick: PickResult<NodeData, EdgeData>,
  event: React.PointerEvent<HTMLDivElement>
): void {
  const click = clickEventFromPick(pick, runtime.engine.getViewport())

  if (click === null) {
    return
  }

  if (click.type === 'node:clicked') {
    latestProps(runtime).onNodeClick?.({
      nodeId: click.nodeId,
      data: click.node.data,
      screenPoint: click.screenPoint,
      worldPoint: click.worldPoint,
      viewport: click.viewport,
      nativeEvent: event.nativeEvent
    })
    selectRuntimeTarget(runtime, { selectedNodeIds: [click.nodeId] })
    return
  }

  if (click.type === 'edge:clicked') {
    latestProps(runtime).onEdgeClick?.({
      edgeId: click.edgeId,
      data: click.edge.data,
      screenPoint: click.screenPoint,
      worldPoint: click.worldPoint,
      viewport: click.viewport,
      nativeEvent: event.nativeEvent
    })
    selectRuntimeTarget(runtime, { selectedEdgeIds: [click.edgeId] })
    return
  }

  latestProps(runtime).onCanvasClick?.({
    screenPoint: click.screenPoint,
    worldPoint: click.worldPoint,
    viewport: click.viewport,
    nativeEvent: event.nativeEvent
  })
  selectRuntimeTarget(runtime, createSelectionState())
}

function selectRuntimeTarget<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  selection: GraphSelectionInput
): void {
  const props = latestProps(runtime)

  if (!resolveInteractionOptions(props.interactive).selection) {
    return
  }

  if (props.selection !== undefined) {
    props.onSelectionChange?.(createSelectionState(selection))
    return
  }

  setRuntimeSelection(runtime, selection, props, true)
}

function screenPointFromEvent(
  event: React.PointerEvent<HTMLDivElement> | React.WheelEvent<HTMLDivElement>
): ScreenPoint {
  const bounds = event.currentTarget.getBoundingClientRect()

  return {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top
  }
}

function nodeDragEventFromState<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  event: React.PointerEvent<HTMLDivElement>,
  data: NodeData | undefined,
  previousPosition: Point | null
): GraphNodeDragEvent<NodeData> {
  return nodeDragEventFromPoint(runtime, event, {
    nodeId: runtime.drag.draggingNodeId ?? '',
    data,
    position: runtime.drag.currentNodePosition ?? { x: 0, y: 0 },
    previousPosition
  })
}

function nodeDragEventFromPoint<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  event: React.PointerEvent<HTMLDivElement>,
  input: {
    readonly nodeId: GraphId
    readonly data: NodeData | undefined
    readonly position: Point
    readonly previousPosition: Point | null
  }
): GraphNodeDragEvent<NodeData> {
  const screenPoint = screenPointFromEvent(event)
  const viewport = runtime.engine.getViewport()

  return {
    nodeId: input.nodeId,
    data: input.data,
    position: input.position,
    previousPosition: input.previousPosition,
    screenPoint,
    worldPoint: screenToWorld(viewport, screenPoint),
    viewport,
    nativeEvent: event.nativeEvent
  }
}

function dragNodeData<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>
): {
  readonly nodeId: GraphId
  readonly data: NodeData | undefined
  readonly position: Point
  readonly previousPosition: Point | null
} | null {
  const nodeId = runtime.drag.draggingNodeId
  const position = runtime.drag.currentNodePosition

  if (nodeId === null || position === null) {
    return null
  }

  return {
    nodeId,
    data: runtime.engine.store.getNode(nodeId)?.data,
    position,
    previousPosition: runtime.drag.startNodePosition
  }
}

function resolveInteractionOptions(
  input: GraphProps['interactive']
): ResolvedInteractionOptions {
  if (input === false) {
    return {
      hover: false,
      click: false,
      selection: false,
      drag: false,
      pan: false,
      zoom: false
    }
  }

  if (input === true || input === undefined) {
    return DEFAULT_INTERACTION_OPTIONS
  }

  return {
    ...DEFAULT_INTERACTION_OPTIONS,
    ...input
  }
}

function hasAnyPointerInteraction(
  options: ResolvedInteractionOptions
): boolean {
  return (
    options.click ||
    options.selection ||
    options.drag ||
    options.pan ||
    options.hover
  )
}

function latestProps<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>
): GraphProps<NodeData, EdgeData> {
  return graphRuntimeProps.get(runtime) as GraphProps<NodeData, EdgeData>
}

function handleError<NodeData, EdgeData>(
  error: unknown,
  props: GraphProps<NodeData, EdgeData>
): void {
  if (props.onError !== undefined) {
    props.onError(error)
    return
  }

  throw error
}

const graphRuntimeProps = new WeakMap<object, unknown>()

function defaultNodeDragState(): NodeDragState {
  return {
    draggingNodeId: null,
    pointerId: null,
    startScreenPoint: null,
    currentScreenPoint: null,
    startNodePosition: null,
    currentNodePosition: null,
    delta: { x: 0, y: 0 },
    viewportZoom: null
  }
}

function defaultPanState(): PanState {
  return {
    pointerId: null,
    startScreenPoint: null,
    currentScreenPoint: null,
    startViewport: null,
    currentViewport: null,
    delta: { x: 0, y: 0 }
  }
}
