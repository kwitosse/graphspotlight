import { createApp, h, shallowRef } from 'vue'
import {
  Graph,
  type GraphCanvasClickEvent,
  type GraphEdgeClickEvent,
  type GraphExpose,
  type GraphHoverTarget,
  type GraphInstance,
  type GraphLongPressEvent,
  type GraphNodeClickEvent,
  type GraphNodeDragEvent,
  type GraphPointerEventBase,
  type GraphRendererFactory,
  type GraphSelectionInput
} from '@graphspotlight/vue'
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
  const { nodeId, data, position, previousPosition, group } = event
  return {
    nodeId,
    team: data?.team,
    position,
    previousPosition,
    group: group?.members.map(({ id }) => id),
    ...pointer(event)
  }
}

export function mountVueEventBridge(
  host: HTMLElement,
  publish: (kind: string, result?: unknown) => void
) {
  const surface = shallowRef<GraphInstance>()
  const inspect = (reference: GraphExpose) => {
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
  const app = createApp({
    setup() {
      return () =>
        h(Graph, {
          ref: surface,
          graph: services,
          layout,
          layoutOptions: { fitToView: false },
          defaultSelection: initialSelection,
          rendererFactory: createRenderer,
          ariaLabel: 'Vue service graph',
          style: { width: '100%', height: '100%' },
          interactive: {
            dragSelectedNodes: true,
            maxDragNodes: 2,
            longPressMs: 200
          },
          onReady: (reference: GraphExpose) =>
            publish('ready', inspect(reference)),
          onGraphEvent: (event) => publish('graph event', event.type),
          onHoverChange: (target: GraphHoverTarget | null) =>
            publish('hover', target),
          onCanvasClick: (event: GraphCanvasClickEvent) =>
            publish('canvas', pointer(event)),
          onNodeClick: (event: GraphNodeClickEvent<Service>) =>
            publish('node', {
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
          onLongPress: (event: GraphLongPressEvent<Service, Dependency>) =>
            publish('long press', {
              target: event.target?.type,
              ...pointer(event)
            })
        })
    }
  })
  app.mount(host)
  return {
    async update(command: BindingAction) {
      const reference: GraphExpose | undefined = surface.value
      if (!reference) return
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
