import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createCanvasEdgePatternVisual,
  createViewport,
  exportGraphImage,
  GRAPHORA_STYLE_ATTRIBUTE,
  type CanvasEdgePattern,
  type CanvasNodeVisual,
  type CanvasVisualsOptions
} from '@graphspotlight/renderer'
import {
  createGraphRenderer,
  WebGLGraphRenderer,
  type GraphRendererPreference
} from '@graphspotlight/renderer-webgl'

interface Host {
  kind: 'database' | 'gateway'
}

/** Not part of a node, so the renderer has to hear about a change. */
let lidColor = '#5eead4'

/** A shape that is not built in. All sizes are graph units. */
const database: CanvasNodeVisual<Host> = {
  bounds: () => ({ minX: -11, minY: -13, maxX: 11, maxY: 13 }),
  // All databases look the same, apart from their style. So WebGL draws the
  // shape once for each color and not once for each node.
  pictureKey: () => 'database',
  draw(context) {
    context.moveTo(-10, -8)
    context.lineTo(-10, 8)
    context.ellipse(0, 8, 10, 4, 0, Math.PI, 0, true)
    context.lineTo(10, -8)
    context.ellipse(0, -8, 10, 4, 0, 0, Math.PI, true)
    context.fill()
    context.stroke()
    context.beginPath()
    context.ellipse(0, -8, 10, 4, 0, 0, 2 * Math.PI)
    context.fillStyle = lidColor
    context.fill()
    context.stroke()
  },
  hitTest: ({ x, y }) => Math.abs(x) <= 10 && Math.abs(y) <= 12
}

/** Arrows that follow the edge. All sizes are CSS pixels. */
const chevrons: CanvasEdgePattern = {
  length: 12,
  width: 8,
  draw(context) {
    context.moveTo(3, -3)
    context.lineTo(8, 0)
    context.lineTo(3, 3)
    context.stroke()
  }
}
const chevronEdge = createCanvasEdgePatternVisual(chevrons)

const visuals: CanvasVisualsOptions = {
  node: ({ data }) => ((data as Host).kind === 'database' ? database : null),
  edge: ({ id }) => (String(id).startsWith('copy') ? chevronEdge : null)
} as CanvasVisualsOptions

const COLUMNS = 60
const ROWS = 40

export function mountOwnShapes(
  host: HTMLElement,
  publish: (result: unknown) => void
) {
  const nodes = Array.from({ length: COLUMNS * ROWS }, (_, index) => {
    const isDatabase = index % 3 === 0
    return {
      id: `host-${index}`,
      position: {
        x: (index % COLUMNS) * 48,
        y: Math.floor(index / COLUMNS) * 48
      },
      data: { kind: isDatabase ? 'database' : 'gateway' } as Host,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          radius: isDatabase ? 12 : 8,
          fill: isDatabase ? '#ccfbf1' : '#e0e7ff',
          stroke: isDatabase ? '#0f766e' : '#4338ca'
        }
      }
    }
  })
  const edges = nodes.flatMap(({ id }, index) =>
    index % COLUMNS === COLUMNS - 1
      ? []
      : [
          {
            id: `${index % 3 === 0 ? 'copy' : 'call'}-${index}`,
            source: id,
            target: `host-${index + 1}`,
            attributes: {
              [GRAPHORA_STYLE_ATTRIBUTE]: {
                stroke: index % 3 === 0 ? '#0f766e' : '#94a3b8',
                // WebGL draws dashes in the same way.
                ...(index % 3 === 1 ? { strokeDash: [5, 5] } : {})
              }
            }
          }
        ]
  )

  let stop = () => {}
  let save = () => ({})
  let repaint = () => {}
  function show(renderer: GraphRendererPreference): void {
    stop()
    const active = createGraphRenderer({ renderer, visuals })
    const engine = createGraphEngine({
      graph: { nodes, edges },
      renderer: active,
      viewport: createViewport({
        width: host.clientWidth,
        height: host.clientHeight,
        center: { x: (COLUMNS - 1) * 24, y: (ROWS - 1) * 24 },
        zoom: 0.8
      })
    })
    engine.mount(host)
    // The code for pictures loads with the first frame that needs it.
    const timer = setInterval(
      () =>
        publish({
          asked: renderer,
          paintedBy:
            active instanceof WebGLGraphRenderer ? active.backend : 'canvas',
          reason:
            active instanceof WebGLGraphRenderer
              ? active.getFrameReport()?.fallbackReason
              : undefined
        }),
      200
    )
    repaint = () => {
      if (active instanceof WebGLGraphRenderer) active.invalidateVisuals()
      else if (active instanceof CanvasGraphRenderer) active.invalidateVisuals()
    }
    save = () => {
      const { width, height, type } = exportGraphImage(active, {
        scope: 'graph',
        pixelRatio: 1
      })
      return { width, height, type }
    }
    stop = () => {
      clearInterval(timer)
      engine.destroy()
    }
  }
  show('webgl')
  return {
    show,
    /** Always painted by Canvas, with the same drawings. */
    save: () => save(),
    changeLids() {
      lidColor = lidColor === '#5eead4' ? '#fda4af' : '#5eead4'
      repaint()
    },
    destroy: () => stop()
  }
}
