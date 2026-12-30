import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  DEFAULT_RENDER_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  freezeRenderSnapshot,
  resolveEdgeDash,
  resolveEdgeMarkerGeometries,
  edgeMarkerContains,
  resolveEdgeGeometries,
  resolveEdgeStyle,
  resolveRenderTheme,
  placeRenderLabels,
  type EdgePathGeometry,
  type RenderEdge,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  markerTriangles,
  normalizeStrokeDash,
  normalizeEdgeMarker,
  strokedEdgeGeometry
} from '@graphspotlight/renderer/internal'
import { createSpatialScene } from '../packages/renderer/src/spatial-scene.js'

const line: EdgePathGeometry = {
  kind: 'line',
  source: { x: 0, y: 0 },
  target: { x: 100, y: 0 },
  arrowFrom: { x: 0, y: 0 },
  label: { x: 50, y: 0 }
}
function edge(
  style: Partial<RenderEdge['style']> = {},
  directed = true
): RenderEdge {
  return {
    id: 'e',
    key: 'e',
    sourceId: 'a',
    sourceKey: 'a',
    targetId: 'b',
    targetKey: 'b',
    sourcePoint: { x: 0, y: 0 },
    targetPoint: { x: 100, y: 0 },
    attributes: {},
    directed,
    style: { ...DEFAULT_RENDER_THEME.edge, ...style }
  }
}
function harness() {
  let frame!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -100, y: 0 } },
        { id: 'b', position: { x: 100, y: 0 } }
      ],
      edges: [{ id: 'e', source: 'a', target: 'b' }]
    },
    viewport: createViewport({ width: 600, height: 400 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(value) {
        frame = value
      }
    }
  })
  engine.render()
  return { engine, frame: () => frame }
}

describe('arrowheads at both ends', () => {
  const both = { arrow: { end: false, both: true, size: 9 } }
  const ends = (item: RenderEdge) =>
    resolveEdgeMarkerGeometries(item, line).map(({ endpoint, shape, tip }) => [
      endpoint,
      shape,
      tip.x
    ])

  it('show with and without a direction', () => {
    const expected = [
      ['start', 'triangle', 0],
      ['end', 'triangle', 100]
    ]
    expect(ends(edge(both))).toEqual(expected)
    expect(ends(edge(both, false))).toEqual(expected)
    expect(ends(edge({ ...both, strokeWidth: 0 }))).toEqual([])
    expect(resolveEdgeMarkerGeometries(edge(both), line, false)).toEqual([])
  })

  it('look like an own marker at the end', () => {
    const endMarker = { shape: 'diamond', size: 8 } as const
    const startMarker = { shape: 'none', size: 0 } as const
    expect(ends(edge({ ...both, endMarker }))).toEqual([
      ['start', 'diamond', 0],
      ['end', 'diamond', 100]
    ])
    expect(ends(edge({ ...both, startMarker }))).toEqual([
      ['end', 'triangle', 100]
    ])
  })

  it('come from the style of an edge', () => {
    const { arrow } = resolveEdgeStyle({
      id: 'e',
      attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { arrow: { both: true } } }
    })
    expect(arrow).toEqual({ ...DEFAULT_RENDER_THEME.edge.arrow, both: true })
  })
})

describe('bounded numeric dashes and marker styling', () => {
  it('copies/freeze patterns and normalizes odd-pattern phase identically', () => {
    const input = [12, 6, 2]
    const theme = resolveRenderTheme({
      edge: {
        strokeDash: input,
        strokeDashOffset: -3,
        startMarker: { shape: 'circle', size: 12 }
      }
    })
    input[0] = 100
    expect(theme.edge.strokeDash).toEqual([12, 6, 2])
    expect(Object.isFrozen(theme.edge.strokeDash)).toBe(true)
    expect(resolveEdgeDash(theme.edge).offset).toBe(37)
    expect(
      resolveEdgeDash({ strokeDash: [0.25], strokeDashOffset: -0.25 }).offset
    ).toBe(0.25)
    expect(normalizeStrokeDash([])).toEqual([])
    expect(normalizeStrokeDash([0, 4])).toEqual([0, 4])
    expect(
      Number.isFinite(
        resolveEdgeDash({ strokeDash: [5e307, 5e307], strokeDashOffset: 9e307 })
          .offset
      )
    ).toBe(true)
  })
  it.each([
    [0, 0],
    [0.1, 0.1],
    [-1, 2],
    [NaN],
    [Infinity],
    Array(33).fill(1),
    [Number.MAX_VALUE, Number.MAX_VALUE]
  ])('rejects invalid dash pattern %#', (pattern) => {
    expect(() => normalizeStrokeDash(pattern)).toThrow(RangeError)
  })
  it('rejects invalid new dimensions while retaining partial marker precedence', () => {
    expect(() =>
      resolveEdgeStyle({
        id: 'e',
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { strokeDash: null } }
      })
    ).toThrow(RangeError)
    expect(() =>
      resolveEdgeStyle({
        id: 'e',
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { endMarker: null } }
      })
    ).toThrow(TypeError)
    expect(() => normalizeEdgeMarker({ size: 4097 })).toThrow(RangeError)
    expect(() => normalizeEdgeMarker({ size: -1 })).toThrow(RangeError)
    expect(() =>
      resolveRenderTheme({ edge: { strokeDashOffset: Infinity } })
    ).toThrow(RangeError)
    const theme = resolveRenderTheme({
      edge: { endMarker: { shape: 'circle', size: 14 } }
    })
    const style = resolveEdgeStyle({
      id: 'e',
      theme,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          endMarker: { size: 22 },
          strokeDash: [8, 4]
        }
      },
      style: { endMarker: { shape: 'diamond' } }
    })
    expect(style.endMarker).toEqual({ shape: 'diamond', size: 22 })
    expect(style.strokeDash).toEqual([8, 4])
    expect(Object.isFrozen(style.endMarker)).toBe(true)
  })
  it('defensively freezes new nested fields even in a previously frozen outer style', () => {
    const { engine, frame } = harness()
    const dash = [8, 4],
      marker = { shape: 'circle' as const, size: 20 }
    const input = frame()
    const result = freezeRenderSnapshot({
      ...input,
      edges: [
        Object.freeze({
          ...input.edges[0],
          style: Object.freeze({
            ...input.edges[0].style,
            strokeDash: dash,
            startMarker: marker
          })
        })
      ]
    })
    dash[0] = 99
    marker.size = 50
    expect(result.edges[0].style.strokeDash).toEqual([8, 4])
    expect(result.edges[0].style.startMarker?.size).toBe(20)
    expect(Object.isFrozen(result.edges[0].style.startMarker)).toBe(true)
    expect(Object.isFrozen(marker)).toBe(false)
    engine.destroy()
  })
  it('retains layout geometry for paint-only patterns and equal copied markers', () => {
    const { engine } = harness()
    engine.setStyleRules({
      edges: [
        {
          id: 'edge',
          appearance: {
            edge: {
              strokeDash: [8, 4],
              endMarker: { shape: 'circle', size: 12 }
            }
          }
        }
      ]
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    const geometry = engine.getLayoutGeometry(),
      source = engine.snapshot()
    engine.setStyleRules({
      edges: [
        {
          id: 'edge',
          appearance: {
            edge: {
              stroke: '#f00',
              strokeDash: [4, 8],
              strokeDashOffset: 2,
              endMarker: { shape: 'circle', size: 12 }
            }
          }
        }
      ]
    })
    expect(engine.getLayoutGeometry()).toBe(geometry)
    engine.setStyleRules({
      edges: [
        {
          id: 'edge',
          appearance: { edge: { endMarker: { shape: 'circle', size: 20 } } }
        }
      ]
    })
    expect(engine.getLayoutGeometry()).toBeNull()
    expect(engine.snapshot()).toEqual(source)
    engine.destroy()
  })
  it('rejects malformed style rules before publishing a replacement', () => {
    const { engine } = harness()
    const before = engine.getStyleRules()
    for (const appearance of [
      { strokeDash: [0, 0] },
      { strokeDashOffset: NaN },
      { startMarker: { size: 5000 } }
    ]) {
      expect(() =>
        engine.setStyleRules({
          edges: [{ id: 'invalid', appearance: { edge: appearance } }]
        })
      ).toThrow()
      expect(engine.getStyleRules()).toBe(before)
    }
    engine.destroy()
  })
})

describe('drawn markers', () => {
  const drawn = (
    marker: Parameters<typeof normalizeEdgeMarker>[0],
    strokeWidth = 1.5
  ) => {
    const [result] = resolveEdgeMarkerGeometries(
      edge({ strokeWidth, endMarker: normalizeEdgeMarker(marker) }),
      line
    )
    if (result.kind !== 'path') throw new Error(`Not drawn: ${result.kind}`)
    return result
  }

  it('gives every shape a size that shows it', () => {
    expect(normalizeEdgeMarker({ shape: 'triangle' }).size).toBe(8)
    expect(normalizeEdgeMarker({ shape: 'open-arrow' }).size).toBe(10)
    expect(normalizeEdgeMarker({ hollow: true }).size).toBe(12)
    expect(normalizeEdgeMarker({ shape: 'crow-many' }).size).toBe(16)
    expect(normalizeEdgeMarker({ shape: 'crow-many', size: 9 }).size).toBe(9)
  })

  it('keeps a plain solid shape as it was', () => {
    expect(normalizeEdgeMarker({ shape: 'diamond', hollow: false })).toEqual({
      shape: 'diamond',
      size: 8
    })
    const solid = edge({
      endMarker: normalizeEdgeMarker({ shape: 'diamond' })
    })
    expect(resolveEdgeMarkerGeometries(solid, line)[0].kind).toBe('polygon')
  })

  it('stays inside the size and ends the line at the outline', () => {
    for (const shape of ['triangle', 'diamond', 'circle'] as const) {
      const marker = drawn({ shape, hollow: true, size: 20 }, 2)
      const xs = marker.lines[0].points.map(({ x }) => x)
      // The outline is one pixel to each side of these points.
      expect(Math.max(...xs), shape).toBeLessThan(100)
      expect(Math.min(...xs), shape).toBeGreaterThan(80)
      const stroke = strokedEdgeGeometry(line, [marker], 2)
      const end = (stroke as Extract<typeof stroke, { kind: 'line' }>).target.x
      // With its round end, the line reaches into the outline, not beyond.
      expect(end + 1, shape).toBeGreaterThan(Math.min(...xs) - 1)
      expect(end + 1, shape).toBeLessThan(Math.min(...xs) + 1)
    }
  })

  it("runs through a crow's foot and stops at its ring", () => {
    const endOf = (shape: 'crow-many' | 'crow-zero-or-many') => {
      const stroke = strokedEdgeGeometry(line, [drawn({ shape })], 1.5)
      return (stroke as Extract<typeof stroke, { kind: 'line' }>).target.x
    }
    expect(endOf('crow-many')).toBe(100)
    expect(endOf('crow-zero-or-many')).toBeCloseTo(83.75)
    expect(drawn({ shape: 'crow-zero-or-many' }).lines).toHaveLength(3)
  })

  it('draws corners of its own around the end of the edge', () => {
    const points = [
      [0, 0],
      [1, 0.5],
      [0.5, 0],
      [1, -0.5]
    ] as const
    const marker = drawn({ points, size: 20 })
    expect(marker).toMatchObject({ shape: 'custom', filled: true, depth: 10 })
    expect(marker.lines[0].points).toEqual([
      { x: 100, y: 0 },
      { x: 80, y: 10 },
      { x: 90, y: 0 },
      { x: 80, y: -10 }
    ])
    // The notch is not part of the shape.
    expect(edgeMarkerContains(marker, { x: 93, y: 1 })).toBe(true)
    expect(edgeMarkerContains(marker, { x: 82, y: 0 })).toBe(false)
    expect(
      edgeMarkerContains(drawn({ points, size: 20, hollow: true }), {
        x: 82,
        y: 0
      })
    ).toBe(true)
  })

  it('covers a shape with triangles that do not overlap', () => {
    const area = (corners: readonly number[]) => {
      let sum = 0
      for (let at = 0; at < corners.length; at += 6) {
        const [ax, ay, bx, by, cx, cy] = corners.slice(at, at + 6)
        sum += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2
      }
      return sum
    }
    const notched = [
      [0, 0],
      [1, 0.5],
      [0.5, 0],
      [1, -0.5]
    ] as const
    expect(
      area(markerTriangles(drawn({ points: notched, size: 20 })))
    ).toBeCloseTo(100)
    // The other way round, and with a corner on a side.
    const back = [...notched].reverse()
    expect(
      area(markerTriangles(drawn({ points: back, size: 20 })))
    ).toBeCloseTo(100)
    // A frame of two pixels: 20 x 20 without 16 x 16.
    const square = [
      [0, 0.5],
      [1, 0.5],
      [1, 0],
      [1, -0.5],
      [0, -0.5]
    ] as const
    expect(
      area(
        markerTriangles(drawn({ points: square, size: 20, hollow: true }, 2))
      )
    ).toBeCloseTo(400 - 256)
  })

  it('says what is wrong with a shape', () => {
    expect(() => normalizeEdgeMarker({ shape: 'custom' })).toThrow(
      'needs points'
    )
    for (const points of [
      [
        [0, 0],
        [1, 1]
      ],
      [
        [0, 0],
        [1, 1],
        [Number.NaN, 0]
      ],
      [
        [0, 0],
        [1, 1],
        [0, 9]
      ],
      'M0 0'
    ])
      expect(() => normalizeEdgeMarker({ points } as never)).toThrow(
        '3 to 64 pairs of numbers'
      )
    expect(() => normalizeEdgeMarker({ shape: 'crow' } as never)).toThrow(
      'crow-zero-or-many'
    )
    expect(() => normalizeEdgeMarker({ hollow: 1 } as never)).toThrow('hollow')
  })
})

describe('shared endpoint marker geometry', () => {
  it('keeps explicit marker-only footprints as measured label obstacles', () => {
    const { engine, frame } = harness()
    const input = frame()
    const snapshot = {
      ...input,
      edges: [
        {
          ...input.edges[0],
          style: {
            ...input.edges[0].style,
            strokeWidth: 0,
            startMarker: { shape: 'circle' as const, size: 80 },
            endMarker: { shape: 'none' as const, size: 8 }
          }
        }
      ],
      labels: [
        {
          id: 'measured',
          ownerType: 'edge' as const,
          ownerId: 'e',
          ownerKey: 'e',
          text: 'Measured',
          position: { x: 0, y: 0 },
          layoutCenter: { x: -48, y: 0 },
          style: DEFAULT_RENDER_THEME.label
        }
      ]
    }
    const measure = () => ({ width: 20, height: 10 })
    expect(
      placeRenderLabels(snapshot, measure, { maxPlacementMs: 1000 })
        .placements[0].status
    ).toBe('conflict')
    expect(
      placeRenderLabels(
        {
          ...snapshot,
          displayDetail: {
            mode: 'off',
            nodeLabels: 'all',
            edgeLabels: 'all',
            arrows: false
          }
        },
        measure,
        { maxPlacementMs: 1000 }
      ).placements[0].status
    ).toBe('placed')
    engine.destroy()
  })
  it('preserves legacy triangles and lets explicit none/detail suppression win', () => {
    const original = edge()
    const marker = resolveEdgeMarkerGeometries(original, line)[0]
    expect(marker.kind).toBe('polygon')
    if (marker.kind === 'polygon')
      expect(marker.points[1].x).toBeCloseTo(
        100 - Math.cos(Math.PI / 7) * original.style.arrow.size
      )
    expect(
      resolveEdgeMarkerGeometries(
        edge({ endMarker: { shape: 'none', size: 8 } }),
        line
      )
    ).toEqual([])
    expect(resolveEdgeMarkerGeometries(edge(), line, false)).toEqual([])
    expect(resolveEdgeMarkerGeometries(edge({ strokeWidth: 0 }), line)).toEqual(
      []
    )
    expect(resolveEdgeMarkerGeometries(edge({}, false), line)).toEqual([])
    expect(resolveEdgeMarkerGeometries(edge({ opacity: 0 }), line)).toEqual([])
  })
  it('supports explicit start/end shapes on undirected and zero-width edges', () => {
    const result = resolveEdgeMarkerGeometries(
      edge(
        {
          strokeWidth: 0,
          startMarker: { shape: 'circle', size: 20 },
          endMarker: { shape: 'diamond', size: 20 }
        },
        false
      ),
      line
    )
    expect(result.map((item) => item.endpoint)).toEqual(['start', 'end'])
    expect(result[0]).toMatchObject({
      kind: 'circle',
      center: { x: 10, y: 0 },
      radius: 10
    })
    expect(result[1]).toMatchObject({
      kind: 'polygon',
      points: [
        { x: 100, y: 0 },
        { x: 90, y: 10 },
        { x: 80, y: 0 },
        { x: 90, y: -10 }
      ]
    })
    expect(edgeMarkerContains(result[0], { x: 10, y: 8 })).toBe(true)
    expect(edgeMarkerContains(result[1], { x: 90, y: 9 })).toBe(true)
    expect(edgeMarkerContains(result[1], { x: 80, y: 9 })).toBe(false)
    expect(Object.isFrozen(result[1].bounds)).toBe(true)
    expect(Object.isFrozen(result)).toBe(true)
  })
  it('finds nonzero endpoint directions across repeated polyline points without mutation', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 20 },
      { x: 100, y: 20 },
      { x: 100, y: 20 }
    ]
    const geometry: EdgePathGeometry = {
      kind: 'polyline',
      points,
      source: points[0],
      target: points.at(-1)!,
      arrowFrom: points[2],
      label: { x: 50, y: 20 }
    }
    const before = JSON.stringify(geometry)
    const result = resolveEdgeMarkerGeometries(
      edge({
        startMarker: { shape: 'bar', size: 20 },
        endMarker: { shape: 'bar', size: 20 }
      }),
      geometry
    )
    expect(result[0].bounds.maxX - result[0].bounds.minX).toBeGreaterThan(20)
    expect(result[1].bounds.maxY - result[1].bounds.minY).toBeGreaterThan(20)
    expect(JSON.stringify(geometry)).toBe(before)
  })
  it('handles zero derivatives, coincident segments and loop endpoint tangents finitely', () => {
    const configured = edge({
      startMarker: { shape: 'triangle', size: 16 },
      endMarker: { shape: 'triangle', size: 16 }
    })
    const quadratic: EdgePathGeometry = {
      kind: 'quadratic',
      source: { x: 0, y: 0 },
      control: { x: 0, y: 0 },
      target: { x: 100, y: 100 },
      arrowFrom: { x: 0, y: 0 },
      label: { x: 50, y: 50 }
    }
    expect(resolveEdgeMarkerGeometries(configured, quadratic)).toHaveLength(2)
    expect(
      resolveEdgeMarkerGeometries(configured, { ...line, target: line.source })
    ).toEqual([])
    const loop: EdgePathGeometry = {
      kind: 'loop',
      center: { x: 0, y: 0 },
      radius: 20,
      startAngle: 0,
      endAngle: Math.PI / 2,
      counterclockwise: false,
      target: { x: 0, y: 20 },
      arrowFrom: { x: 1, y: 20 },
      label: { x: 0, y: -20 }
    }
    const result = resolveEdgeMarkerGeometries(configured, loop)
    expect(result).toHaveLength(2)
    expect(result[0].tip).toEqual({ x: 20, y: 0 })
    expect(result[0].bounds.maxY).toBeGreaterThan(0)
    expect(result[1].bounds.maxX).toBeGreaterThan(0)
    expect(
      result.every((item) => Object.values(item.bounds).every(Number.isFinite))
    ).toBe(true)
  })
  it('keeps finite legacy sizes above the new cap and reports unrepresentable geometry', () => {
    const finiteHuge = resolveEdgeMarkerGeometries(
      edge({ arrow: { end: true, size: 1e300 } }),
      line
    )[0]
    expect(edgeMarkerContains(finiteHuge, { x: -1e299, y: 0 })).toBe(true)
    expect(
      resolveEdgeMarkerGeometries(
        edge({ arrow: { end: true, size: 8192 } }),
        line
      )
    ).toHaveLength(1)
    const huge: EdgePathGeometry = {
      ...line,
      source: { x: Number.MAX_VALUE, y: 0 },
      target: { x: Number.MAX_VALUE / 2, y: 0 },
      arrowFrom: { x: Number.MAX_VALUE, y: 0 }
    }
    expect(() =>
      resolveEdgeMarkerGeometries(
        edge({ arrow: { end: true, size: Number.MAX_VALUE } }),
        huge
      )
    ).toThrow('cannot be represented finitely')
  })
  it('uses measured rectangle clipping while keeping marker size independent of zoom', () => {
    const { engine, frame } = harness()
    const input = frame()
    const snapshot = {
      ...input,
      nodes: input.nodes.map((node) => ({
        ...node,
        boundary: 'rectangle' as const,
        size: { width: 100, height: 20 }
      })),
      edges: [
        {
          ...input.edges[0],
          style: {
            ...input.edges[0].style,
            startMarker: { shape: 'circle' as const, size: 20 },
            endMarker: { shape: 'circle' as const, size: 20 }
          }
        }
      ]
    }
    const a = resolveEdgeMarkerGeometries(
      snapshot.edges[0],
      resolveEdgeGeometries(snapshot).get('e')!
    )
    const zoomed = { ...snapshot, viewport: { ...snapshot.viewport, zoom: 2 } }
    const b = resolveEdgeMarkerGeometries(
      zoomed.edges[0],
      resolveEdgeGeometries(zoomed).get('e')!
    )
    expect(a.map((item) => item.tip.x)).toEqual([250, 350])
    expect(b.map((item) => item.tip.x)).toEqual([200, 400])
    expect(a[0].bounds.maxY - a[0].bounds.minY).toBe(20)
    expect(b[0].bounds.maxY - b[0].bounds.minY).toBe(20)
    engine.destroy()
  })
  it('includes visible marker wings in culling and indexed candidates beyond the path', () => {
    const { engine, frame } = harness()
    const input = frame()
    const snapshot = freezeRenderSnapshot({
      ...input,
      nodes: [],
      edges: [
        {
          ...input.edges[0],
          sourcePoint: { x: -320, y: 0 },
          targetPoint: { x: -320, y: 50 },
          style: {
            ...input.edges[0].style,
            startMarker: { shape: 'bar', size: 80 },
            endMarker: { shape: 'none', size: 8 }
          }
        }
      ]
    })
    const scene = createSpatialScene(snapshot)
    expect(scene.edgeBounds.at(0).maxX).toBeGreaterThanOrEqual(20)
    expect(scene.edges.query({ x: 10, y: 200 })).toEqual([0])
    expect(scene.edgeMarkers.get('e')).toHaveLength(1)
    engine.destroy()
  })
})
