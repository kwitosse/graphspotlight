import {
  createGraphEngine,
  createGroupBackgroundLayer
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer,
  type CanvasNodeVisual,
  type CanvasVisualsOptions,
  type GraphLayerContext,
  type HtmlGraphLayer
} from '@graphspotlight/renderer'

const colors = { teal: '#246269', blue: '#405d91' }
type Relay = { palette: keyof typeof colors }

const plate = { minX: -34, minY: -21, maxX: 34, maxY: 21 }
const cut = 14
const { maxX: halfWidth, maxY: halfHeight } = plate
const vertices = [
  [-halfWidth + cut, -halfHeight],
  [halfWidth - cut, -halfHeight],
  [halfWidth, -halfHeight + cut],
  [halfWidth, halfHeight - cut],
  [halfWidth - cut, halfHeight],
  [-halfWidth + cut, halfHeight],
  [-halfWidth, halfHeight - cut],
  [-halfWidth, -halfHeight + cut]
] as const

function relayTemplate(
  palette: Relay['palette'],
  countPaint: (id: string) => void
): CanvasNodeVisual<Relay> {
  const fill = colors[palette]
  return {
    measuredBody: 'replace',
    bounds: () => plate,
    draw(context, { node }) {
      countPaint(String(node.id))
      context.fillStyle = fill
      context.beginPath()
      context.moveTo(...vertices[0])
      for (const vertex of vertices.slice(1)) context.lineTo(...vertex)
      context.closePath()
      context.fill()
      context.fillStyle = '#ffffff'
      context.fillRect(-17, -5, 6, 10)
    },
    hitTest(point) {
      // The renderer already rejects points outside plate.
      return (
        Math.abs(point.x) + Math.abs(point.y) <= plate.maxX + plate.maxY - cut
      )
    },
    svg: () => [
      { type: 'polygon', points: vertices, fill },
      { type: 'rect', x: -17, y: -5, width: 6, height: 10, fill: '#ffffff' }
    ]
  }
}

const groupFill = '#e4efe1'
const groupStroke = '#789174'

function roundedBackground(
  layer: CanvasGraphLayer<Relay>,
  countPaint: () => void
): CanvasGraphLayer<Relay> {
  // The existing layer owns the visible-member envelope. Reuse its public
  // rectangular vector output as geometry for both host render paths.
  function shapes(context: GraphLayerContext<Relay>) {
    const { width, height } = context.viewport
    return (
      layer
        .svg?.(context)
        .filter((shape) => shape.type === 'rect')
        .filter(({ x, y, width: w, height: h }) => {
          const start = context.worldToScreen({ x, y })
          const end = context.worldToScreen({ x: x + w, y: y + h })
          return (
            end.x >= -1 &&
            end.y >= -1 &&
            start.x <= width + 1 &&
            start.y <= height + 1
          )
        })
        .map((rect) => ({
          ...rect,
          rx: Math.min(18, rect.width / 2, rect.height / 2)
        })) ?? []
    )
  }

  return {
    ...layer,
    order: 'background',
    svg: shapes,
    draw(canvas, context) {
      canvas.fillStyle = groupFill
      canvas.strokeStyle = groupStroke
      canvas.lineWidth = 1 / context.viewport.zoom
      for (const rect of shapes(context)) {
        countPaint()
        canvas.beginPath()
        canvas.roundRect(rect.x, rect.y, rect.width, rect.height, rect.rx)
        canvas.fill()
        canvas.stroke()
      }
    }
  }
}

const relayNodes = [
  {
    id: 'intake',
    label: 'Intake',
    position: { x: -76, y: 0 },
    data: { palette: 'teal' as const }
  },
  {
    id: 'dispatch',
    label: 'Dispatch',
    position: { x: 76, y: 0 },
    data: { palette: 'blue' as const }
  }
]

type FramePaint = { cards: string[]; backgrounds: number }
export type GroupTemplateView = 'overview' | 'at edge' | 'outside'
export interface GroupTemplateReadout extends FramePaint {
  readonly view: GroupTemplateView
  readonly nativeBodies: boolean
  readonly lastPick: string
  readonly picks: number
}

export function mountGroupNodeTemplate(
  host: HTMLElement,
  publish: (readout: GroupTemplateReadout) => void
) {
  let drawing: FramePaint | undefined
  let painted: FramePaint = { cards: [], backgrounds: 0 }
  let view: GroupTemplateView = 'overview'
  let nativeBodies = false
  let lastPick = 'Choose a graph item'
  let picks = 0
  const countCard = (id: string) => drawing?.cards.push(id)
  const templates = {
    teal: relayTemplate('teal', countCard),
    blue: relayTemplate('blue', countCard)
  }
  const visuals = {
    node: ({ data }) => (data ? templates[data.palette] : null)
  } satisfies CanvasVisualsOptions<Relay>
  const renderer = new CanvasGraphRenderer<Relay>({ visuals })
  const engine = createGraphEngine<Relay>({
    renderer,
    graph: {
      nodes: relayNodes,
      edges: [
        { id: 'transfer', source: 'intake', target: 'dispatch', directed: true }
      ]
    },
    viewGroups: {
      groups: [
        { id: 'relays', label: 'Relay pair', nodeIds: ['intake', 'dispatch'] }
      ]
    },
    theme: {
      backgroundColor: '#f7f9f5',
      node: { shape: 'circle', radius: 36, fill: '#cfdebc', stroke: '#557351' },
      edge: { stroke: '#405a54', strokeWidth: 4 }
    }
  })
  renderer.addLayer(
    roundedBackground(
      createGroupBackgroundLayer({
        id: 'relay-background',
        snapshot: () => engine.viewSnapshot(),
        padding: 24,
        fill: groupFill,
        stroke: groupStroke
      }),
      () => {
        if (drawing) drawing.backgrounds++
      }
    )
  )

  const control: HtmlGraphLayer<Relay> = {
    id: 'native-body-control',
    type: 'html',
    input: 'exclusive',
    mount(root, { signal }) {
      const toggle = root.ownerDocument.createElement('button')
      toggle.type = 'button'
      toggle.textContent = 'Use native node bodies'
      toggle.style.whiteSpace = 'nowrap'
      root.style.left = '12px'
      root.style.top = '12px'
      const showMode = () =>
        toggle.setAttribute('aria-pressed', String(nativeBodies))
      toggle.addEventListener(
        'click',
        () => {
          nativeBodies = !nativeBodies
          renderer.setVisuals(nativeBodies ? {} : visuals)
          showMode()
          engine.render()
        },
        { signal }
      )
      showMode()
      root.append(toggle)
    }
  }
  renderer.addLayer(control)

  function report() {
    publish({ ...painted, view, nativeBodies, lastPick, picks })
  }
  const before = engine.onLifecycle('render:before', () => {
    drawing = { cards: [], backgrounds: 0 }
  })
  const after = engine.onLifecycle('render:after', () => {
    if (drawing) painted = drawing
    drawing = undefined
    report()
  })
  engine.mount(host)
  const detach = attachGraphInput(host, engine, renderer, {
    policy: { drag: false, touchOwnership: 'page' },
    onClick(hit) {
      picks++
      lastPick =
        hit?.type === 'node'
          ? 'Node ' + String(hit.nodeId)
          : hit?.type === 'edge'
            ? 'Edge ' + String(hit.edgeId)
            : 'Canvas background'
      report()
    }
  })
  engine.render()

  return {
    setView(next: GroupTemplateView) {
      view = next
      const { width } = engine.getViewport()
      const x =
        next === 'overview' ? 0 : width / 2 + (next === 'at edge' ? -51 : 180)
      engine.setViewport({ center: { x, y: 0 }, zoom: 1 })
      engine.render()
    },
    capture() {
      engine.render()
      return {
        png: renderer.exportImage({ scope: 'viewport', pixelRatio: 2 }),
        svg: renderer.exportSvg({
          scope: 'viewport',
          unsupportedVisuals: 'error'
        }),
        graphCrop: renderer.exportSvg({ scope: 'graph', padding: 0 })
      }
    },
    destroy() {
      detach()
      before()
      after()
      engine.destroy()
    }
  }
}
