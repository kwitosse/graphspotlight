import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  fitSceneExtents,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type GraphRenderFrame,
  type RenderSnapshot,
  type SceneExtentItem,
  type ViewportEvent,
  type ViewportEventBase,
  type ViewportPadding
} from '@graphspotlight/renderer'

export type CameraAction =
  'fit centers' | 'fit rendered' | 'pan' | 'zoom' | 'reset'

class ExtentCanvas extends CanvasGraphRenderer {
  latest?: RenderSnapshot
  override render(snapshot: RenderSnapshot, clock?: GraphRenderFrame) {
    super.render(snapshot, clock)
    this.latest = snapshot
  }
}

function dimensions(event: ViewportEventBase) {
  return {
    previous: {
      zoom: event.previousViewport.zoom,
      center: event.previousViewport.center
    },
    current: { zoom: event.viewport.zoom, center: event.viewport.center }
  }
}

function eventRow(event: ViewportEvent) {
  const position = dimensions(event)
  switch (event.type) {
    case 'viewport:changed':
      return { type: event.type, reason: event.reason, ...position }
    case 'viewport:fit':
      return { type: event.type, bounds: event.bounds, ...position }
    case 'viewport:panned':
      return { type: event.type, delta: event.delta, ...position }
    case 'viewport:zoomed':
      return {
        type: event.type,
        point: event.screenPoint,
        worldBefore: screenToWorld(event.previousViewport, event.screenPoint),
        worldAfter: screenToWorld(event.viewport, event.screenPoint),
        ...position
      }
  }
}

export function mountViewportReadout(
  host: HTMLElement,
  publish: (result: unknown) => void
) {
  const textMetrics = host.ownerDocument
    .createElement('canvas')
    .getContext('2d')
  if (!textMetrics)
    throw new Error('A Canvas context is needed to measure labels.')
  textMetrics.font = '14px system-ui'
  const renderer = new ExtentCanvas()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'entry',
          label: 'North gateway and authentication',
          position: { x: -130, y: -40 }
        },
        {
          id: 'audit',
          label: 'Archives and regulatory reporting',
          position: { x: 115, y: 52 }
        }
      ],
      edges: [{ id: 'send', source: 'entry', target: 'audit' }]
    },
    renderer,
    theme: {
      node: { radius: 24 },
      label: { fontSize: 14, fontFamily: 'system-ui' }
    }
  })
  const padding: ViewportPadding = { left: 92, right: 38, top: 22, bottom: 44 }
  engine.mount(host)
  engine.render()

  function read(action: string, event?: ViewportEvent) {
    engine.render()
    const viewport = engine.getViewport()
    const nodes = renderer.latest?.nodes.map((node) => ({
      id: node.id,
      center: worldToScreen(viewport, node.position)
    }))
    publish({
      action,
      event: event && eventRow(event),
      viewport,
      usableArea: {
        left: padding.left,
        right: viewport.width - padding.right,
        top: padding.top,
        bottom: viewport.height - padding.bottom
      },
      nodes
    })
  }

  read('ready')
  return {
    update(action: CameraAction) {
      const previousViewport = engine.getViewport()
      let event: ViewportEvent
      if (action === 'fit centers') {
        const viewport = engine.fitToView({ padding, extent: 'positions' })
        event = {
          type: 'viewport:fit',
          bounds: engine.store.getBounds(),
          viewport,
          previousViewport
        }
      } else if (action === 'fit rendered') {
        const scene: SceneExtentItem[] =
          renderer.latest?.nodes.map((node) => ({
            center: node.position,
            halfWidth: node.size.width / 2,
            halfHeight: node.size.height / 2,
            labelBelow: {
              width: textMetrics.measureText(node.label ?? '').width,
              height: 22
            }
          })) ?? []
        const viewport = engine.setViewport(
          fitSceneExtents(previousViewport, scene, { padding })
        )
        event = {
          type: 'viewport:fit',
          bounds: engine.store.getBounds(),
          viewport,
          previousViewport
        }
      } else if (action === 'pan') {
        const delta = { x: 45, y: -25 }
        const viewport = engine.setViewport(panBy(previousViewport, delta))
        event = { type: 'viewport:panned', delta, viewport, previousViewport }
      } else if (action === 'zoom') {
        const screenPoint = {
          x: previousViewport.width / 3,
          y: previousViewport.height / 2
        }
        const viewport = engine.setViewport(
          zoomAt(previousViewport, screenPoint, previousViewport.zoom * 1.25)
        )
        event = {
          type: 'viewport:zoomed',
          screenPoint,
          viewport,
          previousViewport
        }
      } else {
        const viewport = engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
        event = {
          type: 'viewport:changed',
          reason: 'set',
          viewport,
          previousViewport
        }
      }
      read(action, event)
    },
    destroy: () => engine.destroy()
  }
}
