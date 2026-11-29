import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RENDER_THEME,
  DEFAULT_INTERACTION_RENDER_STATE,
  createViewport,
  resolveEdgeCrossings,
  normalizeEdgeCrossingOptions,
  traceEdgeCrossingDisplay,
  edgeCrossingContains,
  type EdgePathGeometry,
  type RenderEdge,
  type RenderSnapshot,
  type EdgeCrossingOptions
} from '@graphspotlight/renderer'
import { placeLabelsWithGeometry } from '../packages/renderer/src/label-placement.js'

function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): EdgePathGeometry {
  return {
    kind: 'line',
    source: { x: x1, y: y1 },
    target: { x: x2, y: y2 },
    arrowFrom: { x: x1, y: y1 },
    label: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
  }
}
function fixture(
  paths: readonly EdgePathGeometry[] = [
    line(50, 200, 350, 200),
    line(200, 50, 200, 350)
  ]
) {
  const edges: RenderEdge[] = paths.map((geometry, index) => ({
    id: index === 1 ? '' : `e${index}`,
    key: index === 1 ? '' : `e${index}`,
    sourceId: `s${index}`,
    sourceKey: `s${index}`,
    targetId: `t${index}`,
    targetKey: `t${index}`,
    sourcePoint:
      geometry.kind === 'loop' ? geometry.arrowFrom : geometry.source,
    targetPoint: geometry.target,
    directed: false,
    attributes: {},
    style: { ...DEFAULT_RENDER_THEME.edge, strokeWidth: 2 }
  }))
  const snapshot: RenderSnapshot = {
    viewport: createViewport({ width: 400, height: 400 }),
    nodes: [],
    edges,
    labels: [],
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    sourceVersion: 7,
    view: { id: 'v', version: 2 }
  }
  const geometries = new Map(
    paths.map((path, index) => [edges[index].key, path])
  )
  const resolve = (options: EdgeCrossingOptions = {}) =>
    resolveEdgeCrossings(snapshot, geometries, { enabled: true, ...options })
  return { snapshot, geometries, resolve }
}

describe('bounded renderer crossing jumps', () => {
  it('keeps source input intact, uses draw order including empty IDs, and freezes output', () => {
    const { snapshot, geometries, resolve } = fixture()
    const before = JSON.stringify([snapshot, [...geometries]])
    const report = resolve()
    expect(report.status).toBe('complete')
    expect(report.sourceVersion).toBe(7)
    expect(report.bridges).toHaveLength(1)
    expect(report.bridges[0]).toMatchObject({
      edgeId: '',
      edgeKey: '',
      crossedEdgeId: 'e0',
      position: { x: 200, y: 200 }
    })
    expect(report.displays[0].edgeIndex).toBe(1)
    expect(Object.isFrozen(report)).toBe(true)
    expect(Object.isFrozen(report.bridges[0].center)).toBe(true)
    expect(Object.isFrozen(report.displays[0].parts)).toBe(true)
    expect(JSON.stringify([snapshot, [...geometries]])).toBe(before)
    expect(resolve()).toEqual(report)
  })

  it('does no input traversal while disabled or below the configured zoom', () => {
    const { snapshot, geometries, resolve } = fixture()
    expect(resolveEdgeCrossings(snapshot, geometries).status).toBe('disabled')
    expect(resolve({ minZoom: 2 })).toMatchObject({
      status: 'below-zoom',
      processedEdges: 0,
      checks: 0
    })
  })

  it.each([
    [line(50, 200, 200, 200), line(200, 200, 200, 350)],
    [line(50, 200, 350, 200), line(100, 200, 300, 200)],
    [
      line(50, 200, 350, 200),
      {
        kind: 'quadratic',
        source: { x: 100, y: 300 },
        control: { x: 200, y: 100 },
        target: { x: 300, y: 300 },
        arrowFrom: { x: 200, y: 100 },
        label: { x: 200, y: 200 }
      }
    ],
    [
      line(50, 200, 350, 200),
      {
        kind: 'polyline',
        points: [
          { x: 100, y: 300 },
          { x: 200, y: 200 },
          { x: 300, y: 300 }
        ],
        source: { x: 100, y: 300 },
        target: { x: 300, y: 300 },
        arrowFrom: { x: 200, y: 200 },
        label: { x: 200, y: 200 }
      }
    ]
  ] satisfies EdgePathGeometry[][])(
    'does not bridge junctions, overlaps or tangencies %#',
    (first, second) => {
      expect(fixture([first, second]).resolve().bridges).toHaveLength(0)
    }
  )

  it('refines a curved crossing against the native quadratic', () => {
    const quad: EdgePathGeometry = {
      kind: 'quadratic',
      source: { x: 100, y: 250 },
      control: { x: 200, y: 100 },
      target: { x: 300, y: 250 },
      arrowFrom: { x: 200, y: 100 },
      label: { x: 200, y: 175 }
    }
    const report = fixture([line(200, 50, 200, 350), quad]).resolve()
    expect(report.bridges).toHaveLength(1)
    expect(report.bridges[0].position.x).toBeCloseTo(200, 6)
    expect(report.bridges[0].position.y).toBeCloseTo(175, 6)
    expect(JSON.stringify(report)).not.toMatch(/NaN|Infinity/)
  })

  it('keeps dash tracing connected and adds hits on the raised arc', () => {
    const report = fixture().resolve({ radius: 16 })
    const commands: string[] = []
    traceEdgeCrossingDisplay(
      {
        moveTo: () => commands.push('M'),
        lineTo: () => commands.push('L'),
        arc: () => commands.push('A')
      },
      report.displays[0]
    )
    expect(commands.filter((value) => value === 'M')).toHaveLength(1)
    expect(commands.filter((value) => value === 'A')).toHaveLength(1)
    const bridge = report.bridges[0]
    const angle = (bridge.startAngle + bridge.endAngle) / 2
    expect(
      edgeCrossingContains(
        report.displays[0],
        {
          x: bridge.center.x + Math.cos(angle) * bridge.radius,
          y: bridge.center.y + Math.sin(angle) * bridge.radius
        },
        2
      )
    ).toBe(true)
    expect(edgeCrossingContains(report.displays[0], { x: 20, y: 20 }, 2)).toBe(
      false
    )
  })

  it('handles loops without recursion and reports insufficient curve resolution', () => {
    const loop: EdgePathGeometry = {
      kind: 'loop',
      center: { x: 200, y: 200 },
      radius: 60,
      startAngle: 0,
      endAngle: Math.PI,
      counterclockwise: false,
      target: { x: 140, y: 200 },
      arrowFrom: { x: 150, y: 230 },
      label: { x: 200, y: 260 }
    }
    const { resolve } = fixture([line(200, 150, 200, 350), loop])
    expect(resolve().bridges).toHaveLength(1)
    expect(resolve().bridges[0].position.y).toBeCloseTo(260, 6)
    expect(resolve({ maxSegmentsPerEdge: 1 })).toMatchObject({
      status: 'partial',
      omissions: { 'edge-segments': 1 }
    })
  })

  it('feeds the same bridge bounds into fixed-label collision decisions', () => {
    const { snapshot, geometries, resolve } = fixture()
    const report = resolve({ radius: 32 })
    const labeled: RenderSnapshot = {
      ...snapshot,
      labels: [
        {
          id: 'near-arc',
          ownerType: 'edge',
          ownerId: '',
          ownerKey: '',
          text: 'x',
          position: { x: 23, y: -23 },
          layoutCenter: { x: 23, y: -23 },
          style: DEFAULT_RENDER_THEME.label
        }
      ]
    }
    const measure = () => ({ width: 2, height: 2 })
    expect(
      placeLabelsWithGeometry(labeled, geometries, measure, {
        maxPlacementMs: 1000
      }).placements[0].status
    ).toBe('placed')
    const bounds = report.bridges[0].bounds
    const placed = placeLabelsWithGeometry(
      labeled,
      geometries,
      measure,
      { maxPlacementMs: 1000 },
      {
        geometryTolerance: 0.5,
        obstacles: [
          {
            left: bounds.minX,
            right: bounds.maxX,
            top: bounds.minY,
            bottom: bounds.maxY
          }
        ]
      }
    )
    expect(placed.placements[0].status).toBe('conflict')
  })

  it('bounds output and labels overlapping intervals as incomplete', () => {
    const { resolve } = fixture([
      line(120, 40, 120, 360),
      line(280, 40, 280, 360),
      line(30, 200, 370, 200)
    ])
    expect(resolve().bridges).toHaveLength(2)
    expect(resolve({ maxBridges: 1 })).toMatchObject({
      status: 'partial',
      omissions: { bridges: 1 }
    })
    expect(resolve({ maxBridgesPerEdge: 1 })).toMatchObject({
      status: 'partial',
      omissions: { 'edge-bridges': 1 }
    })
    const overlap = fixture([
      line(200, 40, 200, 360),
      line(208, 40, 208, 360),
      line(30, 200, 370, 200)
    ]).resolve()
    expect(overlap).toMatchObject({
      status: 'partial',
      omissions: { overlap: 1 }
    })
    expect(overlap.bridges).toHaveLength(1)
  })

  it.each([
    { maxEdges: 1 },
    { maxInputPoints: 2 },
    { maxInputPointsPerEdge: 1 },
    { maxSegments: 1 },
    { maxChecks: 1 }
  ])('labels bounded incomplete work as partial: %j', (options) => {
    const report = fixture().resolve(options)
    expect(report.status).toBe('partial')
    expect(report.complete).toBe(false)
    expect(report.checks).toBeLessThanOrEqual(options.maxChecks ?? 50000)
    expect(report.inputPoints).toBeLessThanOrEqual(
      options.maxInputPoints ?? 50000
    )
  })

  it('refuses incomplete node coverage and respects node/custom/marker clearance', () => {
    const { snapshot, geometries } = fixture()
    const node = {
      id: 'n',
      key: 'n',
      position: { x: 0, y: 0 },
      radius: 10,
      size: { width: 20, height: 20 },
      attributes: {},
      needsLayout: false,
      style: DEFAULT_RENDER_THEME.node
    }
    const withNodes = {
      ...snapshot,
      nodes: [node, { ...node, id: 'm', key: 'm' }]
    }
    expect(
      resolveEdgeCrossings(withNodes, geometries, {
        enabled: true,
        maxNodes: 1
      })
    ).toMatchObject({ status: 'partial', processedEdges: 0 })
    const covered = resolveEdgeCrossings(
      { ...snapshot, nodes: [node] },
      geometries,
      { enabled: true }
    )
    expect(covered.bridges).toHaveLength(0)
    expect(covered.ignored.nodes).toBeGreaterThan(0)
    const custom = resolveEdgeCrossings(
      snapshot,
      geometries,
      { enabled: true },
      { excludedEdgeKeys: new Set(['']) }
    )
    expect(custom.excludedCustomEdges).toBe(1)
    expect(custom.bridges).toHaveLength(0)
  })

  it('requires an opaque halo and skips invisible strokes', () => {
    const { snapshot, geometries, resolve } = fixture()
    expect(resolve({ haloColor: 'rgba(0, 0, 0, .5)' })).toMatchObject({
      status: 'partial',
      omissions: { halo: 1 }
    })
    expect(resolve({ haloColor: '#ffffff' }).bridges).toHaveLength(1)
    expect(
      resolve({ haloColor: 'rgb(255 255 255 / 100%)' }).bridges
    ).toHaveLength(1)
    expect(resolve({ haloColor: 'rgb(255 255 255 1)' })).toMatchObject({
      status: 'partial',
      omissions: { halo: 1 }
    })
    expect(resolve({ haloColor: 'rgb(100%, 255, 255)' })).toMatchObject({
      status: 'partial',
      omissions: { halo: 1 }
    })
    const transparent = {
      ...snapshot,
      edges: snapshot.edges.map((edge) => ({
        ...edge,
        style: { ...edge.style, stroke: 'transparent' }
      }))
    }
    expect(
      resolveEdgeCrossings(transparent, geometries, { enabled: true })
    ).toMatchObject({ bridges: [], ignored: { transparentEdges: 2 } })
    expect(resolve({ radius: 2 })).toMatchObject({
      status: 'partial',
      omissions: { 'wide-stroke': 2 }
    })
  })

  it('checks markers on third-party and explicit zero-width relationships too', () => {
    const { snapshot, geometries } = fixture([
      line(50, 200, 350, 200),
      line(200, 50, 200, 350),
      line(200, 140, 200, 200)
    ])
    const edges = snapshot.edges.map((edge, index) =>
      index !== 2
        ? edge
        : {
            ...edge,
            style: {
              ...edge.style,
              strokeWidth: 0,
              endMarker: { shape: 'circle' as const, size: 32 }
            }
          }
    )
    const report = resolveEdgeCrossings({ ...snapshot, edges }, geometries, {
      enabled: true
    })
    expect(report.bridges).toHaveLength(0)
    expect(report.ignored.markers).toBeGreaterThan(0)
  })

  it('rejects malformed policy before publishing and reports invalid geometry', () => {
    for (const options of [
      { radius: NaN },
      { radius: 33 },
      { maxChecks: Infinity },
      { enabled: null },
      { unknown: 1 }
    ])
      expect(() =>
        normalizeEdgeCrossingOptions(options as EdgeCrossingOptions)
      ).toThrow()
    const { snapshot, geometries } = fixture()
    geometries.set('', line(NaN, 0, 2, 3))
    const report = resolveEdgeCrossings(snapshot, geometries, { enabled: true })
    expect(report).toMatchObject({
      status: 'partial',
      omissions: { geometry: 1 },
      bridges: []
    })
    expect(JSON.stringify(report)).not.toMatch(/NaN|Infinity/)
  })
})
