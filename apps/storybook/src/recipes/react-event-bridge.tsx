import {
  Graph,
  type GraphCanvasClickEvent,
  type GraphComponent,
  type GraphContextMenuEvent,
  type GraphEdgeClickEvent,
  type GraphHoverTarget,
  type GraphInteractionOptions,
  type GraphNodeClickEvent,
  type GraphNodeDoubleClickEvent,
  type GraphNodeDragEvent,
  type GraphNodeDragLifecycleEvent,
  type GraphPointerEventBase,
  type GraphProps,
  type GraphRef,
  type GraphRendererFactory,
  type GraphSelectionInput
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createCanvasIconVisual,
  worldToScreen
} from '@graphspotlight/renderer'
import {
  layout,
  services,
  type BindingAction,
  type Dependency,
  type Service
} from './binding-event-fixture.js'

const initialSelection: GraphSelectionInput = { selectedNodeIds: ['store'] }
const policy: GraphInteractionOptions = {
  dragSelectedNodes: true,
  maxDragNodes: 1,
  dragCancelBehavior: 'restore',
  middleButtonPan: true,
  doubleClickZoom: 1.5,
  doubleClickZoomDurationMs: 80,
  longPressMs: 200
}
const createRenderer: GraphRendererFactory<Service, Dependency> = () =>
  new CanvasGraphRenderer({ labels: { mode: 'placement', pickable: true } })
const Surface: GraphComponent = Graph
const viewportAtMount = { center: { x: 0, y: 0 }, zoom: 1 }
const highlighted = {
  highlightedNodeIds: ['edge'],
  source: 'programmatic'
} as const
const icon = createCanvasIconVisual<Service, Dependency>({
  icon: 'server',
  size: 24,
  foreground: '#f2d98a'
})

function pointer(event: GraphPointerEventBase) {
  const { label, nativeEvent, screenPoint, viewport, worldPoint } = event
  return {
    label: label?.text,
    nativeType: nativeEvent.type,
    screenPoint,
    zoom: viewport.zoom,
    worldPoint
  }
}
function drag(event: GraphNodeDragEvent<Service>) {
  const { nodeId, data, position, previousPosition, cancelReason } = event
  return {
    nodeId,
    team: data?.team,
    position,
    previousPosition,
    cancelReason,
    ...pointer(event)
  }
}

const serviceTheme = { node: { fill: '#35559d', stroke: '#20335d' } }
const duplicateService = {
  ...services,
  nodes: [...services.nodes, services.nodes[0]]
}

export function ReactEventBridge({
  publish,
  expose,
  useFactory,
  invalidInput
}: {
  useFactory: boolean
  invalidInput: boolean
  publish: (kind: string, result?: unknown) => void
  expose: (action: (command: BindingAction) => Promise<void>) => void
}) {
  function inspect(reference: GraphRef<Service, Dependency>) {
    const viewport = reference.getViewport()
    const state = reference.getSelection()
    const graph = reference.getEngine()?.snapshot()
    return {
      viewport,
      selection: state.selectedNodeIds,
      points:
        viewport &&
        graph?.nodes.map(({ id, position }) => ({
          id,
          point: position && worldToScreen(viewport, position)
        }))
    }
  }
  const props: GraphProps<Service, Dependency> = {
    graph: invalidInput ? duplicateService : services,
    layout,
    layoutOptions: { fitToView: false },
    viewport: useFactory ? viewportAtMount : undefined,
    defaultViewport: viewportAtMount,
    theme: serviceTheme,
    defaultSelection: initialSelection,
    rendererFactory: useFactory ? createRenderer : undefined,
    role: 'group',
    focusOnPointerDown: true,
    style: { width: '100%', height: '100%' },
    ariaLabel: 'React service graph',
    interactive: policy,
    highlight: highlighted,
    visuals: { node: (item) => (item.id === 'edge' ? icon : null) },
    onGraphEvent: (event) => publish('graph event', event.type),
    onError(error) {
      publish(
        'graph input error',
        error instanceof Error ? error.message : String(error)
      )
    },
    onHoverChange(target: GraphHoverTarget | null) {
      publish('hover', target)
    },
    onCanvasClick(event: GraphCanvasClickEvent) {
      publish('canvas', pointer(event))
    },
    onNodeClick(event: GraphNodeClickEvent<Service>) {
      publish('node', {
        nodeId: event.nodeId,
        team: event.data?.team,
        ...pointer(event)
      })
    },
    onNodeDoubleClick({
      nodeId,
      data,
      label,
      nativeEvent,
      screenPoint,
      viewport,
      worldPoint
    }: GraphNodeDoubleClickEvent<Service>) {
      publish('node double click', {
        nodeId,
        team: data?.team,
        label: label?.text,
        nativeType: nativeEvent.type,
        screenPoint,
        zoom: viewport.zoom,
        worldPoint
      })
    },
    onEdgeClick(event: GraphEdgeClickEvent<Dependency>) {
      publish('edge', {
        edgeId: event.edgeId,
        requests: event.data?.requests,
        ...pointer(event)
      })
    },
    onContextMenu(event: GraphContextMenuEvent<Service, Dependency>) {
      event.nativeEvent.preventDefault()
      publish('context menu', {
        target: event.type,
        nativeType: event.nativeEvent.type
      })
    },
    onLongPress: (event) =>
      publish('long press', { target: event.target?.type, ...pointer(event) }),
    onNodeDragStart: (event) => publish('drag start', drag(event)),
    onNodeDrag: (event) => publish('drag move', drag(event)),
    onNodeDragLifecycle(event: GraphNodeDragLifecycleEvent<Service>) {
      switch (event.phase) {
        case 'started':
          return publish('drag lifecycle ' + event.phase, drag(event))
        case 'completed':
          return publish('drag lifecycle ' + event.phase, drag(event))
        case 'cancelled':
          return publish('drag lifecycle ' + event.phase, drag(event))
      }
    },
    onDragGroupReject: (reason) => publish('drag group rejected', reason),
    onPanCancel: (reason) => publish('pan cancelled', reason),
    onDoubleClickZoomLifecycle: ({ phase, viewport }) =>
      publish('double click ' + phase, viewport.zoom),
    onReady(reference) {
      expose(async (command) => {
        if (command === 'viewport')
          reference.setViewport({ center: { x: 0, y: 0 }, zoom: 1.25 })
        else if (command === 'layout') {
          const run = await reference.runLayout({ fitToView: false })
          publish('layout applied', { nodes: run?.appliedNodeCount })
        } else if (command === 'selection')
          reference.setSelection({ selectedNodeIds: ['edge', 'store'] })
        else {
          reference.clearSelection()
          reference.clearPositionMemory()
        }
        reference.render()
        publish('inspect ' + command, inspect(reference))
      })
      publish('ready', {
        ...inspect(reference),
        renderer: useFactory ? 'placement' : 'custom server icon'
      })
    }
  }
  return <Surface {...props} />
}
