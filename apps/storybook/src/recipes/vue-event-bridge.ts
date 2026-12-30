import { createApp, h, shallowRef } from 'vue'
import {
  Graph,
  type GraphCanvasClickEvent,
  type GraphCenterOptions,
  type GraphContextMenuEvent,
  type GraphEdgeClickEvent,
  type GraphEngine,
  type GraphExpose,
  type GraphHoverTarget,
  type GraphInstance,
  type GraphLongPressEvent,
  type GraphNodeClickEvent,
  type GraphNodeDoubleClickEvent,
  type GraphNodeDragEvent,
  type GraphNodeDragLifecycleEvent,
  type GraphPointerEventBase,
  type GraphRendererFactory,
  type GraphSelectionInput
} from '@graphspotlight/vue'
import type {
  GraphEdgeAnchorResolver,
  GraphStyleRules,
  GraphViewFilter
} from '@graphspotlight/engine'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'
import {
  layout,
  services,
  type BindingAction,
  type Dependency,
  type Service
} from './binding-event-fixture.js'

const initialSelection: GraphSelectionInput = { selectedNodeIds: ['store'] }
const createRenderer: GraphRendererFactory<Service, Dependency> = () =>
  new CanvasGraphRenderer({ labels: { mode: 'placement', pickable: true } })

const theme = { node: { fill: '#354e83', stroke: '#22385f' } }
const interactionStyles = { selection: { node: { strokeWidth: 3 } } }
const highlight = { highlightedNodeIds: ['edge'] }
const defaultViewport = { zoom: 1, center: { x: 0, y: 0 } }
const styleRules: GraphStyleRules<Service, Dependency> = {
  nodes: [
    {
      id: 'data-team',
      when: ({ data }) => data?.team === 'Data',
      appearance: { node: { fill: '#0f766e' } }
    }
  ]
}
// The link meets both services halfway up their facing sides.
const edgeAnchors: GraphEdgeAnchorResolver<Service, Dependency> = ({
  source,
  target
}) => ({
  source: {
    x: source.position.x + source.size.width / 2,
    y: source.position.y
  },
  target: { x: target.position.x - target.size.width / 2, y: target.position.y }
})
const hideStorage: GraphViewFilter<Service, Dependency>[] = [
  { id: 'storage', kind: 'node-filter', predicate: ({ id }) => id !== 'store' }
]
const closeUp: GraphCenterOptions = { zoom: 1.5 }
const invalid = { ...services, nodes: [...services.nodes, services.nodes[0]] }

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
  const { nodeId, data, position, previousPosition, group, cancelReason } =
    event
  return {
    nodeId,
    team: data?.team,
    position,
    previousPosition,
    group: group?.members.map(({ id }) => id),
    cancelReason,
    ...pointer(event)
  }
}

export function mountVueEventBridge(
  host: HTMLElement,
  publish: (kind: string, result?: unknown) => void
) {
  const surface = shallowRef<GraphInstance>()
  const data = shallowRef(services)
  const selection = shallowRef<GraphSelectionInput>()
  const viewport = shallowRef<typeof defaultViewport>()
  const constrain = shallowRef(false)
  const viewFilters = shallowRef<GraphViewFilter<Service, Dependency>[]>([])

  const inspect = (reference: GraphExpose) => {
    const viewport = reference.getViewport()
    const state = reference.getSelection()
    const engine: GraphEngine | null = reference.getEngine()
    const graph = engine?.snapshot()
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
  const app = createApp({
    setup() {
      return () => {
        const props: InstanceType<typeof Graph>['$props'] = {
          ref: surface,
          graph: data.value,
          graphUpdatePolicy: 'preserve',
          followNewNodes: { padding: 24 },
          theme,
          tooltip: true,
          highlightNeighbors: true,
          cursorFeedback: true,
          interactionStyles,
          interactionStyleMode: 'merge',
          styleRules,
          edgeAnchors,
          viewFilters: viewFilters.value,
          highlight,
          viewport: viewport.value,
          defaultViewport,
          selection: selection.value,
          fitToViewOnLayout: false,
          layout,
          layoutOptions: { fitToView: false },
          defaultSelection: initialSelection,
          rendererFactory: createRenderer,
          ariaLabel: 'Vue service graph',
          itemList: { label: 'Services and requests' },
          style: { width: '100%', height: '100%' },
          interactive: {
            dragSelectedNodes: true,
            maxDragNodes: constrain.value ? 1 : 2,
            longPressMs: 200,
            middleButtonPan: true,
            doubleClickZoom: 1.5,
            doubleClickZoomDurationMs: 80,
            regionSelection: { activation: 'shift', shape: 'rectangle' }
          },
          onReady: (reference: GraphExpose) =>
            publish('ready', inspect(reference)),
          onGraphEvent: (event) => publish('graph event', event.type),
          onViewportChange: (view) => publish('viewport changed', view.zoom),
          onSelectionChange: (value) =>
            publish('selection changed', value.selectedNodeIds),
          'onUpdate:selection': (value) => {
            if (selection.value) selection.value = value
            publish('selection update', value.selectedNodeIds)
          },
          onRegionChange: (event) =>
            publish('region ' + event.phase, event.nodeHits),
          onDragGroupReject: (reason) => publish('drag group rejected', reason),
          onError: (error) =>
            publish(
              'graph input error',
              error instanceof Error ? error.message : String(error)
            ),
          onHoverChange: (target: GraphHoverTarget | null) =>
            publish('hover', target),
          onCanvasClick: (event: GraphCanvasClickEvent) =>
            publish('canvas', pointer(event)),
          onNodeClick: (event: GraphNodeClickEvent<Service>) =>
            publish('node', {
              nodeId: event.nodeId,
              groupId: event.groupId,
              team: event.data?.team,
              ...pointer(event)
            }),
          onNodeDoubleClick: (event: GraphNodeDoubleClickEvent<Service>) =>
            publish('node double click', {
              nodeId: event.nodeId,
              team: event.data?.team,
              ...pointer(event)
            }),
          onEdgeClick: (event: GraphEdgeClickEvent<Dependency>) =>
            publish('edge', {
              edgeId: event.edgeId,
              requests: event.data?.requests,
              ...pointer(event)
            }),
          onNodeDragStart: (event: GraphNodeDragEvent<Service>) =>
            publish('drag start', drag(event)),
          onNodeDrag: (event: GraphNodeDragEvent<Service>) =>
            publish('drag move', drag(event)),
          onNodeDragEnd: (event: GraphNodeDragEvent<Service>) =>
            publish('drag end', drag(event)),
          onNodeDragLifecycle(event: GraphNodeDragLifecycleEvent<Service>) {
            switch (event.phase) {
              case 'started':
                return publish('drag lifecycle ' + event.phase, drag(event))
              case 'completed':
                return publish('drag lifecycle ' + event.phase, drag(event))
              case 'cancelled':
                return publish('drag lifecycle ' + event.phase, event.reason)
            }
          },
          onPanCancel: (reason) => publish('pan cancelled', reason),
          onDoubleClickZoomLifecycle: ({ phase, viewport }) =>
            publish('double click ' + phase, viewport.zoom),
          onContextMenu: (
            event: GraphContextMenuEvent<Service, Dependency>
          ) => {
            event.nativeEvent.preventDefault()
            publish('context menu', { type: event.type })
          },
          onLongPress: (event: GraphLongPressEvent<Service, Dependency>) =>
            publish('long press', {
              target: event.target?.type,
              ...pointer(event)
            })
        }
        return h(Graph, props)
      }
    }
  })
  app.mount(host)
  return {
    async update(command: BindingAction) {
      if (command === 'vue controlled') {
        selection.value = { selectedNodeIds: ['edge'] }
        viewport.value = { zoom: 1.1, center: { x: 0, y: 0 } }
        return
      }
      if (command === 'vue constrain') {
        selection.value = { selectedNodeIds: ['edge', 'store'] }
        constrain.value = true
        return
      }
      if (command === 'vue invalid' || command === 'vue restore') {
        data.value = command === 'vue invalid' ? invalid : services
        return
      }
      if (command === 'vue filter') {
        viewFilters.value = viewFilters.value.length > 0 ? [] : hideStorage
        return
      }
      const reference: GraphExpose | undefined = surface.value
      if (!reference) return
      if (command === 'vue locate') {
        const centered = reference.centerOnNode('store', closeUp)
        const image = reference.exportImage({ pixelRatio: 1 })
        const vector = reference.exportSvg({ scope: 'graph' })
        publish('located storage', {
          centered,
          zoom: reference.getViewport()?.zoom,
          image: image?.type,
          vector: vector?.type
        })
        return
      }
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
    },
    destroy: () => app.unmount()
  }
}
