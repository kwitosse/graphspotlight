import { useEffect, useMemo, useRef, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

type Item = { name: string; size?: number; tone?: Tone; items?: Item[] }
type Circle = { tone: Tone; group: boolean; size: number; path: string }

const airport = (entry: string): Item => {
  const [name, size] = entry.split(':')
  return { name, size: Number(size) }
}
const group = (name: string, entries: string, more: Item[] = []): Item => ({
  name,
  items: [...more, ...entries.split(', ').filter(Boolean).map(airport)]
})

// Rounded millions of passengers in 2023.
const world: Item[] = [
  {
    ...group('North America', 'Toronto:45, Mexico City:48', [
      group(
        'United States',
        'Atlanta:105, Dallas:82, Denver:78, Los Angeles:75, Chicago:74, New York:62, Orlando:58, San Francisco:50'
      )
    ]),
    tone: 'blue'
  },
  {
    ...group('Europe', 'Istanbul:76, Amsterdam:62, Rome:41', [
      group('Britain', 'Heathrow:79, Gatwick:41'),
      group('France', 'Charles de Gaulle:67, Orly:32'),
      group('Spain', 'Madrid:60, Barcelona:50'),
      group('Germany', 'Frankfurt:59, Munich:37')
    ]),
    tone: 'violet'
  },
  {
    ...group('Asia', 'Singapore:59, Seoul:56, Bangkok:52, Hong Kong:40', [
      group('China', 'Guangzhou:63, Shanghai:54, Beijing:53'),
      group('Japan', 'Haneda:79, Narita:33'),
      group('India', 'Delhi:72, Mumbai:52')
    ]),
    tone: 'teal'
  },
  { ...group('Middle East', 'Dubai:87, Doha:46, Riyadh:37'), tone: 'amber' },
  { ...group('South America', 'São Paulo:41, Bogotá:39, Lima:21'), tone: 'red' }
]

type Placed = { item: Item; x: number; y: number; r: number; inside: Placed[] }

/** Puts circles side by side, largest first, as close to the middle as they fit. */
function pack(items: Item[], gap: number, stretch = 1): Placed[] {
  const circles = items
    .map((item): Placed => {
      const inside = item.items
        ? pack(item.items, item.items.some((inner) => inner.items) ? 13 : 4)
        : []
      const reach = inside.map(({ x, y, r }) => Math.hypot(x, y) + r)
      const r = inside.length
        ? Math.max(...reach) + 8
        : Math.sqrt(item.size!) * 5
      return { item, inside, r, x: 0, y: 0 }
    })
    .sort((a, b) => b.r - a.r)
  const placed: Placed[] = []
  for (const circle of circles) {
    const { r } = circle
    let best = placed.length ? Infinity : 0
    for (const other of placed)
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 90) {
        const x = other.x + Math.cos(angle) * (other.r + r + gap)
        const y = other.y + Math.sin(angle) * (other.r + r + gap)
        const score = Math.hypot(x / stretch, y)
        const free = placed.every(
          (c) => Math.hypot(c.x - x, c.y - y) > c.r + r + gap - 0.01
        )
        if (!free || score >= best) continue
        best = score
        circle.x = x
        circle.y = y
      }
    placed.push(circle)
    // Keep the middle of what is placed so far at 0, 0.
    const area = placed.reduce((sum, c) => sum + c.r ** 2, 0)
    const x = placed.reduce((sum, c) => sum + c.x * c.r ** 2, 0) / area
    const y = placed.reduce((sum, c) => sum + c.y * c.r ** 2, 0) / area
    for (const c of placed) {
      c.x -= x
      c.y -= y
    }
  }
  return placed
}
const total = ({ size, items }: Item): number =>
  size ?? items!.reduce((sum, item) => sum + total(item), 0)

/** Every circle is a node. Outer circles come first, so inner ones lie on top. */
const toNodes = (
  circles: Placed[],
  x = 0,
  y = 0,
  tone?: Tone,
  path = ''
): Node[] =>
  circles.flatMap((c) => {
    const data: Circle = {
      tone: c.item.tone ?? tone!,
      group: c.inside.length > 0,
      size: total(c.item),
      path
    }
    return [
      {
        id: path + c.item.name,
        label: c.item.name,
        position: { x: x + c.x, y: y + c.y },
        attributes: { radius: c.r },
        data
      },
      ...toNodes(
        c.inside,
        x + c.x,
        y + c.y,
        data.tone,
        path + c.item.name + ' / '
      )
    ]
  })
type Node = {
  id: string
  label: string
  position: { x: number; y: number }
  attributes: { radius: number }
  data: Circle
}
// A wide screen has more room to the side, a phone more room below.
const [stretch, gap] = window.innerWidth > 700 ? [20, 20] : [0.7, 130]
const graph = { nodes: toNodes(pack(world, gap, stretch)), edges: [] }

export function BusiestAirports() {
  const look = useLook()
  const view = useRef<GraphRef<Circle>>(null)
  const [active, setActive] = useState<Node>()

  const rendererFactory = useMemo(() => {
    const circle: CanvasNodeVisual<Circle> = {
      bounds: ({ radius: r }) => ({ minX: -r, minY: -r, maxX: r, maxY: r }),
      hitTest: ({ x, y }, { node }) => Math.hypot(x, y) <= node.radius,
      draw(context, { node, snapshot }) {
        const { zoom } = snapshot.viewport
        context.lineWidth = 1.5 / zoom
        context.beginPath()
        context.arc(0, 0, node.radius, 0, Math.PI * 2)
        context.fill()
        context.stroke()
        // Airport names scale with the circle, so zooming in reveals small ones.
        const size = Math.min(14 / zoom, node.radius / 2.6)
        if (node.data!.group || size * zoom < 6) return
        context.font = `600 ${size}px ${look.theme.label.fontFamily}`
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillStyle = look.theme.label.fill
        context.fillText(node.label!, 0, 0, node.radius * 1.8)
      }
    }
    return () =>
      new CanvasGraphRenderer<Circle>({
        visuals: { node: () => circle },
        labels: { minZoom: 0 }
      })
  }, [look])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'circle',
          appearance: (node: { data?: Circle; attributes: object }) => ({
            node: {
              ...look.tones[node.data!.tone],
              ...(node.attributes as Node['attributes'])
            },
            label: {
              // Name the regions, and the countries of the region that is open.
              visible:
                node.data!.group &&
                (!node.data!.path ||
                  !!active?.data.path
                    .concat(active.label)
                    .startsWith(node.data!.path.slice(0, -3))),
              fill: look.tones[node.data!.tone].fill,
              backgroundFill: look.tones[node.data!.tone].stroke,
              backgroundPadding: 4
            }
          })
        }
      ]
    }),
    [look, active]
  )

  // Fly to the open circle, or show everything when none is open.
  useEffect(() => {
    const size = view.current?.getViewport()
    if (!size) return
    if (!active) {
      view.current?.fitToView({ padding: 24, extent: 'rendered' })
      return
    }
    const room = Math.min(size.width, size.height) / 2 - 36
    const zoom = Math.min(room / active.attributes.radius, 4)
    view.current?.centerOnNode(active.id, { zoom, durationMs: 500 })
  }, [active])

  return (
    <>
      <Graph
        ref={view}
        className="surface"
        ariaLabel="Airports by region and country"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
        onNodeClick={({ nodeId }) =>
          setActive(graph.nodes.find(({ id }) => id === nodeId))
        }
        onCanvasClick={() => setActive(undefined)}
      />
      <p className="status" role="status">
        {active
          ? `${active.data.path}${active.label}: about ${active.data.size.toLocaleString('en')} million passengers in 2023.`
          : 'A bigger circle means more passengers in 2023.'}
      </p>
    </>
  )
}
