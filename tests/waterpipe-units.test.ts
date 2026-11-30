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
