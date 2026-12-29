import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  DEFAULT_RENDER_THEME,
  GRAPHORA_DARK_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  renderColorScheme,
  resolveEdgeGeometries,
  resolveEdgeMarkerGeometries,
  type RenderColorScheme,
  type BuiltInEdgeShape,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  HALO_OPACITY,
  strokedEdgeGeometry,
  trimsEdgeStroke
} from '@graphspotlight/renderer/internal'

function edgeWithArrow(strokeWidth: number, shape: BuiltInEdgeShape = 'line') {
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -60, y: 0 } },
        { id: 'b', position: { x: 60, y: 0 } }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          directed: true,
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { shape, strokeWidth } }
        }
      ]
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (next) => {
        snapshot = next
      },
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  const edge = snapshot!.edges[0]!
  const geometry = resolveEdgeGeometries(snapshot!).get(edge.key)!
  const markers = resolveEdgeMarkerGeometries(edge, geometry)
  return { geometry, markers }
}

describe('renderer line ends', () => {
  it('stops a wide line inside its arrow', () => {
    const { geometry, markers } = edgeWithArrow(3)
    const line = strokedEdgeGeometry(geometry, markers, 3)
    expect(trimsEdgeStroke(3, markers[0]!)).toBe(true)
    expect(geometry.target.x - line.target.x).toBeCloseTo(3.6)
    expect(line.target.y).toBe(geometry.target.y)
  })

  it.each<BuiltInEdgeShape>(['curve', 'curve-horizontal'])(
    'stops a wide %s inside its arrow',
    (shape) => {
      const { geometry, markers } = edgeWithArrow(3, shape)
      const { target } = strokedEdgeGeometry(geometry, markers, 3)
      expect(
        Math.hypot(target.x - geometry.target.x, target.y - geometry.target.y)
      ).toBeCloseTo(3.6, 1)
    }
  )

  it.each([1.25, 30])(
    'leaves a line alone that is thin or wider than its arrow (%s)',
    (width) => {
      const { geometry, markers } = edgeWithArrow(width)
      expect(trimsEdgeStroke(width, markers[0]!)).toBe(false)
      expect(strokedEdgeGeometry(geometry, markers, width)).toBe(geometry)
    }
  )

  it.each([1.25, 3])(
    'ends a see-through line (%s) below its arrow, so the tones do not add up',
    (width) => {
      const { geometry, markers } = edgeWithArrow(width)
      const { target } = strokedEdgeGeometry(geometry, markers, width, 1, 0.5)
      const depth = geometry.target.x - markers[0]!.bounds.minX
      expect(geometry.target.x - target.x).toBeCloseTo(depth + width / 2 - 0.5)
      // Zoomed-out edges are drawn on a scaled canvas.
      expect(
        geometry.target.x -
          strokedEdgeGeometry(geometry, markers, width, 2, 0.5).target.x
      ).toBeCloseTo((depth + width / 2 - 0.5) / 2)
    }
  )

  it('names the color scheme that the built-in interaction colors follow', () => {
    const schemes: RenderColorScheme[] = [
      renderColorScheme(DEFAULT_RENDER_THEME),
      renderColorScheme(GRAPHORA_DARK_THEME)
    ]
    expect(schemes).toEqual(['light', 'dark'])
  })

  it('paints a glow with a fixed, low opacity', () => {
    expect(HALO_OPACITY).toBe(0.24)
  })
})
