import { expect, it } from 'vitest'
import {
  createViewport,
  createWaterpipeEdgeVisual,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type EdgePathGeometry,
  type RenderEdge,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const geometry: EdgePathGeometry = {
  kind: 'line',
  source: { x: 20, y: 25 },
  target: { x: 140, y: 25 },
  arrowFrom: { x: 20, y: 25 },
  label: { x: 80, y: 25 }
}
const edge: RenderEdge<{ utilization: number }> = {
  id: 'e',
  key: 'e',
  source: 'a',
  target: 'b',
  sourceKey: 'a',
  targetKey: 'b',
  sourcePoint: geometry.source,
  targetPoint: geometry.target,
  directed: true,
  attributes: {},
  style: DEFAULT_RENDER_THEME.edge,
  data: { utilization: 0 }
}

it.each(['center', 'source-to-target', 'target-to-source'] as const)(
  'does not paint an underflowed %s fill',
  (fillDirection) => {
    const snapshot: RenderSnapshot<unknown, { utilization: number }> = {
      viewport: createViewport(),
      theme: DEFAULT_RENDER_THEME,
      interaction: DEFAULT_INTERACTION_RENDER_STATE,
      nodes: [],
      edges: [edge],
      labels: []
    }
    const visual = createWaterpipeEdgeVisual<unknown, { utilization: number }>({
      utilization: 'utilization',
      fillDirection
    })(edge, snapshot)!
    for (const [utilization, count] of [
      [0, 2],
      [Number.MIN_VALUE, 2],
      [1, 3],
      [100, 3]
    ]) {
      const strokes: number[] = []
      const context = {
        lineWidth: 0,
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {
          strokes.push(this.lineWidth)
        }
      } as unknown as CanvasRenderingContext2D
      const state = {
        edge: { ...edge, data: { utilization } },
        snapshot,
        geometry,
        invalidate() {}
      }
      visual.draw(context, state)
      expect(strokes).toHaveLength(count)
      expect(
        strokes.every((width) => Number.isFinite(width) && width > 0)
      ).toBe(true)
      expect(visual.svg!(state)).toHaveLength(count)
    }
  }
)

it.each([
  [
    'source-to-target',
    [
      ['M', 20, 25],
      ['L', 40, 25],
      ['L', 40, 35]
    ]
  ],
  [
    'target-to-source',
    [
      ['M', 40, 65],
      ['L', 40, 35]
    ]
  ]
] as const)(
  'shares %s fill geometry and colors between Canvas and SVG',
  (fillDirection, commands) => {
    const used = { ...edge, data: { utilization: 50 } }
    const path: EdgePathGeometry = {
      kind: 'polyline',
      source: { x: 20, y: 25 },
      target: { x: 40, y: 65 },
      label: { x: 40, y: 35 },
      arrowFrom: { x: 40, y: 25 },
      points: [
        { x: 20, y: 25 },
        { x: 40, y: 25 },
        { x: 40, y: 65 }
      ]
    }
    const snapshot: RenderSnapshot<unknown, { utilization: number }> = {
      viewport: createViewport({ zoom: 2 }),
      theme: DEFAULT_RENDER_THEME,
      interaction: DEFAULT_INTERACTION_RENDER_STATE,
      nodes: [],
      edges: [used],
      labels: []
    }
    const visual = createWaterpipeEdgeVisual<unknown, { utilization: number }>({
      utilization: 'utilization',
      getWidth: () => 20,
      widthUnit: 'world',
      trackColor: (_entry, value) => (value === null ? '#808080' : '#0d2638'),
      fillColor: '#ed1010',
      fillDirection
    })(used, snapshot)!
    const state = { edge: used, snapshot, geometry: path, invalidate() {} }
    let points: (string | number)[][] = []
    const strokes: unknown[] = []
    const context = {
      lineWidth: 0,
      strokeStyle: used.style.stroke,
      beginPath() {
        points = []
      },
      moveTo(x: number, y: number) {
        points.push(['M', x, y])
      },
      lineTo(x: number, y: number) {
        points.push(['L', x, y])
      },
      stroke() {
        strokes.push({
          commands: points,
          stroke: this.strokeStyle,
          strokeWidth: this.lineWidth
        })
      }
    }
    visual.draw(context as unknown as CanvasRenderingContext2D, state)
    expect(strokes.at(-1)).toEqual({
      commands,
      stroke: '#ed1010',
      strokeWidth: 40 * 0.76
    })
    const svg = visual.svg!(state)
    expect(svg).toHaveLength(3)
    expect(svg.at(-1)).toMatchObject(strokes.at(-1) as object)
    expect(
      visual.svg!({ ...state, edge: { ...used, data: undefined } })
    ).toHaveLength(2)
    expect(
      visual.svg!({ ...state, edge: { ...used, data: undefined } }).at(-1)
    ).toMatchObject({ stroke: '#808080' })
    expect(visual.svg!({ ...state, edge }).at(-1)).toMatchObject({
      stroke: '#0d2638'
    })
  }
)

it.each([
  [undefined, 0.5, 20],
  [undefined, 2, 20],
  ['world', 0.5, 10],
  ['world', 2, 40]
] as const)(
  'resolves %s at zoom %s to a %s px per-edge envelope',
  (widthUnit, zoom, width) => {
    const snapshot: RenderSnapshot<unknown, { utilization: number }> = {
      viewport: createViewport({ zoom }),
      theme: DEFAULT_RENDER_THEME,
      interaction: DEFAULT_INTERACTION_RENDER_STATE,
      nodes: [],
      edges: [edge],
      labels: []
    }
    const visual = createWaterpipeEdgeVisual<unknown, { utilization: number }>({
      utilization: 'utilization',
      widthUnit,
      getWidth: () => 20
    })(edge, snapshot)!
    const strokes: number[] = []
    const context = {
      lineWidth: 0,
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {
        strokes.push(this.lineWidth)
      }
    } as unknown as CanvasRenderingContext2D
    const state = { edge, geometry, snapshot, invalidate() {} }
    visual.draw(context, state)
    expect(strokes).toEqual([width, width * 0.76])
    expect(visual.bounds(state)).toEqual({
      minX: 20 - width / 2 - 1,
      minY: 25 - width / 2 - 1,
      maxX: 140 + width / 2 + 1,
      maxY: 25 + width / 2 + 1
    })
    expect(visual.hitTest({ x: 80, y: 25 + width / 2 }, state)).toBe(true)
    expect(visual.hitTest({ x: 80, y: 25 + width / 2 + 0.1 }, state)).toBe(
      false
    )
    expect(visual.hitTest({ x: 20 - width / 2, y: 25 }, state)).toBe(true)
  }
)
