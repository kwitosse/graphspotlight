import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_EDGE_SHAPES,
  BUILT_IN_NODE_SHAPES,
  CanvasGraphRenderer,
  DEFAULT_RENDER_THEME,
  DEFAULT_INTERACTION_RENDER_STATE,
  createViewport,
  resolveRenderTheme,
  resolveNodeStyle,
  resolveEdgeStyle,
  resolveInteractionStyles,
  resolveEdgeGeometries,
  isBuiltInNodeShape,
  isBuiltInEdgeShape,
  type BuiltInEdgeShape,
  type BuiltInNodeShape,
  type RenderNode,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  nodeContains,
  nodeBoundary,
  nodeStrokeReach,
  traceNodeShape
} from '../packages/renderer/src/node-shapes.js'
import { visibleNodeAnchor } from '../packages/renderer/src/item-anchor.js'

function node(shape: BuiltInNodeShape, id = 'a', x = 0): RenderNode {
  return {
    id,
    key: id,
    position: { x, y: 0 },
    radius: 20,
    size: { width: 40, height: 40 },
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, shape, maxSize: 0 }
  }
}
function snapshot(
  shape: BuiltInNodeShape,
  edgeShape: BuiltInEdgeShape = 'line',
  loop = false
): RenderSnapshot {
  const a = node(shape),
    b = node(shape, 'b', 160)
  return {
    viewport: createViewport({ width: 400, height: 400, zoom: 2 }),
    nodes: [a, b],
    edges: [
      {
        id: 'e',
        key: 'e',
        sourceId: 'a',
        sourceKey: 'a',
        targetId: loop ? 'a' : 'b',
        targetKey: loop ? 'a' : 'b',
        sourcePoint: a.position,
        targetPoint: loop ? a.position : b.position,
        attributes: {},
        directed: true,
        style: {
          ...DEFAULT_RENDER_THEME.edge,
          shape: edgeShape,
          curved: edgeShape === 'curve'
        }
      }
    ],
    labels: [],
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE
  }
}

describe('built-in shape registry', () => {
  it('validates untyped inputs and falls back without losing appearance', () => {
    expect(isBuiltInNodeShape('star')).toBe(false)
    expect(isBuiltInEdgeShape('curve')).toBe(true)
    const style = resolveNodeStyle({
      id: 'a',
      attributes: { 'graphora:style': { shape: 'star', fill: 'red' } }
    })
    expect(style).toMatchObject({ shape: 'circle', fill: 'red' })
  })
  it('resolves theme, attribute, explicit style and preserves shape through overlays', () => {
    const theme = resolveRenderTheme({ node: { shape: 'square' } })
    expect(resolveNodeStyle({ id: 'a', theme }).shape).toBe('square')
    expect(
      resolveNodeStyle({
        id: 'a',
        theme,
        attributes: { 'graphora:style': { shape: 'diamond' } }
      }).shape
    ).toBe('diamond')
    expect(
      resolveNodeStyle({
        id: 'a',
        theme,
        style: { shape: 'rounded-rect' },
        interaction: {
          ...DEFAULT_INTERACTION_RENDER_STATE,
          selectedNodeIds: ['a']
        },
        interactionStyles: resolveInteractionStyles({
          selection: { node: { shape: 'diamond', fill: 'red' } }
        })
      })
    ).toMatchObject({ shape: 'rounded-rect', fill: 'red' })
  })
  it('supports edge shape names and preserves the legacy curved override', () => {
    expect(
      resolveEdgeStyle({
        id: 'e',
        theme: resolveRenderTheme({ edge: { shape: 'curve' } }),
        style: { curved: false }
      })
    ).toMatchObject({ shape: 'line', curved: false })
    expect(
      resolveEdgeStyle({ id: 'e', style: { shape: 'line', curved: true } })
    ).toMatchObject({ shape: 'line', curved: false })
    expect(
      resolveEdgeStyle({
        id: 'e',
        attributes: { 'graphora:style': { shape: 'unknown' } }
      })
    ).toMatchObject({ shape: 'line', curved: false })
  })
  it('distinguishes filled corners and supports rectangular rounded geometry', () => {
    expect(nodeContains(node('square'), { x: 18, y: 18 })).toBe(true)
    expect(nodeContains(node('circle'), { x: 18, y: 18 })).toBe(false)
    expect(nodeContains(node('diamond'), { x: 11, y: 11 })).toBe(false)
    expect(nodeContains(node('rounded-rect'), { x: 20, y: 20 })).toBe(false)
    expect(
      nodeContains(
        { ...node('rounded-rect'), size: { width: 80, height: 20 } },
        { x: 30, y: 0 }
      )
    ).toBe(true)
  })
  it.each(BUILT_IN_NODE_SHAPES)(
    'shares %s geometry for boundary and picking at zoom',
    (shape) => {
      const n = node(shape)
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 16) {
        const toward = { x: Math.cos(angle) * 100, y: Math.sin(angle) * 100 }
        const p = nodeBoundary(n, { x: 0, y: 0 }, toward, 1)
        expect(nodeContains(n, { x: p.x * 0.999, y: p.y * 0.999 })).toBe(true)
        expect(nodeContains(n, { x: p.x * 1.001, y: p.y * 1.001 })).toBe(false)
      }
      const renderer = new CanvasGraphRenderer()
      // Smaller nodes have a larger area for the pointer.
      for (const zoom of [0.5, 1, 2.5]) {
        const base = snapshot(shape)
        const s = {
          ...base,
          viewport: { ...base.viewport, zoom },
          edges: []
        }
        const boundary = nodeBoundary(
          n,
          { x: 200, y: 200 },
          { x: 300, y: 300 },
          zoom
        )
        const delta = {
          x: boundary.x - 200,
          y: boundary.y - 200
        }
        expect(
          renderer.pick(
            { x: 200 + delta.x * 0.999, y: 200 + delta.y * 0.999 },
            s
          ).type
        ).toBe('node')
        expect(
          renderer.pick(
            { x: 200 + delta.x * 1.001, y: 200 + delta.y * 1.001 },
            s
          ).type
        ).toBe('canvas')
      }
    }
  )
  it.each(BUILT_IN_NODE_SHAPES)(
    'clips line, curve and self-loop endpoints onto %s at every tested zoom',
    (shape) => {
      for (const zoom of [0.25, 1, 2.5]) {
        for (const [edgeShape, loop] of [
          ...BUILT_IN_EDGE_SHAPES.map(
            (candidate) => [candidate, false] as const
          ),
          ['line', true] as const
        ]) {
          const base = snapshot(shape, edgeShape, loop)
          const s = { ...base, viewport: { ...base.viewport, zoom } }
          const geometry = resolveEdgeGeometries(s).get('e')!
          expect(geometry.kind).toBe(
            loop
              ? 'loop'
              : edgeShape === 'curve'
                ? 'quadratic'
                : edgeShape === 'curve-horizontal'
                  ? 'polyline'
                  : 'line'
          )
          const start =
            geometry.kind === 'loop'
              ? {
                  x:
                    geometry.center.x +
                    Math.cos(geometry.startAngle) * geometry.radius,
                  y:
                    geometry.center.y +
                    Math.sin(geometry.startAngle) * geometry.radius
                }
              : geometry.source
          for (const [point, n] of [
            [start, s.nodes[0]!],
            [geometry.target, s.nodes[loop ? 0 : 1]!]
          ] as const) {
            const delta = {
              x: (point.x - 200) / zoom - n.position.x,
              y: (point.y - 200) / zoom
            }
            expect(
              nodeContains(n, { x: delta.x * 0.999, y: delta.y * 0.999 })
            ).toBe(true)
            expect(
              nodeContains(n, { x: delta.x * 1.001, y: delta.y * 1.001 })
            ).toBe(false)
          }
          expect(Number.isFinite(geometry.arrowFrom.x)).toBe(true)
        }
      }
    }
  )
  it('keeps round corners on a node with its own size', () => {
    const sized = (shape: BuiltInNodeShape) => ({
      ...node(shape),
      boundary: 'rectangle' as const,
      size: { width: 150, height: 56 }
    })
    const corner = { x: 74, y: 27 }
    expect(nodeContains(sized('rounded-rect'), corner)).toBe(false)
    expect(nodeContains(sized('rounded-rect'), { x: 74, y: 0 })).toBe(true)
    // Every other shape still fills the declared size.
    expect(nodeContains(sized('circle'), corner)).toBe(true)
    expect(nodeContains(sized('diamond'), corner)).toBe(true)
  })
  it('stretches the new shapes to a node with its own size', () => {
    for (const shape of BUILT_IN_NODE_SHAPES.slice(4)) {
      const sized = {
        ...node(shape),
        boundary: 'rectangle' as const,
        size: { width: 150, height: 56 }
      }
      expect(nodeContains(sized, { x: 74, y: -27 })).toBe(false)
      expect(nodeContains(sized, { x: 0, y: -27 })).toBe(true)
      expect(nodeContains(sized, { x: 0, y: 27 })).toBe(true)
      expect(nodeContains(sized, { x: 0, y: 29 })).toBe(false)
    }
  })
  it('reaches sharp corners with the stroke', () => {
    expect(nodeStrokeReach(node('hexagon'))).toBeCloseTo(1.1547, 3)
    expect(nodeStrokeReach(node('triangle'))).toBeCloseTo(2, 3)
    expect(nodeStrokeReach(node('circle'))).toBe(1)
  })
  it.each(BUILT_IN_NODE_SHAPES)('anchors the visible part of a %s', (shape) => {
    const view = createViewport({ width: 400, height: 400, zoom: 2 })
    const at = (x: number, y: number) =>
      visibleNodeAnchor({ ...node(shape), position: { x, y } }, view)
    const whole = at(0, 0)!.bounds!
    expect(whole.left).toBeLessThanOrEqual(161)
    expect(whole.right).toBeGreaterThanOrEqual(239)
    // Half of the body is cut off at the right edge.
    expect(at(100, 0)!.bounds!.right).toBe(400)
    expect(at(150, 0)).toBeNull()
  })
  it('clips non-square rounded rectangles and handles zero-area boundaries', () => {
    const rounded = {
      ...node('rounded-rect'),
      size: { width: 80, height: 20 }
    }
    for (const toward of [
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 }
    ]) {
      const boundary = nodeBoundary(rounded, { x: 0, y: 0 }, toward, 1)
      expect(
        nodeContains(rounded, {
          x: boundary.x * 0.999,
          y: boundary.y * 0.999
        })
      ).toBe(true)
      expect(
        nodeContains(rounded, {
          x: boundary.x * 1.001,
          y: boundary.y * 1.001
        })
      ).toBe(false)
    }

    const zero = { ...node('square'), radius: 0, size: { width: 0, height: 0 } }
    expect(nodeBoundary(zero, { x: 3, y: 4 }, { x: 30, y: 40 }, 2)).toEqual({
      x: 3,
      y: 4
    })
    expect(nodeContains(zero, { x: 0, y: 0 })).toBe(false)
  })
  it.each(BUILT_IN_NODE_SHAPES)(
    'traces finite %s paths without Canvas-specific extensions',
    (shape) => {
      let count = 0
      const record = (...values: number[]) => {
        count += 1
        expect(values.every(Number.isFinite)).toBe(true)
      }
      traceNodeShape(
        {
          moveTo: record,
          lineTo: record,
          arc: record,
          quadraticCurveTo: record,
          closePath: () => {
            count += 1
          }
        } as unknown as CanvasRenderingContext2D,
        node(shape),
        { x: 100, y: 100 },
        1.5
      )
      expect(count).toBeGreaterThan(0)
    }
  )
})
