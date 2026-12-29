// Runs in the browser: pictures that use more of the drawing features than
// scenes.ts, to compare every export with the screen.
import type { RawNode } from '@graphspotlight/core'
import {
  createGroupBackgroundLayer,
  createOutlineLayer,
  createSuggestedEdgeLayer,
  type GraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import { createHeatLayer } from '@graphspotlight/layer-density'
import {
  createAvatarVisual,
  createBarsVisual,
  createCardVisual,
  createChevronEdgeVisual,
  createDoubleEdgeVisual,
  createFieldCardVisual,
  createGaugeVisual,
  createGraphAnnotationLayer,
  createGraphAnnotations,
  createGradientEdgeVisual,
  createHeatTilesVisual,
  createLabelParts,
  createMetricCardVisual,
  createNeonEdgeVisual,
  createPieVisual,
  createProgressRingVisual,
  createRadarVisual,
  createRoadEdgeVisual,
  createSparklineVisual,
  createTaperedEdgeVisual,
  createWaveEdgeVisual,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  type CanvasEdgeVisual,
  type CanvasGraphLayer,
  type CanvasNodeVisual,
  type CanvasVisualsOptions,
  type EdgeCrossingOptions
} from '@graphspotlight/renderer'

import type { ExportSceneName } from './export-scene-names'

export interface ExportScene {
  readonly options: Partial<GraphEngineOptions> &
    Pick<GraphEngineOptions, 'graph'>
  readonly zoom?: number
  readonly visuals?: CanvasVisualsOptions
  readonly labels?: object
  readonly crossings?: EdgeCrossingOptions
  readonly layers?: (engine: GraphEngine) => readonly CanvasGraphLayer[]
}

type Style = NonNullable<RawNode['attributes']>

const FONT = 'Liberation Sans'
const node = (
  id: string,
  x: number,
  y: number,
  style: Style = {},
  label?: string
) => ({
  id,
  position: { x, y },
  ...(label === undefined ? {} : { label }),
  attributes: { [STYLE]: style }
})
const edge = (
  source: string,
  target: string,
  style: Style = {},
  label?: string
) => ({
  id: `${source}-${target}-${JSON.stringify(style)}`,
  source,
  target,
  ...(label === undefined ? {} : { label }),
  attributes: { [STYLE]: style }
})
const picture = (color: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${color}"/><path d="M0 0L200 0L0 200ZM400 400L200 400L400 200Z" fill="#fff"/><g stroke="#111" stroke-width="8">${Array.from({ length: 6 }, (_, i) => `<path d="M${60 + i * 56} 120V280"/>`).join('')}</g></svg>`
  )}`

/** Places visuals in rows, one node each. */
function grid(visuals: Record<string, CanvasNodeVisual>): ExportScene {
  const names = Object.keys(visuals)
  return {
    options: {
      graph: {
        nodes: names.map((name, index) =>
          node(
            name,
            -210 + (index % 4) * 140,
            -130 + Math.floor(index / 4) * 130,
            { radius: 32 },
            name
          )
        ),
        edges: []
      }
    },
    visuals: { node: ({ id }) => visuals[String(id)] }
  }
}
function rows(visuals: Record<string, CanvasEdgeVisual>): ExportScene {
  const names = Object.keys(visuals)
  const y = (index: number) => -200 + index * (400 / (names.length - 1))
  return {
    options: {
      graph: {
        nodes: names.flatMap((name, index) => [
          node(`${name}-1`, -240, y(index), { radius: 12 }),
          node(`${name}-2`, 240, y(index), { radius: 12 })
        ]),
        edges: names.map((name) => ({
          ...edge(`${name}-1`, `${name}-2`, {
            strokeWidth: 4,
            stroke: '#2563eb'
          }),
          id: name
        }))
      }
    },
    visuals: { edge: ({ id }) => visuals[String(id)] }
  }
}

const custom: CanvasNodeVisual = {
  bounds: () => ({ minX: -40, minY: -40, maxX: 40, maxY: 40 }),
  hitTest: () => true,
  draw: (context) => {
    context.fillStyle = '#7c3aed'
    for (let ring = 0; ring < 5; ring++) {
      context.beginPath()
      context.arc(0, 0, 38 - ring * 8, 0, Math.PI * 2)
      context.lineWidth = 2
      context.strokeStyle = '#7c3aed'
      context.stroke()
    }
    context.font = `10px ${FONT}`
    context.textAlign = 'center'
    context.fillStyle = '#0f172a'
    context.fillText('own drawing', 0, 3)
  }
}

export const exportScenes: Record<ExportSceneName, ExportScene> = {
  labels: {
    options: {
      graph: {
        nodes: [
          node('a', -200, -120, {}, 'Größe und Äpfel'),
          node('b', 200, -120, {}, 'Payments'),
          node('c', 200, 120, { opacity: 0.4 }, 'Faded'),
          node(
            'd',
            -200,
            120,
            {
              label: {
                backgroundFill: '#fde68a',
                backgroundStroke: '#b45309',
                backgroundPadding: 4
              }
            },
            'With a plate'
          ),
          node(
            'e',
            0,
            0,
            {
              fitLabel: true,
              fill: '#dbeafe',
              label: { fill: '#0f172a' }
            },
            'A long name that needs more than one line to fit'
          )
        ],
        edges: [
          edge('a', 'b', {}, 'calls'),
          edge('b', 'c', { label: { rotation: 'along-edge' } }, 'depends on'),
          edge('a', 'e', { label: { rotation: 'along-edge' } }, 'tilted'),
          edge('c', 'd', { curved: true }, 'curved')
        ]
      }
    }
  },
  'label-parts': {
    options: {
      graph: {
        nodes: [
          node('shop', -170, -110, { radius: 34 }, 'shop'),
          node('bank', 170, -110, { radius: 34 }, 'bank'),
          node('box', 0, 40, { fitLabel: true, fill: '#dbeafe' }, 'box')
        ],
        edges: [
          edge('shop', 'bank', {}, 'way'),
          edge('bank', 'box', { label: { rotation: 'along-edge' } }, 'way')
        ]
      },
      styleRules: {
        nodes: [
          {
            id: 'parts',
            appearance: ({ id }) => ({
              label: {
                ...(id === 'box'
                  ? { fill: '#0f172a', maxWidth: 130 }
                  : { maxWidth: 160 }),
                ...(id === 'bank'
                  ? { backgroundFill: '#fde68a', backgroundPadding: 4 }
                  : {}),
                parts: createLabelParts([
                  { text: 'Größe ', fontWeight: '700', size: 1.4 },
                  { text: '42 pieces', color: '#b91c1c' },
                  {
                    text: '\nchanged two days ago',
                    color: '#475569',
                    size: 0.8
                  }
                ])
              }
            })
          }
        ],
        edges: [
          {
            id: 'parts',
            appearance: () => ({
              label: {
                parts: createLabelParts([
                  { text: '12 ', fontWeight: '700' },
                  { text: 'orders', color: '#0369a1' }
                ])
              }
            })
          }
        ]
      }
    }
  },
  decorations: {
    options: {
      graph: {
        nodes: [
          node('server', -200, -110, { radius: 34, icon: 'server' }),
          node('document', 0, -110, {
            radius: 34,
            shape: 'hexagon',
            icon: 'document',
            badges: [{ text: '12' }, { position: 'bottom-left' }]
          }),
          node('path', 200, -110, {
            radius: 34,
            shape: 'rounded-rect',
            fill: '#fef3c7',
            icon: 'M12 2L22 22H2Z',
            badges: [{ text: 'new', color: '#16a34a' }]
          }),
          node('photo', -200, 100, { radius: 50, image: picture('#0ea5e9') }),
          node('logo', 0, 100, {
            radius: 50,
            imageFit: 'contain',
            fill: '#ffffff',
            image: picture('#f97316')
          }),
          node('glow', 200, 100, {
            radius: 30,
            haloWidth: 12,
            stroke: '#f59e0b'
          })
        ],
        edges: []
      }
    }
  },
  lines: {
    crossings: { enabled: true, radius: 8 },
    options: {
      graph: {
        nodes: [
          node('a', -220, -150),
          node('b', 220, -150),
          node('c', 220, 150),
          node('d', -220, 150),
          node('e', 90, -190),
          node('f', 90, 190)
        ],
        edges: [
          edge('a', 'c', { strokeWidth: 3, stroke: '#dc2626' }),
          edge('b', 'd', { strokeWidth: 3, stroke: '#2563eb' }),
          edge('e', 'f', { strokeWidth: 3, haloWidth: 5 }),
          edge('a', 'a'),
          edge('a', 'b', {
            startMarker: { shape: 'circle' },
            endMarker: { shape: 'diamond' }
          }),
          edge('a', 'b', { shape: 'curve-horizontal' }),
          edge('c', 'd', { strokeDash: [6, 4], strokeWidth: 3 }),
          edge('c', 'd', { shape: 'curve-vertical', opacity: 0.4 })
        ]
      }
    }
  },
  groups: {
    options: {
      graph: {
        nodes: [
          node('a', -180, -80, {}, 'Orders'),
          node('b', -60, -80, {}, 'Stock'),
          node('c', -120, 60, {}, 'Mail'),
          node('d', 160, -60, {}, 'Ledger'),
          node('e', 160, 80, {}, 'Bank')
        ],
        edges: [edge('a', 'b'), edge('b', 'd'), edge('d', 'e'), edge('a', 'c')]
      }
    },
    layers: (engine) => [
      createHeatLayer({ value: ({ id }) => (id === 'b' ? 2 : 1) }),
      createOutlineLayer({
        outlines: [
          {
            id: 'team',
            nodeIds: ['a', 'b', 'c'],
            label: 'Checkout team',
            style: { color: '#7c3aed' }
          }
        ]
      }),
      createSuggestedEdgeLayer({
        suggestions: [{ nodeIds: ['a', 'e'] }, { nodeIds: ['c', 'd'] }]
      }),
      createGroupBackgroundLayer({
        labels: true,
        snapshot: () => ({
          ...engine.viewSnapshot(),
          groups: [
            {
              id: 'money',
              label: 'Money',
              collapsed: false,
              sourceNodeKeys: ['d', 'e'],
              visibleNodeKeys: ['d', 'e']
            }
          ] as never
        })
      })
    ]
  },
  cards: grid({
    card: createCardVisual({ subtitle: () => 'Team', status: () => 'good' }),
    metric: createMetricCardVisual({
      value: () => 1200,
      change: () => -0.1,
      history: () => [1, 3, 2, 5]
    }),
    fields: createFieldCardVisual({
      fields: () => [{ name: 'id', value: 'uuid' }, { name: 'note' }]
    }),
    avatar: createAvatarVisual({ status: () => 'warning' }),
    ring: createProgressRingVisual({ value: () => 0.7 }),
    pie: createPieVisual({ values: () => [3, 2, 1] }),
    gauge: createGaugeVisual({ value: () => 40, max: 100 }),
    bars: createBarsVisual({ values: () => [1, -2, 3] }),
    line: createSparklineVisual({ values: () => [1, null, 3, 4] }),
    radar: createRadarVisual({ values: () => [1, 0.5, 0.2] }),
    heat: createHeatTilesVisual({ values: () => [0, 0.5, null, 1] }),
    own: custom
  }),
  'edge-styles': rows({
    gradient: createGradientEdgeVisual({ from: '#ff0000', to: '#0000ff' }),
    tapered: createTaperedEdgeVisual({}),
    double: createDoubleEdgeVisual({}),
    road: createRoadEdgeVisual({}),
    chevron: createChevronEdgeVisual({ speed: 0 }),
    wave: createWaveEdgeVisual({}),
    neon: createNeonEdgeVisual({})
  }),
  drawings: {
    options: {
      graph: {
        nodes: [
          node('a', -200, 0, {}, 'Stage'),
          node('b', 200, 0, {}, 'Bar'),
          node('c', 0, 120, {}, 'Door')
        ],
        edges: []
      }
    },
    layers: (engine) => [
      createGraphAnnotationLayer({
        id: 'drawings',
        style: { fontFamily: FONT },
        sourceContext: () => ({
          source: engine.snapshot(),
          view: engine.viewSnapshot()
        }),
        registry: createGraphAnnotations({
          version: 1,
          annotations: [
            {
              id: 'distance',
              text: '',
              anchor: { type: 'node', id: 'a' },
              shape: { type: 'distance', to: { type: 'node', id: 'b' } }
            },
            {
              id: 'ellipse',
              text: 'Wet',
              anchor: { type: 'node', id: 'c' },
              shape: { type: 'ellipse', size: { width: 160, height: 90 } },
              color: '#2563eb'
            },
            {
              id: 'polygon',
              text: '',
              anchor: { type: 'world', position: { x: -180, y: 110 } },
              shape: {
                type: 'polygon',
                points: [
                  { x: -60, y: -50 },
                  { x: 50, y: -30 },
                  { x: 30, y: 60 }
                ]
              },
              color: '#16a34a'
            },
            {
              id: 'freehand',
              text: '',
              anchor: { type: 'world', position: { x: 0, y: -120 } },
              shape: {
                type: 'freehand',
                points: Array.from({ length: 30 }, (_, index) => ({
                  x: -200 + index * 14,
                  y: 40 * Math.sin(index / 3)
                }))
              },
              color: '#dc2626'
            }
          ]
        })
      })
    ]
  },
  overview: {
    zoom: 0.35,
    options: {
      displayDetail: { mode: 'auto' },
      graph: {
        nodes: Array.from({ length: 48 }, (_, index) =>
          node(
            `n${index}`,
            -700 + (index % 8) * 200,
            -500 + Math.floor(index / 8) * 200,
            { radius: 30, icon: 'server', badges: [{ text: '3' }] },
            `Service ${index}`
          )
        ),
        edges: Array.from({ length: 40 }, (_, index) =>
          edge(`n${index}`, `n${index + 8}`, {}, 'calls')
        )
      }
    }
  }
}
export { FONT }
