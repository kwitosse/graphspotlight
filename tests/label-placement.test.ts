import { describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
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
  }
): RenderSnapshot {
  let rendered!: RenderSnapshot
  const engine = createGraphEngine({
    graph,
    viewport: createViewport({ width: 640, height: 360 }),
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
      placeRenderLabels(input, measure, options).placements.map(
        (item) => item.status
      )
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
