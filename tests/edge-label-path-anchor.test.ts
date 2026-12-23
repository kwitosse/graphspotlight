import { describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  type AdditionalLabel,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  distanceToEdgePath,
  pathAnchorCandidates,
  pickRenderLabel,
  resolveEdgeGeometries,
  resolveRenderLabelLayouts,
  samplePath,
  zoomDependentEdges,
  type EdgeLabelPathAnchor,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'

/**
 * Directed service topology (GAP-R18): each link carries the provider-side and
 * consumer-side interface. With center/automatic placement both values sit
 * around the midpoint and on reciprocal links (api <-> db) nothing says which
 * value belongs to which end. Path anchors keep each value at its own end.
 */
const graph: RawGraph = {
  nodes: [
    { id: 'api', position: { x: -120, y: 0 } },
    { id: 'db', position: { x: 120, y: 0 } }
  ],
  edges: [{ id: 'call', source: 'api', target: 'db' }]
}
const endLabels = (
  edgeId: string,
  extra: Partial<EdgeLabelPathAnchor> = {}
): AdditionalLabel[] => [
  {
    id: `${edgeId}:out`,
    ownerType: 'edge',
    ownerId: edgeId,
    text: 'eth0',
    pathAnchor: { position: 'source', ...extra }
  },
  {
    id: `${edgeId}:in`,
    ownerType: 'edge',
    ownerId: edgeId,
    text: 'eth1',
    pathAnchor: { position: 'target', ...extra }
  }
]
const measure = (text: string) => ({ width: Array.from(text).length * 7 })
const pilotLabelStyle = {
  'graphora:style': {
    label: {
      rotation: 'along-edge',
      backgroundStroke: '#f00',
      backgroundStrokeWidth: 6
    }
  }
} as const

function frame(options: Partial<GraphEngineOptions> = {}): RenderSnapshot {
  let rendered!: RenderSnapshot
  const engine = createGraphEngine({
    graph,
    viewport: createViewport({ width: 600, height: 400 }),
    additionalLabels: endLabels('call'),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(value) {
        rendered = value
      }
    },
    ...options
  })
  engine.render()
  engine.destroy()
  return rendered
}
const center = (
  snapshot: RenderSnapshot,
  id: string,
  mode: 'all' | 'automatic' | 'placement' = 'all'
): ScreenPoint =>
  resolveRenderLabelLayouts(snapshot, measure, {
    mode,
    maxPlacementMs: 1000,
    edgeMinZoom: 0
  }).labels.find((label) => label.id === id)!.screenPoint
const distance = (a: ScreenPoint, b: ScreenPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y)
/** Arc-length share of the closest sampled path point, source = 0. */
function share(snapshot: RenderSnapshot, edgeKey: string, point: ScreenPoint) {
  const points = samplePath(resolveEdgeGeometries(snapshot).get(edgeKey)!)
  let total = 0,
    best = Infinity,
    at = 0
  const lengths = [0]
  for (let i = 1; i < points.length; i++)
    lengths.push(
      (total += Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y
      ))
    )
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const length = lengths[i] - lengths[i - 1]
    const t =
      length === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) /
                length ** 2
            )
          )
    const d = Math.hypot(
      a.x + (b.x - a.x) * t - point.x,
      a.y + (b.y - a.y) * t - point.y
    )
    if (d < best) {
      best = d
      at = (lengths[i - 1] + length * t) / total
    }
  }
  return at
}

describe('path-anchored edge labels', () => {
  it('shows the midpoint ambiguity and resolves it at the measured ends', () => {
    const plain = frame({
      additionalLabels: endLabels('call').map((label) => ({
        id: label.id,
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        text: label.text
      }))
    })
    // Default placement: both values stack on the midpoint (offset 0,0).
    expect(center(plain, 'call:out')).toEqual(center(plain, 'call:in'))
    const input = frame()
    const out = center(input, 'call:out'),
      inbound = center(input, 'call:in')
    const geometry = resolveEdgeGeometries(input).get('call')!
    expect(geometry.kind).toBe('line')
    if (geometry.kind !== 'line') return
    expect(distance(out, geometry.source)).toBeLessThan(
      distance(out, geometry.target)
    )
    expect(distance(inbound, geometry.target)).toBeLessThan(
      distance(inbound, geometry.source)
    )
    // Measured: the block's near edge sits 8px from the visible end.
    const half =
      resolveRenderLabelLayouts(input, measure).labels.find(
        (label) => label.id === 'call:out'
      )!.textLayout.width / 2
    expect(out.x - half - geometry.source.x).toBeCloseTo(8, 6)
    expect(geometry.target.x - (inbound.x + half)).toBeCloseTo(8, 6)
    // Explicit layout centers remain the workaround and still win.
    const pinned = {
      ...input,
      labels: input.labels.map((label) =>
        label.id === 'call:out'
          ? { ...label, layoutCenter: { x: 0, y: 0 } }
          : label
      )
    }
    expect(center(pinned, 'call:out')).toEqual({ x: 300, y: 200 })
  })

  it('follows reversed direction, zoom and resize on current geometry', () => {
    const reversed = frame({
      graph: {
        ...graph,
        edges: [{ id: 'call', source: 'db', target: 'api' }]
      }
    })
    expect(center(reversed, 'call:out').x).toBeGreaterThan(300)
    expect(center(reversed, 'call:in').x).toBeLessThan(300)
    const base = frame()
    for (const viewport of [
      { ...base.viewport, zoom: 2 },
      { ...base.viewport, width: 900, height: 300 }
    ]) {
      const scaled = { ...base, viewport }
      expect(share(scaled, 'call', center(scaled, 'call:out'))).toBeLessThan(
        0.4
      )
      expect(share(scaled, 'call', center(scaled, 'call:in'))).toBeGreaterThan(
        0.6
      )
    }
  })

  it('keeps ends on obstacle polylines, reciprocal and parallel curves', () => {
    const base = frame({
      graph: {
        ...graph,
        edges: [
          { id: 'call', source: 'api', target: 'db' },
          { id: 'reply', source: 'db', target: 'api' },
          { id: 'call2', source: 'api', target: 'db' }
        ]
      },
      additionalLabels: [
        ...endLabels('call'),
        ...endLabels('reply'),
        ...endLabels('call2')
      ]
    })
    const routed = {
      ...base,
      edges: base.edges.map((edge) =>
        edge.id === 'call'
          ? {
              ...edge,
              route: [
                { x: -120, y: 0 },
                { x: -120, y: -120 },
                { x: 120, y: -120 },
                { x: 120, y: 0 }
              ]
            }
          : edge
      )
    }
    for (const id of ['call', 'reply', 'call2']) {
      const key = routed.edges.find((edge) => edge.id === id)!.key
      expect(share(routed, key, center(routed, `${id}:out`))).toBeLessThan(0.4)
      expect(share(routed, key, center(routed, `${id}:in`))).toBeGreaterThan(
        0.6
      )
    }
    // The reciprocal edge puts its source label on the db side.
    expect(center(routed, 'reply:out').x).toBeGreaterThan(300)
    // On the obstacle route the source label sits on the first (vertical) leg.
    expect(center(routed, 'call:out').y).toBeLessThan(200)
  })

  it('names the edges whose shape a zoom changes, with their parallel partners', () => {
    const snapshot = frame({
      additionalLabels: [],
      graph: {
        nodes: [
          ...graph.nodes!,
          { id: 'queue', position: { x: 0, y: 140 } },
          { id: 'cache', position: { x: 0, y: -140 } }
        ],
        edges: [
          { id: 'line', source: 'api', target: 'queue' },
          { id: 'loop', source: 'db', target: 'db' },
          { id: 'first', source: 'api', target: 'cache' },
          { id: 'second', source: 'api', target: 'cache' },
          { id: 'third', source: 'cache', target: 'api' }
        ]
      }
    })
    const edges = zoomDependentEdges(snapshot, resolveEdgeGeometries(snapshot))
    expect([...edges].map(({ id }) => id).sort()).toEqual([
      'first',
      'loop',
      'second',
      'third'
    ])
  })

  it('places sides relative to travel direction', () => {
    const left = frame({
      additionalLabels: endLabels('call', { side: 'left' })
    })
    const right = frame({
      additionalLabels: endLabels('call', { side: 'right' })
    })
    // Travelling right on screen: left is up (smaller y).
    expect(center(left, 'call:out').y).toBeLessThan(200)
    expect(center(right, 'call:out').y).toBeGreaterThan(200)
  })

  it('has deterministic fallbacks for short paths, self-loops and blocked preferences', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 20, y: 0 }
    ]
    const size = { width: 40, height: 10 }
    const [source] = pathAnchorCandidates(points, size, 0, {
      position: 'source'
    })
    const [target] = pathAnchorCandidates(points, size, 0, {
      position: 'target'
    })
    // Clamped to 40% of the path from each own end.
    expect(source.x).toBeCloseTo(8, 6)
    expect(target.x).toBeCloseTo(12, 6)
    expect(
      pathAnchorCandidates(points, size, 0, { position: 'source' })
    ).toEqual(pathAnchorCandidates(points, size, 0, { position: 'source' }))
    expect(() =>
      pathAnchorCandidates(points, size, 0, {
        position: 'middle' as 'center'
      })
    ).toThrow(RangeError)
    expect(
      pathAnchorCandidates([{ x: 5, y: 5 }], size, 0, { position: 'target' })
    ).toHaveLength(2)

    const loop = frame({
      graph: {
        ...graph,
        edges: [{ id: 'self', source: 'api', target: 'api' }]
      },
      additionalLabels: endLabels('self')
    })
    const arc = samplePath(resolveEdgeGeometries(loop).get(loop.edges[0].key)!)
    const start = arc[0],
      end = arc[arc.length - 1]
    const loopOut = center(loop, 'self:out'),
      loopIn = center(loop, 'self:in')
    expect(distance(loopOut, start)).toBeLessThan(distance(loopOut, end))
    expect(distance(loopIn, end)).toBeLessThan(distance(loopIn, start))
    // Auto side keeps loop labels outside the loop circle.
    const geometry = resolveEdgeGeometries(loop).get(loop.edges[0].key)!
    if (geometry.kind === 'loop')
      for (const point of [loopOut, loopIn])
        expect(distance(point, geometry.center)).toBeGreaterThan(
          geometry.radius
        )

    // Too short for a 28px block: reported as conflict, never moved to the
    // other end; the configured value stays reachable through the registry.
    const tight = frame({
      graph: {
        nodes: [
          { id: 'api', position: { x: -20, y: 0 } },
          { id: 'db', position: { x: 20, y: 0 } }
        ],
        edges: [{ id: 'call', source: 'api', target: 'db' }]
      }
    })
    const report = resolveRenderLabelLayouts(tight, measure, {
      mode: 'placement',
      maxPlacementMs: 1000,
      edgeMinZoom: 0
    }).placementReport!
    const statuses = Object.fromEntries(
      report.placements.map((item) => [item.id, item.status])
    )
    expect(statuses['call:out']).toBe('conflict')
    expect(statuses['call:in']).toBe('conflict')
  })

  it('keeps labels visible on their own half in tight bundles and on small self-loops', () => {
    const placement = (snapshot: RenderSnapshot) =>
      Object.fromEntries(
        resolveRenderLabelLayouts(snapshot, measure, {
          mode: 'placement',
          maxPlacementMs: 1000,
          edgeMinZoom: 0
        }).placementReport!.placements.map((item) => [item.id, item])
      )
    const bundle = frame({
      graph: {
        ...graph,
        edges: [
          { id: 'call', source: 'api', target: 'db' },
          { id: 'reply', source: 'db', target: 'api' },
          { id: 'call2', source: 'api', target: 'db' }
        ]
      },
      additionalLabels: [
        ...endLabels('call'),
        ...endLabels('reply'),
        ...endLabels('call2')
      ]
    })
    const placed = placement(bundle)
    for (const id of ['call', 'reply', 'call2']) {
      const key = bundle.edges.find((edge) => edge.id === id)!.key
      const out = placed[`${id}:out`],
        inbound = placed[`${id}:in`]
      expect(out.status).toBe('placed')
      expect(inbound.status).toBe('placed')
      expect(share(bundle, key, out.screenCenter!)).toBeLessThan(0.5)
      expect(share(bundle, key, inbound.screenCenter!)).toBeGreaterThan(0.5)
    }
    // The middle edge has no free side: its labels sit on its own path.
    const middle = bundle.edges.find((edge) => edge.id === 'call2')!.key
    const points = samplePath(resolveEdgeGeometries(bundle).get(middle)!)
    const onPath = (point: ScreenPoint) =>
      Math.min(...points.map((item) => distance(item, point)))
    expect(onPath(placed['call2:out'].screenCenter!)).toBeLessThan(8)

    const loop = frame({
      graph: {
        nodes: [{ id: 'db', position: { x: 0, y: 0 } }],
        edges: [{ id: 'self', source: 'db', target: 'db' }]
      },
      additionalLabels: [
        ...endLabels('self').map((label) => ({ ...label, text: 'loop-end' }))
      ]
    })
    const loopPlaced = placement(loop)
    expect(loopPlaced['self:out'].status).toBe('placed')
    expect(loopPlaced['self:in'].status).toBe('placed')
    const arc = samplePath(resolveEdgeGeometries(loop).get(loop.edges[0].key)!)
    const start = arc[0],
      end = arc[arc.length - 1]
    const a = loopPlaced['self:out'].screenCenter!,
      b = loopPlaced['self:in'].screenCenter!
    expect(distance(a, start)).toBeLessThan(distance(a, end))
    expect(distance(b, end)).toBeLessThan(distance(b, start))
  })

  it('ignores stale repair hints, keeps hidden/budget statuses and matches non-placement centers', () => {
    const input = frame()
    const layouts = resolveRenderLabelLayouts(
      input,
      measure,
      { mode: 'placement', maxPlacementMs: 1000, edgeMinZoom: 0 },
      undefined,
      { preferredCenters: new Map([['call:out', { x: 110, y: 0 }]]) }
    )
    const placed = layouts.labels.find((label) => label.id === 'call:out')!
    expect(placed.screenPoint).toEqual(center(input, 'call:out'))
    const hidden = {
      ...input,
      labels: input.labels.map((label) =>
        label.id === 'call:in'
          ? { ...label, style: { ...label.style, visible: false } }
          : label
      )
    }
    expect(
      resolveRenderLabelLayouts(hidden, measure, {
        mode: 'placement',
        maxPlacementMs: 1000,
        edgeMinZoom: 0
      }).placementReport!.placements.find((item) => item.id === 'call:in')
        ?.status
    ).toBe('hidden')
    expect(
      resolveRenderLabelLayouts(input, measure, {
        mode: 'placement',
        maxPlacementChecks: 1,
        edgeMinZoom: 0
      })
        .placementReport!.placements.filter((item) =>
          item.id.toString().startsWith('call:')
        )
        .some((item) => item.status === 'budget')
    ).toBe(true)
  })

  it.each(['automatic', 'all', 'placement'] as const)(
    'uses the same diagonal box for %s layout and picking',
    (mode) => {
      const input = frame({
        graph: {
          nodes: [
            { id: 'api', position: { x: -80, y: -80 } },
            { id: 'db', position: { x: 80, y: 80 } }
          ],
          edges: [
            { id: 'call', source: 'db', target: 'api', label: 'dependency' }
          ]
        },
        additionalLabels: []
      })
      const options = {
        mode,
        edgeOrientation: 'along-path' as const,
        maxPlacementMs: 1000
      }
      const labels = resolveRenderLabelLayouts(input, measure, options).labels
      const label = labels.find((item) => item.text === 'dependency')!
      expect(label.rotation).toBeCloseTo(Math.PI / 4)
      if (mode === 'placement') {
        const { x, y } = label.screenPoint
        // This obstacle lies below the old horizontal box but on the rotated label.
        const blocked = resolveRenderLabelLayouts(
          input,
          measure,
          options,
          undefined,
          {
            obstacles: [
              { left: x + 15, right: x + 17, top: y + 15, bottom: y + 17 }
            ]
          }
        )
        expect(
          blocked.placementReport?.placements.find(
            (item) => item.id === label.id
          )?.status
        ).toBe('conflict')
      }
      const { x, y } = label.screenPoint
      expect(
        pickRenderLabel({ x: x + 16, y: y + 16 }, input, labels)?.label.id
      ).toBe(label.id)
      expect(
        pickRenderLabel({ x: x + 16, y: y - 16 }, input, labels)
      ).toBeNull()
      expect(
        resolveRenderLabelLayouts(input, measure).labels.find(
          (item) => item.text === 'dependency'
        )?.rotation
      ).toBeUndefined()
    }
  )

  it('uses the owner path angle when a fixed layout center is blocked', () => {
    const base = frame({
      graph: {
        nodes: [
          { id: 'a', position: { x: -80, y: -80 } },
          { id: 'b', position: { x: 80, y: 80 } }
        ],
        edges: [{ id: 'edge', source: 'a', target: 'b', label: 'dependency' }]
      },
      additionalLabels: []
    })
    const input = {
      ...base,
      labels: base.labels.map((label) => ({
        ...label,
        layoutCenter: { x: -100, y: 90 }
      }))
    }
    const options = {
      mode: 'placement' as const,
      edgeOrientation: 'along-path' as const,
      maxPlacementMs: 1000
    }
    const fixed = resolveRenderLabelLayouts(input, measure, options).labels[0]
    expect(fixed.screenPoint).toEqual({ x: 200, y: 290 })
    expect(fixed.rotation).toBeUndefined()

    const result = resolveRenderLabelLayouts(
      input,
      measure,
      options,
      undefined,
      {
        obstacles: [{ left: 195, right: 205, top: 285, bottom: 295 }]
      }
    )
    const label = result.labels[0]
    expect(result.placementReport?.placements[0]).toMatchObject({
      id: fixed.id,
      status: 'placed',
      fallback: 'owner'
    })
    expect(label.screenPoint).toEqual({ x: 300, y: 200 })
    expect(label.rotation).toBeCloseTo(Math.PI / 4)
    expect(
      pickRenderLabel({ x: 316, y: 216 }, input, result.labels)?.label.id
    ).toBe(fixed.id)
    expect(pickRenderLabel({ x: 316, y: 184 }, input, result.labels)).toBeNull()
  })

  it.each(['automatic', 'placement'] as const)(
    'resolves separate, touching and overlapping oriented blocks in %s mode',
    (mode) => {
      function graphAt(angle: number, separation: number) {
        const direction = { x: Math.cos(angle), y: Math.sin(angle) }
        const normal = { x: -direction.y, y: direction.x }
        const nodes = [0, 1].flatMap((row) =>
          [-1, 1].map((end) => ({
            id: row + ':' + end,
            position: {
              x: end * 120 * direction.x + row * separation * normal.x,
              y: end * 120 * direction.y + row * separation * normal.y
            }
          }))
        )
        return frame({
          graph: {
            nodes,
            edges: [0, 1].map((row) => ({
              id: String(row),
              source: row + ':-1',
              target: row + ':1',
              label: 'long dependency label'
            }))
          },
          additionalLabels: []
        })
      }
      for (const angle of [0, Math.PI / 4]) {
        const first = resolveRenderLabelLayouts(graphAt(angle, 50), measure, {
          mode: 'all',
          edgeOrientation: 'along-path'
        }).labels[0]
        const padding = 3
        const touching = first.textLayout.height + 2 * padding
        for (const [gap, count] of [
          [2, 2],
          [0, 2],
          [-1, 1]
        ]) {
          const snapshot = graphAt(angle, touching + gap)
          const options = {
            edgeOrientation: 'along-path' as const,
            mode,
            maxPlacementMs: 1000,
            collisionPadding: padding
          }
          const all = resolveRenderLabelLayouts(snapshot, measure, {
            ...options,
            mode: 'all'
          }).labels
          if (angle) {
            expect(
              Math.abs(all[0].screenPoint.x - all[1].screenPoint.x)
            ).toBeLessThan(all[0].screenExtent!.width)
            expect(
              Math.abs(all[0].screenPoint.y - all[1].screenPoint.y)
            ).toBeLessThan(all[0].screenExtent!.height)
          }
          expect(
            resolveRenderLabelLayouts(snapshot, measure, options).labels.length,
            `angle=${angle}, gap=${gap}`
          ).toBe(count)
        }
      }
    }
  )
  it.each([
    'curve',
    'parallel',
    'waypoint',
    'loop',
    'short',
    'degenerate'
  ] as const)('follows the visible %s midpoint across zoom levels', (kind) => {
    for (const zoom of [0.75, 2]) {
      const target = kind === 'degenerate' ? -100 : kind === 'short' ? -98 : 100
      const base = frame({
        graph: {
          nodes: [
            { id: 'a', position: { x: -100, y: 0 } },
            { id: 'b', position: { x: target, y: 0 } }
          ],
          edges: [
            {
              id: 'edge',
              source: 'a',
              target: kind === 'loop' ? 'a' : 'b',
              label: 'x'
            },
            ...(kind === 'parallel'
              ? [{ id: 'second', source: 'a', target: 'b' }]
              : [])
          ]
        },
        additionalLabels: [],
        viewport: createViewport({ width: 800, height: 600, zoom })
      })
      const input = {
        ...base,
        edges: base.edges.map((edge) => ({
          ...edge,
          style: { ...edge.style, curved: kind === 'curve' },
          ...(kind === 'waypoint'
            ? {
                route: [
                  { x: -100, y: 0 },
                  { x: -100, y: 50 },
                  { x: 100, y: 50 },
                  { x: 100, y: 0 }
                ]
              }
            : {})
        }))
      }
      const label = resolveRenderLabelLayouts(input, measure, {
        mode: 'all',
        edgeOrientation: 'along-path'
      }).labels[0]
      const geometry = resolveEdgeGeometries(input).get('edge')!
      expect(Number.isFinite(label.rotation)).toBe(true)
      expect(Math.abs(label.rotation!)).toBeLessThanOrEqual(Math.PI / 2)
      if (kind === 'loop' && geometry.kind === 'loop') {
        expect(label.screenPoint.y).toBeCloseTo(
          geometry.center.y - geometry.radius
        )
        expect(label.rotation).toBeCloseTo(0)
      } else {
        expect(label.screenPoint.x).toBeCloseTo(geometry.label.x, 1)
        expect(label.screenPoint.y).toBeCloseTo(geometry.label.y, 1)
      }
    }
  })
  it('picks the same identity at the drawn center and exports the same layout', ({
    onTestFinished
  }) => {
    // Exercise anchor geometry with time available for live and exported labels.
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    onTestFinished(() => {
      clock.mockRestore()
    })

    const input = frame()
    const layouts = resolveRenderLabelLayouts(input, measure).labels
    for (const id of ['call:out', 'call:in']) {
      const label = layouts.find((item) => item.id === id)!
      expect(pickRenderLabel(label.screenPoint, input, layouts)).toMatchObject({
        type: 'edge',
        edgeId: 'call',
        label: { id }
      })
    }

    const commands: string[] = []
    const context = new Proxy(
      {
        measureText: (text: string) => ({
          width: text.length * 8,
          actualBoundingBoxAscent: 9,
          actualBoundingBoxDescent: 3,
          fontBoundingBoxAscent: 11,
          fontBoundingBoxDescent: 3
        })
      } as unknown as CanvasRenderingContext2D,
      {
        get(target, key) {
          if (key in target) return Reflect.get(target, key)
          return () => commands.push(String(key))
        }
      }
    )
    const container = {
      style: {},
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      ownerDocument: {
        createElement: () => ({
          width: 0,
          height: 0,
          style: {},
          parentNode: null,
          setAttribute: vi.fn(),
          getContext: () => context,
          toDataURL: () => 'data:image/png;base64,'
        })
      }
    }
    for (const mode of ['automatic', 'placement'] as const) {
      const renderer = new CanvasGraphRenderer({
        pixelRatio: () => 1,
        labels: { mode, edgeMinZoom: 0, pickable: true }
      })
      renderer.mount(container as unknown as HTMLElement)
      renderer.resize({ width: 600, height: 400 })
      renderer.render(input)
      const svg = renderer.exportSvg({ scope: 'viewport', layers: 'none' }).svg
      const attribute = (text: string, name: 'x') =>
        Number(
          new RegExp(
            `<text [^>]*\\b${name}="([-0-9.]+)"[^>]*>(?:<tspan[^>]*>)?${text}`
          ).exec(svg)?.[1] ?? NaN
        )
      expect(attribute('eth0', 'x')).toBeLessThan(300)
      expect(attribute('eth1', 'x')).toBeGreaterThan(300)
      const column = Array.from({ length: 120 }, (_, offset) =>
        renderer.pickLabel({ x: attribute('eth0', 'x'), y: 140 + offset })
      ).filter((hit) => hit !== null)
      expect(column.length).toBeGreaterThan(0)
      expect(
        new Set(
          column.map((hit) => (hit.type === 'edge' ? hit.label.id : null))
        )
      ).toEqual(new Set(['call:out']))
      renderer.unmount()
    }
  })

  it('validates anchors atomically and keeps them out of screen offsets', () => {
    let rendered!: RenderSnapshot
    const engine = createGraphEngine({
      graph,
      additionalLabels: endLabels('call', { distance: 4, side: 'right' }),
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render(value) {
          rendered = value
        }
      }
    })
    engine.render()
    const saved = engine.getAdditionalLabels()
    expect(saved[0].pathAnchor).toEqual({
      position: 'source',
      distance: 4,
      side: 'right'
    })
    expect(Object.isFrozen(saved[0].pathAnchor)).toBe(true)
    const label = rendered.labels.find((item) => item.id === 'call:out')!
    expect(label.screenOffset).toBeUndefined()
    expect(label.pathAnchor).toEqual(saved[0].pathAnchor)
    for (const bad of [
      { ...saved[0], ownerType: 'node', ownerId: 'api' },
      { ...saved[0], screenOffset: { x: 0, y: 0 } },
      { ...saved[0], pathAnchor: { position: 'start' } },
      { ...saved[0], pathAnchor: { position: 'source', distance: -1 } },
      { ...saved[0], pathAnchor: { position: 'source', side: 'up' } },
      { ...saved[0], pathAnchor: { position: 'source', extra: true } }
    ]) {
      expect(() =>
        engine.setAdditionalLabels([bad as unknown as AdditionalLabel])
      ).toThrow(TypeError)
      expect(engine.getAdditionalLabels()).toBe(saved)
    }
    engine.destroy()
  })
})

describe('pilot edge label compatibility', () => {
  it.each([
    ['top to bottom', 'top', 'bottom'],
    ['bottom to top', 'bottom', 'top']
  ] as const)(
    'uses +90° for both opt-ins on a vertical path %s',
    (_, source, target) => {
      const result = frame({
        graph: {
          nodes: [
            { id: 'alias-top', position: { x: -100, y: -80 } },
            { id: 'alias-bottom', position: { x: -100, y: 80 } },
            { id: 'native-top', position: { x: 100, y: -80 } },
            { id: 'native-bottom', position: { x: 100, y: 80 } }
          ],
          edges: [
            {
              id: 'vertical',
              label: 'vertical',
              source: 'alias-' + source,
              target: 'alias-' + target,
              attributes: pilotLabelStyle
            },
            {
              id: 'plain',
              label: 'plain',
              source: 'native-' + source,
              target: 'native-' + target
            }
          ]
        },
        additionalLabels: []
      })
      const { labels } = resolveRenderLabelLayouts(result, measure, {
        mode: 'all'
      })
      expect(
        labels.map(({ ownerId, rotation }) => [ownerId, rotation])
      ).toEqual([
        ['vertical', Math.PI / 2],
        ['plain', undefined]
      ])
      expect(labels[0].backgroundBorderWidth).toBe(6)
      expect(labels[1].backgroundBorderWidth).toBeUndefined()
      const native = resolveRenderLabelLayouts(result, measure, {
        mode: 'all',
        edgeOrientation: 'along-path'
      }).labels
      expect(native.map((label) => label.rotation)).toEqual([
        Math.PI / 2,
        Math.PI / 2
      ])
      const pilot = labels[0]
      const borderOnly = {
        x: pilot.screenPoint.x + pilot.textLayout.height / 2 + 2,
        y: pilot.screenPoint.y
      }
      expect(pickRenderLabel(borderOnly, result, labels)?.label.ownerId).toBe(
        'vertical'
      )
      expect(
        pickRenderLabel({ ...borderOnly, x: borderOnly.x + 2 }, result, labels)
      ).toBeNull()
    }
  )

  it('tries the exact midpoint and retains its tangent while the opt-in route search moves a blocked pilot label', () => {
    const input = frame({
      graph: {
        nodes: [
          { id: 'a', position: { x: -160, y: -80 } },
          { id: 'b', position: { x: 0, y: 100 } }
        ],
        edges: [
          {
            id: 'route',
            source: 'a',
            target: 'b',
            label: 'Route',
            attributes: pilotLabelStyle
          }
        ]
      },
      additionalLabels: []
    })
    const routed = {
      ...input,
      edges: input.edges.map((edge) => ({
        ...edge,
        route: [
          { x: -160, y: -80 },
          { x: 0, y: -80 },
          { x: 0, y: 100 }
        ]
      }))
    }
    const geometry = resolveEdgeGeometries(routed)
    const path = geometry.get('route')!
    const placement = { mode: 'placement', maxPlacementMs: 1000 } as const
    const routeMode = { ...placement, edgeLabelPlacement: 'on-path' } as const
    const blockers = {
      obstacles: [{ left: 280, right: 320, top: 96, bottom: 302 }]
    }
    const exact = resolveRenderLabelLayouts(
      routed,
      measure,
      placement,
      geometry
    ).labels[0]
    expect(exact.screenPoint.x).toBe(300)
    expect(exact.screenPoint.y).toBeGreaterThan(120)
    expect(exact.rotation).toBe(Math.PI / 2)
    expect(
      resolveRenderLabelLayouts(routed, measure, routeMode, geometry).labels[0]
        .screenPoint
    ).toEqual(exact.screenPoint)

    const fixed = resolveRenderLabelLayouts(
      routed,
      measure,
      placement,
      geometry,
      blockers
    )
    expect(fixed.placementReport?.placements[0].status).toBe('conflict')
    const adapted = resolveRenderLabelLayouts(
      routed,
      measure,
      routeMode,
      geometry,
      blockers
    )
    const label = adapted.labels[0]
    expect(adapted.placementReport?.placements[0].status).toBe('placed')
    expect(label.screenPoint.x).toBeLessThan(280)
    expect(label.screenPoint.y).toBe(120)
    expect(distanceToEdgePath(label.screenPoint, path)).toBeLessThan(0.01)
    expect(label.rotation).toBe(Math.PI / 2)
    expect(label.backgroundBorderWidth).toBe(6)
    expect(
      pickRenderLabel(label.screenPoint, routed, adapted.labels)?.label.ownerId
    ).toBe('route')

    const ordinary = {
      ...routed,
      labels: routed.labels.map((item) => ({
        ...item,
        style: { ...item.style, rotation: undefined }
      }))
    }
    const unrotated = resolveRenderLabelLayouts(
      ordinary,
      measure,
      routeMode,
      geometry,
      blockers
    ).labels[0]
    expect(distanceToEdgePath(unrotated.screenPoint, path)).toBeLessThan(0.01)
    expect(unrotated.rotation).toBeUndefined()
    const native = resolveRenderLabelLayouts(
      ordinary,
      measure,
      { ...routeMode, edgeOrientation: 'along-path' },
      geometry,
      blockers
    ).labels[0]
    expect(native.screenPoint).toEqual(label.screenPoint)
    expect(native.rotation).toBe(Math.PI / 2)
  })

  it('uses host overlap for route search and honors an explicit per-label avoid on the same route', () => {
    const input = frame({
      graph: {
        nodes: [
          { id: 'a', position: { x: -210, y: 0 } },
          { id: 'b', position: { x: 210, y: 0 } }
        ],
        edges: ['first', 'allow', 'avoid'].map((id) => ({
          id,
          source: 'a',
          target: 'b',
          label: id,
          attributes: {
            'graphora:style': {
              label: {
                rotation: 'along-edge',
                ...(id === 'first' ? {} : { pathLabelOverlap: id })
              }
            }
          }
        }))
      },
      additionalLabels: []
    })
    const routed = {
      ...input,
      edges: input.edges.map((edge) => ({
        ...edge,
        route: [
          { x: -210, y: 0 },
          { x: 210, y: 0 }
        ]
      }))
    }
    const { labels } = resolveRenderLabelLayouts(routed, measure, {
      mode: 'placement',
      edgeLabelPlacement: 'on-path',
      maxPlacementMs: 1000
    })
    expect(labels).toHaveLength(3)
    expect(labels[0].screenPoint).toEqual(labels[1].screenPoint)
    expect(labels[2].screenPoint.x).not.toBe(labels[0].screenPoint.x)
    expect(labels[2].screenPoint.y).toBe(labels[0].screenPoint.y)
  })

  it('gives the pilot midpoint and explicit horizontal opt-out precedence over native orientation', () => {
    const result = frame({
      additionalLabels: [
        {
          id: 'pilot',
          ownerType: 'edge',
          ownerId: 'call',
          text: 'Pilot',
          style: { rotation: 'along-edge' },
          pathAnchor: { position: 'source' }
        },
        {
          id: 'none',
          ownerType: 'edge',
          ownerId: 'call',
          text: 'Horizontal',
          style: { rotation: 'none' },
          screenOffset: { x: 20, y: 16 }
        }
      ]
    })
    const { labels } = resolveRenderLabelLayouts(result, measure, {
      mode: 'all',
      edgeOrientation: 'along-path'
    })
    expect(labels.find(({ id }) => id === 'pilot')).toMatchObject({
      rotation: 0,
      screenPoint: { x: 300, y: 200 }
    })
    expect(labels.find(({ id }) => id === 'none')).toMatchObject({
      screenPoint: { x: 320, y: 216 }
    })
    expect(labels.find(({ id }) => id === 'none')?.rotation).toBeUndefined()
  })

  it('lets a pilot label cross an earlier ordinary box and still block a later avoidance label', () => {
    const result = frame({
      graph: {
        nodes: ['a', 'b', 'c'].flatMap((id) => [
          { id: id + '1', position: { x: -120, y: -70 } },
          { id: id + '2', position: { x: 120, y: 70 } }
        ]),
        edges: ['a', 'b', 'c'].map((id) => ({
          id,
          label: 'route ' + id,
          source: id + '1',
          target: id + '2',
          ...(id === 'a'
            ? {}
            : {
                attributes: {
                  'graphora:style': {
                    label: {
                      ...pilotLabelStyle['graphora:style'].label,
                      pathLabelOverlap: id === 'b' ? 'allow' : 'avoid'
                    }
                  }
                }
              })
        }))
      },
      additionalLabels: []
    })
    const { labels } = resolveRenderLabelLayouts(result, measure)
    // A separate edge's stroke still counts as an obstacle in placement mode.
    const placed = resolveRenderLabelLayouts(result, measure, {
      mode: 'placement',
      maxPlacementMs: 1000
    })
    expect(
      placed.placementReport?.placements.find(({ ownerId }) => ownerId === 'b')
        ?.status
    ).not.toBe('placed')
    expect(labels.map(({ ownerId }) => ownerId)).toEqual(['a', 'b'])
    expect(labels[0].screenPoint).toEqual(labels[1].screenPoint)
    expect(
      pickRenderLabel(labels[0].screenPoint, result, labels)?.label.ownerId
    ).toBe('b')
  })

  it('names the edges whose shape changes with the zoom level', () => {
    const straight = frame()
    expect(
      zoomDependentEdges(straight, resolveEdgeGeometries(straight)).size
    ).toBe(0)
    const mixed = frame({
      graph: {
        nodes: [...graph.nodes!, { id: 'cache', position: { x: 0, y: 90 } }],
        edges: [
          ...graph.edges!,
          { id: 'again', source: 'db', target: 'api' },
          { id: 'single', source: 'api', target: 'cache' }
        ]
      },
      additionalLabels: []
    })
    const ids = [
      ...zoomDependentEdges(mixed, resolveEdgeGeometries(mixed))
    ].map((edge) => edge.id)
    expect(ids.sort()).toEqual(['again', 'call'])
  })
})
