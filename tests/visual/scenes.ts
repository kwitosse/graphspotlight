import type { RawGraph } from '@graphspotlight/core'
import type { GraphEngineOptions } from '@graphspotlight/engine'
// GRAPHORA_STYLE_ATTRIBUTE. The test runner cannot load the packages itself.
const STYLE = 'graphora:style'

export interface Scene {
  readonly graph: RawGraph
  readonly options?: Partial<GraphEngineOptions>
  /** Text depends on the installed fonts, so there is no stored reference. */
  readonly text?: boolean
}

const node = (
  id: string,
  x: number,
  y: number,
  style = {},
  label?: string
) => ({
  id,
  position: { x, y },
  ...(label === undefined ? {} : { label }),
  attributes: { [STYLE]: style }
})
const edge = (source: string, target: string, style = {}, label?: string) => ({
  id: `${source}-${target}-${JSON.stringify(style)}`,
  source,
  target,
  ...(label === undefined ? {} : { label }),
  attributes: { [STYLE]: style }
})

const SHAPES = [
  'circle',
  'rounded-rect',
  'diamond',
  'hexagon',
  'triangle',
  'pill'
]

/** The same small graph with one changed option shows what that option does. */
const square = {
  nodes: [
    node('a', -140, -90),
    node('b', 140, -90),
    node('c', 140, 90),
    node('d', -140, 90)
  ],
  edges: [edge('a', 'b'), edge('b', 'c'), edge('c', 'd'), edge('a', 'c')]
}

export const scenes: Record<string, Scene> = {
  default: { graph: square },
  dark: {
    graph: square,
    options: {
      theme: {
        backgroundColor: '#0f172a',
        node: { fill: '#38bdf8', stroke: '#e2e8f0' },
        edge: { stroke: '#94a3b8' }
      }
    }
  },
  shapes: {
    graph: {
      nodes: SHAPES.map((shape, index) =>
        node(
          shape,
          -200 + (index % 3) * 200,
          -80 + Math.floor(index / 3) * 160,
          {
            shape,
            radius: 30,
            fill: '#2563eb',
            stroke: '#0f172a',
            strokeWidth: 3
          }
        )
      ),
      edges: []
    }
  },
  edges: {
    graph: {
      nodes: square.nodes,
      edges: [
        edge('a', 'b', { strokeWidth: 4, stroke: '#dc2626' }),
        edge('b', 'c', {
          strokeWidth: 2,
          stroke: '#16a34a',
          strokeDash: [8, 5]
        }),
        edge('c', 'd', { strokeWidth: 1, opacity: 0.5 }),
        edge('d', 'a', { arrow: { start: true, end: true }, strokeWidth: 2 }),
        edge('a', 'c', { curved: true }),
        edge('a', 'c', { stroke: '#7c3aed' })
      ]
    }
  },
  states: {
    graph: square,
    options: {
      interaction: {
        hoveredNodeId: 'a',
        selectedNodeIds: ['c'],
        selectedEdgeIds: ['c-d-{}'],
        highlightedNodeIds: ['b']
      }
    }
  },
  labels: {
    text: true,
    graph: {
      nodes: [
        node('latin', -160, -100, {}, 'Größe Äpfel'),
        node('cjk', 160, -100, {}, '東京 서울'),
        node('rtl', -160, 100, {}, 'مرحبا שלום'),
        node('emoji', 160, 100, {}, 'Deploy 🚀 👩‍💻')
      ],
      edges: [
        edge('latin', 'cjk', {}, 'calls'),
        edge('rtl', 'emoji', {}, 'depends on')
      ]
    }
  }
}
