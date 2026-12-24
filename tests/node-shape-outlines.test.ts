import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RENDER_THEME,
  NODE_SHAPE_OUTLINES,
  nodeBodyBoundary,
  nodeBodyExtent,
  paintedNodeShape,
  type BuiltInNodeShape,
  type RenderNode
} from '@graphspotlight/renderer'

const node = (shape: BuiltInNodeShape, sized = false): RenderNode => ({
  id: shape,
  key: shape,
  position: { x: 0, y: 0 },
  radius: 20,
  size: sized ? { width: 100, height: 40 } : { width: 40, height: 40 },
  ...(sized ? { boundary: 'rectangle' as const } : {}),
  attributes: {},
  needsLayout: false,
  style: { ...DEFAULT_RENDER_THEME.node, shape }
})

describe('node bodies for custom drawing', () => {
  it('keeps unsized polygons regular and stretches sized ones', () => {
    const { x, y } = nodeBodyExtent(node('hexagon'))
    expect(x).toBe(20)
    expect(y).toBeCloseTo(17.32)
    expect(nodeBodyExtent(node('hexagon', true))).toEqual({ x: 50, y: 20 })
  })

  it('names the shape that is drawn for a node with its own size', () => {
    expect(paintedNodeShape(node('circle'))).toBe('circle')
    expect(paintedNodeShape(node('circle', true))).toBe('square')
    expect(paintedNodeShape(node('pill', true))).toBe('pill')
  })

  it('ends an edge on the outline', () => {
    const triangle = node('triangle')
    const { y } = nodeBodyExtent(triangle)
    const center = triangle.position
    // Straight down lies the flat side, straight up the tip.
    const below = nodeBodyBoundary(triangle, center, { x: 0, y: 100 }, 1)
    expect(below.x).toBeCloseTo(0)
    expect(below.y).toBeCloseTo(y * NODE_SHAPE_OUTLINES.triangle[1]!.y)
    expect(
      nodeBodyBoundary(triangle, center, { x: 0, y: -100 }, 1).y
    ).toBeCloseTo(-y)
  })
})
