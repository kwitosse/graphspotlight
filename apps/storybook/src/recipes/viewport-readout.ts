import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type GraphRenderFrame,
  type GraphRenderer,
  type RenderedFitOptions,
  type RenderSnapshot,
  type ViewportEvent,
  type ViewportEventBase,
  type ViewportPadding,
  type ViewportState
} from '@graphspotlight/renderer'

export type CameraAction =
  | 'fit centers'
  | 'fit rendered'
  | 'measure fit'
  | 'animate fit'
  | 'pan'
  | 'zoom'
  | 'reset'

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
  const renderer = new ExtentCanvas()
  const capabilities: GraphRenderer = renderer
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

  function read(action: string, event?: ViewportEvent, target?: ViewportState) {
    if (action !== 'measure fit') engine.render()
    const viewport = engine.getViewport()
    const nodes = renderer.latest?.nodes.map((node) => ({
      id: node.id,
      center: worldToScreen(viewport, node.position)
    }))
    publish({
      action,
      event: event && eventRow(event),
      target,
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
      if (action === 'measure fit') {
        const snapshot = renderer.latest
        const options: RenderedFitOptions = { padding, layers: 'all' }
        if (snapshot && capabilities.getRenderedFitViewport)
          read(
            action,
            undefined,
            renderer.getRenderedFitViewport(snapshot, options)
          )
        return
      }
      const previousViewport = engine.getViewport()
      if (action === 'animate fit') {
        engine.setViewport({ minZoom: 4 })
        const target = engine.getFitViewport({ padding })
        const animation = engine.animateViewport(
          { ...target },
          { durationMs: 250, useTargetZoomLimits: true }
        )
        void animation.finished.then(({ status }) => {
          if (status === 'completed') read(action, undefined, target)
        })
        return
      }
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
        const target = engine.getFitViewport({ padding })
        const viewport = engine.setViewport(target)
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
