import { createGraphEngine } from '@graphspotlight/engine'
import { createForceLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer,
  type GraphLayerContext,
  type RenderNode
} from '@graphspotlight/renderer'

interface Episode {
  readonly topic: string
}

export interface ClusterNamesOptions<NodeData> {
  /** The name of the cluster of a node, or nothing for a node without one. */
  readonly nameOf: (node: RenderNode<NodeData>) => string | undefined
  /** The names fade in below this zoom level. */
  readonly belowZoom: number
  readonly fontSize?: number
}

/**
 * Writes the name of each cluster over its nodes while the camera is far away.
 * It only looks at where the nodes are, so it works with every layout.
 */
export function createClusterNames<NodeData>({
  nameOf,
  belowZoom,
  fontSize = 24
}: ClusterNamesOptions<NodeData>): CanvasGraphLayer<NodeData> {
  const names = ({ snapshot, viewport }: GraphLayerContext<NodeData>) => {
    // Fully visible after zooming out by another fifth.
    const opacity = Math.min(1, (1 - viewport.zoom / belowZoom) * 5)
    if (opacity <= 0) return []
    const clusters = new Map<string, { x: number; y: number; count: number }>()
    for (const node of snapshot.nodes) {
      const text = node.style.visible ? nameOf(node) : undefined
      if (!text) continue
      const sum = clusters.get(text) ?? { x: 0, y: 0, count: 0 }
      sum.x += node.position.x
      sum.y += node.position.y
      sum.count++
      clusters.set(text, sum)
    }
    // The text keeps its size on screen. Where two names would cover each
    // other, the larger cluster keeps its name.
    const size = fontSize / viewport.zoom
    const placed: { text: string; x: number; y: number; width: number }[] = []
    for (const [text, { x, y, count }] of [...clusters].sort(
      (a, b) => b[1].count - a[1].count
    )) {
      const name = {
        text,
        x: x / count,
        y: y / count,
        width: text.length * size * 0.65
      }
      const isFree = placed.every(
        (other) =>
          Math.abs(other.x - name.x) > (other.width + name.width) / 2 ||
          Math.abs(other.y - name.y) > size * 1.2
      )
      if (isFree) placed.push(name)
    }
    return placed.map((name) => ({ ...name, size, opacity }))
  }
  return {
    id: 'cluster-names',
    type: 'canvas',
    coordinates: 'world',
    order: 'overlay',
    draw(context, layer) {
      const { backgroundColor, label } = layer.snapshot.theme
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.lineJoin = 'round'
      for (const { text, x, y, size, opacity } of names(layer)) {
        context.globalAlpha = opacity
        context.font = `700 ${size}px ${label.fontFamily}`
        context.strokeStyle = backgroundColor
        context.lineWidth = size / 4
        context.strokeText(text, x, y)
        context.fillStyle = label.fill
        context.fillText(text, x, y)
      }
    },
    svg: (layer) =>
      names(layer).map(({ text, x, y, size, opacity }) => ({
        type: 'text',
        text,
        x,
        y: y + size * 0.36,
        fontSize: size,
        fontFamily: layer.snapshot.theme.label.fontFamily,
        fontWeight: 700,
        textAnchor: 'middle',
        fill: layer.snapshot.theme.label.fill,
        opacity
      }))
  }
}

/** Invented podcast episodes. Those of one topic refer to each other. */
const topics = { History: 34, Space: 28, Cooking: 22, Sports: 18, Music: 14 }
const colors: Record<string, string> = {
  History: '#c2571b',
  Space: '#3f64f4',
  Cooking: '#0f8a78',
  Sports: '#b03a8c',
  Music: '#a07800'
}
const episodes = Object.entries(topics).flatMap(([topic, count]) =>
  Array.from({ length: count }, (_, index) => ({
    id: `${topic} ${index + 1}`,
    label: `${topic} ${index + 1}`,
    data: { topic } satisfies Episode
  }))
)
const references = Object.entries(topics).flatMap(([topic, count], order) => {
  const next = Object.keys(topics)[(order + 1) % 5]!
  return [
    ...Array.from({ length: count - 1 }, (_, index) => ({
      source: `${topic} ${index + 2}`,
      target: `${topic} ${Math.floor(index / 3) + 1}`
    })),
    { source: `${topic} ${count}`, target: `${next} 9` }
  ]
})

export function mountPodcast(
  host: HTMLElement,
  onZoom: (zoom: number) => void
) {
  const renderer = new CanvasGraphRenderer<Episode>()
  renderer.addLayer(
    createClusterNames<Episode>({
      nameOf: ({ data }) => data?.topic,
      belowZoom: 1
    })
  )
  const engine = createGraphEngine<Episode>({
    graph: { nodes: episodes, edges: references },
    renderer,
    // Hides the small names while the large ones show.
    displayDetail: { mode: 'auto', hideArrows: true },
    styleRules: {
      nodes: [
        {
          id: 'topic',
          appearance: ({ data }) => ({ node: { fill: colors[data!.topic] } })
        }
      ]
    }
  })
  engine.setLayout(createForceLayout({ seed: 4 }))
  engine.mount(host)
  const overview = () => {
    engine.fitToView({ padding: 30 })
    onZoom(engine.getViewport().zoom)
  }
  void engine.runLayout().then(overview)
  return {
    overview,
    closeUp() {
      const { position } = engine
        .snapshot()
        .nodes.find(({ id }) => id === 'Space 1')!
      if (position) engine.setViewport({ center: position, zoom: 1.4 })
      onZoom(engine.getViewport().zoom)
    },
    destroy: () => engine.destroy()
  }
}
