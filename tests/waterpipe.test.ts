import { expect, it, vi } from 'vitest'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type EdgePathGeometry,
  type RenderEdge
} from '@graphspotlight/renderer'
import { waterpipe } from '../examples/vanilla/waterpipe/src/waterpipe.js'

it.each([
  [0, [14, 11]],
  [72, [14, 11, 11 * 0.72]],
  [100, [14, 11, 11]]
])(
  'at %i%% keeps the capacity path and encodes used width',
  (utilization, widths) => {
    const strokeWidths: number[] = []
    const context = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      quadraticCurveTo: vi.fn(),
      fill: vi.fn(),
      stroke() {
        strokeWidths.push(this.lineWidth)
      },
      lineWidth: 0
    }
    const geometry: EdgePathGeometry = {
      kind: 'quadratic',
      source: { x: 0, y: 0 },
      control: { x: 280, y: -180 },
      target: { x: 310, y: 65 },
      arrowFrom: { x: 280, y: -180 },
      label: { x: 217.5, y: -73.75 }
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
      data: { utilization }
    }
    waterpipe.draw(context as unknown as CanvasRenderingContext2D, {
      edge,
      geometry,
      invalidate: vi.fn(),
      snapshot: {
        viewport: createViewport({ width: 400, height: 300 }),
        theme: DEFAULT_RENDER_THEME,
        interaction: DEFAULT_INTERACTION_RENDER_STATE,
        nodes: [],
        edges: [edge],
        labels: []
      }
    })

    expect(context.quadraticCurveTo).toHaveBeenCalledTimes(1)
    expect(context.quadraticCurveTo).toHaveBeenCalledWith(280, -180, 310, 65)
    expect(strokeWidths.slice(0, -1)).toEqual(widths)
    expect(context.fill).toHaveBeenCalledOnce()
    expect(context.moveTo).toHaveBeenLastCalledWith(310, 65)
  }
)
