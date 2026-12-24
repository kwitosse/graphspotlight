import { useCallback, useMemo, useState } from 'react'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext
} from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

const columns: [name: string, tone: Tone][][] = [
  [
    ['Salary', 'blue'],
    ['Side job', 'teal']
  ],
  [['Income', 'blue']],
  [
    ['Home', 'violet'],
    ['Savings', 'teal'],
    ['Food', 'amber'],
    ['Fun', 'red'],
    ['Travel', 'gray']
  ],
  [
    ['Rent', 'violet'],
    ['Energy', 'violet'],
    ['Groceries', 'amber'],
    ['Eating out', 'amber']
  ]
]
const payments: [from: string, to: string, euros: number][] = [
  ['Salary', 'Income', 3200],
  ['Side job', 'Income', 800],
  ['Income', 'Home', 1450],
  ['Income', 'Savings', 1000],
  ['Income', 'Food', 750],
  ['Income', 'Fun', 420],
  ['Income', 'Travel', 380],
  ['Home', 'Rent', 1200],
  ['Home', 'Energy', 250],
  ['Food', 'Groceries', 520],
  ['Food', 'Eating out', 230]
]
const heightPerEuro = 0.08
const gap = 24
const euros = (value: number) => '€' + value.toLocaleString('en')
const sum = (end: 0 | 1, name: string) =>
  payments.reduce((all, item) => all + (item[end] === name ? item[2] : 0), 0)
const total = (name: string) => Math.max(sum(0, name), sum(1, name))

// Stack the bars of each column. Every payment then takes its slice of both.
const tops = new Map<string, number>()
const nodes = columns.flatMap((column, index) => {
  const heights = column.map(([name]) => total(name) * heightPerEuro)
  let top =
    (heights.reduce((all, height) => all + height, 0) +
      gap * (column.length - 1)) /
    -2
  return column.map(([name, tone], row) => {
    const height = heights[row]
    const position = { x: index * 220, y: top + height / 2 }
    tops.set(name, top)
    top += height + gap
    const attributes = { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 12, height } }
    return { id: name, label: name, position, data: { tone }, attributes }
  })
})
const toneOf = new Map(nodes.map(({ id, data }) => [id, data.tone]))

interface Band {
  tone: Tone
  height: number
  y0: number
  y1: number
}
const leaving = new Map(tops)
const arriving = new Map(tops)
const edges = payments.map(([source, target, value]) => {
  const height = value * heightPerEuro
  const y0 = leaving.get(source)! + height / 2
  const y1 = arriving.get(target)! + height / 2
  leaving.set(source, y0 + height / 2)
  arriving.set(target, y1 + height / 2)
  const tone = toneOf.get(source === 'Income' ? target : source)!
  const data: Band = { tone, height, y0, y1 }
  return { id: source + ' to ' + target, source, target, data }
})
const graph = { nodes, edges }

/** Replaces the line between two bars with a band as high as its amount. */
const band: CanvasEdgeVisual<{ tone: Tone }, Band> = {
  bounds: (visual) => {
    const { x0, y0, x1, y1, half } = corners(visual)
    return {
      minX: x0,
      maxX: x1,
      minY: Math.min(y0, y1) - half,
      maxY: Math.max(y0, y1) + half
    }
  },
  draw(context, visual) {
    context.globalAlpha *= 0.42
    context.fillStyle = visual.edge.style.stroke
    context.fill(shape(visual))
  },
  hitTest: ({ x, y }, visual) => {
    const { x0, y0, x1, y1, half } = corners(visual)
    const t = (x - x0) / (x1 - x0)
    const middle = y0 + (y1 - y0) * t * t * (3 - 2 * t)
    return t >= 0 && t <= 1 && Math.abs(y - middle) <= half
  }
}
type Visual = CanvasEdgeVisualContext<{ tone: Tone }, Band>
function corners({ edge, snapshot }: Visual) {
  const { zoom, center, width, height } = snapshot.viewport
  const band = edge.data!
  const at = (id: Visual['edge']['sourceId']) =>
    snapshot.nodes.find((node) => node.id === id)!.position.x
  const toX = (x: number) => (x - center.x) * zoom + width / 2
  const toY = (y: number) => (y - center.y) * zoom + height / 2
  return {
    x0: toX(at(edge.sourceId) + 6),
    x1: toX(at(edge.targetId) - 6),
    y0: toY(band.y0),
    y1: toY(band.y1),
    half: (band.height * zoom) / 2
  }
}
function shape(visual: Visual) {
  const { x0, y0, x1, y1, half } = corners(visual)
  const middle = (x0 + x1) / 2
  return new Path2D(
    `M${x0} ${y0 - half}C${middle} ${y0 - half} ${middle} ${y1 - half} ${x1} ${y1 - half}` +
      `V${y1 + half}C${middle} ${y1 + half} ${middle} ${y0 + half} ${x0} ${y0 + half}Z`
  )
}

export function MoneyFlow() {
  const look = useLook()
  const [active, setActive] = useState<string | null>(null)
  const ink = look.theme.label.fill

  const rendererFactory = useCallback(() => {
    const renderer = new CanvasGraphRenderer<{ tone: Tone }, Band>({
      visuals: { edge: () => band }
    })
    // Names stand to the right of the bars, on top of the bands.
    renderer.addLayer({
      id: 'names',
      type: 'canvas',
      order: 'overlay',
      draw(context, { snapshot, worldToScreen, viewport }) {
        const size = Math.max(11, Math.min(14, 15 * viewport.zoom))
        context.textBaseline = 'middle'
        for (const node of snapshot.nodes) {
          const name = String(node.id)
          const { x, y } = worldToScreen(node.position)
          const left = x + 6 * viewport.zoom + 7
          const roomy = viewport.zoom > 0.6
          context.font = `600 ${size}px Inter, system-ui, sans-serif`
          context.fillStyle = ink
          context.fillText(name, left, roomy ? y - size * 0.6 : y)
          if (!roomy) continue
          context.font = `${size}px Inter, system-ui, sans-serif`
          context.fillText(euros(total(name)), left, y + size * 0.6)
        }
      }
    })
    return renderer
  }, [ink])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'bar',
          appearance: ({ data }: { data?: { tone: Tone } }) => ({
            node: {
              shape: 'rounded-rect' as const,
              fill: look.tones[data!.tone].stroke,
              strokeWidth: 0
            },
            label: { visible: false }
          })
        }
      ],
      edges: [
        {
          id: 'band',
          appearance: (edge: {
            id: string | number
            source: string | number
            target: string | number
            data?: Band
          }) => ({
            edge: {
              stroke: look.tones[edge.data!.tone].stroke,
              opacity:
                !active || [edge.id, edge.source, edge.target].includes(active)
                  ? 1
                  : 0.25
            }
          })
        }
      ]
    }),
    [look, active]
  )
  const payment = edges.findIndex(({ id }) => id === active)
  const [name, amount] =
    payment >= 0
      ? [edges[payment].id, payments[payment][2]]
      : active
        ? [active, total(active)]
        : []
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Where the monthly income goes"
        graph={graph}
        theme={look.theme}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        interactionStyleMode="replace"
        interactive={{ drag: false }}
        fitToViewOnLayout={{
          extent: 'rendered',
          padding: { top: 28, right: 90, bottom: 28, left: 16 }
        }}
        onNodeClick={({ nodeId }) => setActive(String(nodeId))}
        onHoverChange={(target) =>
          setActive(
            target &&
              String(target.type === 'node' ? target.nodeId : target.edgeId)
          )
        }
      />
      <p className="status" role="status">
        {name && amount
          ? `${name}: ${euros(amount)}, ${Math.round(amount / 40)}% of the income`
          : 'A quarter of the income goes into savings.'}
      </p>
    </>
  )
}
