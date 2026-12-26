import { describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
  distanceToEdgePath,
  placeRenderLabels,
  resolveEdgeGeometries,
  worldToScreen,
  type RenderSnapshot,
  type LabelRectangle
} from '@graphspotlight/renderer'

function snapshot(
  graph: RawGraph = {
    nodes: [
      { id: 'a', label: 'API', position: { x: 0, y: 0 } },
      { id: 'b', label: 'Blocker', position: { x: 0, y: 40 } }
    ]
  },
  width = 640
): RenderSnapshot {
  let rendered!: RenderSnapshot
  const engine = createGraphEngine({
    graph,
    viewport: createViewport({ width, height: 360 }),
    theme: { node: { radius: 16 } },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render: (value) => {
        rendered = value
      }
    }
  })
  engine.render()
  engine.destroy()
  return rendered
}
const measure = () => ({ width: 60, height: 18 })
const options = { maxPlacementMs: 1000 }
function overlap(a: LabelRectangle, b: LabelRectangle) {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  )
}

describe('measured label placement', () => {
  it('slides labels along 11 routes without covering the 12 nodes or their names', () => {
    const coordinates = [
      [-350, -40],
      [-30, -40],
      [-190, -40],
      [-190, 65],
      [-30, 65],
      [120, 65],
      [120, -40],
      [270, -40],
      [270, 65],
      [420, 65],
      [420, -40],
      [410, -140]
    ]
    const input = snapshot(
      {
        nodes: coordinates.map(([x, y], index) => ({
          id: 'n' + index,
          position: { x, y },
          label: 'Node ' + index
        })),
        edges: coordinates.slice(1).map((_, index) => ({
          id: 'e' + index,
          source: 'n' + index,
          target: 'n' + (index + 1),
          label: 'Link ' + index
        }))
      },
      1020
    )
    const geometries = resolveEdgeGeometries(input)
    const report = placeRenderLabels(input, measure, {
      ...options,
      edgeLabelPlacement: 'on-path'
    })
    expect(report.exhausted).toBeNull()
    const nodeLabels = report.placements.filter(
      (label) => label.ownerType === 'node'
    )
    const edgeLabels = report.placements.filter(
      (label) => label.ownerType === 'edge'
    )
    expect(nodeLabels).toHaveLength(12)
    expect(edgeLabels).toHaveLength(11)
    expect(
      report.placements
        .filter((label) => label.status !== 'placed')
        .map((label) => [label.id, label.status])
    ).toEqual([])
    const nodeBoxes = input.nodes.map((node) => {
      const center = worldToScreen(input.viewport, node.position)
      const extent =
        node.radius * input.viewport.zoom + node.style.strokeWidth / 2
      return {
        left: center.x - extent,
        right: center.x + extent,
        top: center.y - extent,
        bottom: center.y + extent
      }
    })
    const obstacles = [
      ...nodeBoxes,
      ...nodeLabels.map((label) => label.bounds!)
    ]
    for (const label of edgeLabels) {
      expect(
        distanceToEdgePath(
          label.screenCenter!,
          geometries.get(String(label.ownerId))!
        )
      ).toBeLessThan(0.01)
      expect(obstacles.some((box) => overlap(label.bounds!, box))).toBe(false)
    }
    expect(edgeLabels[0].screenCenter).not.toEqual(geometries.get('e0')!.label)
    expect(placeRenderLabels(input, measure, options)).toEqual(
      placeRenderLabels(input, measure, {
        ...options,
        edgeLabelPlacement: 'around-path'
      })
    )
  })

  it('allows peer edge labels to overlap and reports a route without a fitting box', () => {
    const input = snapshot({
      nodes: [
        { id: 'a', label: 'Left', position: { x: -100, y: 0 } },
        { id: 'b', label: 'Right', position: { x: 100, y: 0 } }
      ],
      edges: [
        { id: 'one', source: 'a', target: 'b', label: 'One' },
        { id: 'two', source: 'a', target: 'b', label: 'Two' }
      ]
    })
    const routed = {
      ...input,
      edges: input.edges.map((edge) => ({
        ...edge,
        route: [
          { x: -100, y: 0 },
          { x: 100, y: 0 }
        ]
      }))
    }
    const optIn = { ...options, edgeLabelPlacement: 'on-path' as const }
    const labels = placeRenderLabels(routed, measure, optIn).placements.filter(
      (label) => label.ownerType === 'edge'
    )
    expect(labels).toHaveLength(2)
    expect(labels.every((label) => label.status === 'placed')).toBe(true)
    expect(overlap(labels[0].bounds!, labels[1].bounds!)).toBe(true)
    const blocked = placeRenderLabels(
      routed,
      (label) =>
        label.ownerType === 'edge' ? { width: 900, height: 18 } : measure(),
      optIn
    )
    expect(blocked.exhausted).toBeNull()
    expect(
      blocked.placements
        .filter((label) => label.ownerType === 'edge')
        .map((label) => label.status)
    ).toEqual(['conflict', 'conflict'])
  })

  it('tries alternatives around bodies and keeps labels separated', () => {
    const input = snapshot()
    const report = placeRenderLabels(input, measure, options)
    expect(report.placements.every((item) => item.status === 'placed')).toBe(
      true
    )
    const a = report.placements.find((item) => item.ownerId === 'a')!
    expect(a.screenCenter!.y).toBeLessThan(
      worldToScreen(input.viewport, input.nodes[0].position).y
    )
    expect(
      overlap(report.placements[0].bounds!, report.placements[1].bounds!)
    ).toBe(false)
    expect(Object.isFrozen(a.bounds)).toBe(true)
    expect(Object.isFrozen(a.worldCenter)).toBe(true)
    expect(input.labels[0].layoutCenter).toBeUndefined()
    expect(placeRenderLabels(input, measure, options)).toEqual(report)
  })

  it('gives selection first choice without allowing overlap at fixed artifact centers', () => {
    const base = snapshot()
    const input = {
      ...base,
      interaction: { ...base.interaction, selectedNodeIds: ['b'] },
      labels: base.labels.map((label) => ({
        ...label,
        layoutCenter: { x: 100, y: 70 }
      }))
    }
    const report = placeRenderLabels(input, measure, options)
    expect(report.placements[0]).toMatchObject({
      ownerId: 'b',
      status: 'placed',
      worldCenter: { x: 100, y: 70 }
    })
    expect(report.placements[1]).toMatchObject({
      ownerId: 'a',
      status: 'conflict'
    })
    const blocked = placeRenderLabels(
      {
        ...base,
        labels: [{ ...base.labels[0], layoutCenter: { x: 0, y: 0 } }]
      },
      measure,
      options
    )
    expect(blocked.placements[0].status).toBe('conflict')
  })

  it('suppresses hidden owners, honors zoom thresholds and keeps emphasized labels eligible', () => {
    const base = snapshot()
    const input = {
      ...base,
      viewport: { ...base.viewport, zoom: 0.2 },
      nodes: base.nodes.map((node) =>
        node.id === 'b'
          ? { ...node, style: { ...node.style, opacity: 0 } }
          : node
      )
    }
    expect(
      placeRenderLabels(input, measure, {
        ...options,
        minZoom: 0.65
      }).placements.map((item) => item.status)
    ).toEqual(['zoom', 'hidden'])
    const emphasized = placeRenderLabels(
      { ...input, interaction: { ...base.interaction, focusedNodeId: 'a' } },
      measure,
      options
    )
    expect(emphasized.placements[0]).toMatchObject({
      ownerId: 'a',
      status: 'placed'
    })
  })

  it('considers every label of a small service map within the default check limit', () => {
    const count = 20
    const input = snapshot(
      {
        nodes: Array.from({ length: count }, (_, index) => ({
          id: `n${index}`,
          label: `Node ${index}`,
          position: {
            x: (index % 5) * 220 - 440,
            y: Math.floor(index / 5) * 200 - 300
          }
        })),
        edges: Array.from({ length: 30 }, (_, index) => ({
          id: `e${index}`,
          source: `n${index % count}`,
          target: `n${(index + (index < count ? 5 : 6)) % count}`,
          label: `Edge ${index}`,
          // Curves have many short segments.
          attributes: { 'graphora:style': { shape: 'curve-vertical' } }
        }))
      },
      1200
    )
    const small = () => ({ width: 40, height: 14 })
    const report = placeRenderLabels(input, small, options, {
      clipToViewport: false
    })
    expect(report.exhausted).toBeNull()
    expect(report.placements.some((item) => item.status === 'budget')).toBe(
      false
    )
    const placed = report.placements.flatMap((item) => item.bounds ?? [])
    expect(placed.length).toBeGreaterThan(30)
    for (const [index, box] of placed.entries())
      expect(placed.slice(index + 1).some((other) => overlap(box, other))).toBe(
        false
      )
    // Far fewer than one check per label and obstacle.
    expect(report.checks).toBeLessThan(5000)
  })

  it('avoids labels and lines beyond the viewport when clipping is off', () => {
    const input = snapshot({
      nodes: [
        { id: 'a', label: 'A', position: { x: 5000, y: 0 } },
        { id: 'b', label: 'B', position: { x: 5000, y: 58 } },
        { id: 'c', position: { x: 4000, y: 29 } }
      ],
      edges: [{ id: 'ca', source: 'c', target: 'a' }]
    })
    const report = placeRenderLabels(input, measure, options, {
      clipToViewport: false
    })
    const [first, second] = report.placements.map((item) => item.bounds!)
    expect(report.placements.map((item) => item.status)).toEqual([
      'placed',
      'placed'
    ])
    expect(overlap(first, second)).toBe(false)
  })

  it('uses deterministic work exhaustion and explicit time cutoffs', () => {
    const input = snapshot()
    const limited = placeRenderLabels(input, measure, {
      ...options,
      maxPlacementChecks: 1
    })
    expect(limited.checks).toBe(1)
    expect(limited.exhausted).toBe('checks')
    expect(limited.placements.every((item) => item.status === 'budget')).toBe(
      true
    )
    expect(
      placeRenderLabels(input, measure, { ...options, maxPlacementChecks: 1 })
    ).toEqual(limited)
    const timed = placeRenderLabels(input, measure, { maxPlacementMs: 0 })
    expect(timed.checks).toBe(0)
    expect(timed.exhausted).toBe('time')
    expect(timed.placements.every((item) => item.status === 'budget')).toBe(
      true
    )
    expect(() =>
      placeRenderLabels(input, () => ({ width: NaN, height: 10 }), options)
    ).toThrow('Measured')
  })

  it('keeps measured rectangles clear of line, curve, loop and explicit polyline samples', () => {
    for (const kind of ['line', 'curve', 'loop', 'polyline']) {
      const base = snapshot({
        nodes: [
          { id: 'a', position: { x: -100, y: 0 } },
          { id: 'b', position: { x: 100, y: 0 } }
        ],
        edges: [
          {
            id: 'edge',
            source: 'a',
            target: kind === 'loop' ? 'a' : 'b',
            label: 'calls'
          }
        ]
      })
      const input = {
        ...base,
        edges: base.edges.map((edge) => ({
          ...edge,
          style: { ...edge.style, curved: kind === 'curve' },
          ...(kind === 'polyline'
            ? {
                route: [
                  { x: -100, y: 0 },
                  { x: -100, y: 70 },
                  { x: 100, y: 70 },
                  { x: 100, y: 0 }
                ]
              }
            : {})
        }))
      }
      const report = placeRenderLabels(input, measure, options)
      const label = report.placements[0]
      expect(label.status, kind).toBe('placed')
      const geometry = resolveEdgeGeometries(input).get('edge')!
      for (let index = 0; index <= 200; index++) {
        const t = index / 200
        let point
        if (geometry.kind === 'quadratic')
          point = {
            x:
              (1 - t) ** 2 * geometry.source.x +
              2 * t * (1 - t) * geometry.control.x +
              t * t * geometry.target.x,
            y:
              (1 - t) ** 2 * geometry.source.y +
              2 * t * (1 - t) * geometry.control.y +
              t * t * geometry.target.y
          }
        else if (geometry.kind === 'loop') {
          const sweep =
            (geometry.startAngle - geometry.endAngle + Math.PI * 2) %
            (Math.PI * 2)
          const angle = geometry.startAngle - sweep * t
          point = {
            x: geometry.center.x + Math.cos(angle) * geometry.radius,
            y: geometry.center.y + Math.sin(angle) * geometry.radius
          }
        } else {
          const points =
            geometry.kind === 'line'
              ? [geometry.source, geometry.target]
              : geometry.points
          const segment = Math.min(
            points.length - 2,
            Math.floor(t * (points.length - 1))
          )
          const local = t * (points.length - 1) - segment
          point = {
            x:
              points[segment].x +
              local * (points[segment + 1].x - points[segment].x),
            y:
              points[segment].y +
              local * (points[segment + 1].y - points[segment].y)
          }
        }
        const box = label.bounds!
        expect(
          point.x < box.left ||
            point.x > box.right ||
            point.y < box.top ||
            point.y > box.bottom,
          `${kind} at ${t}`
        ).toBe(true)
      }
    }
  })
})
