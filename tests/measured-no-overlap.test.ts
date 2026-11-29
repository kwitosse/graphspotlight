import { describe, expect, it } from 'vitest'

import { createGraphStore, type GraphBounds } from '@graphspotlight/core'
import {
  applyMeasuredNoOverlap,
  applyNoOverlap,
  type LayoutGeometrySnapshot,
  type LayoutNodePosition,
  type LayoutResult
} from '@graphspotlight/layouts'

type NodeBox = LayoutGeometrySnapshot['nodes'][number]

function candidate(
  positions: readonly LayoutNodePosition[],
  provenance?: LayoutGeometrySnapshot['provenance']
): LayoutResult {
  return {
    positions,
    bounds: null,
    ...(provenance === undefined ? {} : { provenance })
  }
}

function geometryFor(
  snapshot: ReturnType<ReturnType<typeof createGraphStore>['snapshot']>,
  boxes: Readonly<
    Record<
      string,
      {
        readonly width: number
        readonly height: number
        readonly padding?: Partial<NodeBox['padding']>
      }
    >
  >
): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 'test-theme',
      metricsRevision: 3
    },
    nodes: snapshot.nodes.flatMap((node) => {
      const box = boxes[String(node.id)]
      if (box === undefined) return []
      return [
        {
          id: node.id,
          key: node.key,
          size: { width: box.width, height: box.height },
          padding: {
            top: box.padding?.top ?? 0,
            right: box.padding?.right ?? 0,
            bottom: box.padding?.bottom ?? 0,
            left: box.padding?.left ?? 0
          }
        }
      ]
    }),
    labels: []
  }
}

function obstacle(
  position: LayoutNodePosition,
  geometry: LayoutGeometrySnapshot
): GraphBounds {
  const measured = geometry.nodes.find((node) => node.key === position.key)
  const size = measured?.size ?? { width: 0, height: 0 }
  const padding = measured?.padding ?? {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  }
  const minX = position.position.x - size.width / 2 - padding.left
  const minY = position.position.y - size.height / 2 - padding.top
  const maxX = position.position.x + size.width / 2 + padding.right
  const maxY = position.position.y + size.height / 2 + padding.bottom
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  }
}

function expectNoPositiveAreaOverlap(
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot
): void {
  const boxes = result.positions.map((position) => obstacle(position, geometry))
  for (let first = 0; first < boxes.length; first += 1) {
    for (let second = first + 1; second < boxes.length; second += 1) {
      const a = boxes[first]
      const b = boxes[second]
      if (a.width === 0 || a.height === 0 || b.width === 0 || b.height === 0) {
        continue
      }
      expect(
        a.maxX <= b.minX ||
          b.maxX <= a.minX ||
          a.maxY <= b.minY ||
          b.maxY <= a.minY
      ).toBe(true)
    }
  }
}

describe('measured no-overlap pass', () => {
  it('separates mixed wide, tall, small, and asymmetrically padded rectangles', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'wide' }, { id: 'tall' }, { id: 'small' }, { id: 'large' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      wide: { width: 140, height: 24, padding: { left: 9, right: 3 } },
      tall: { width: 24, height: 150, padding: { top: 4, bottom: 12 } },
      small: { width: 18, height: 18 },
      large: {
        width: 90,
        height: 70,
        padding: { top: 5, right: 15, bottom: 11, left: 7 }
      }
    })
    const input = candidate(
      [...snapshot.nodes].reverse().map((node, index) => ({
        id: node.id,
        key: node.key,
        position: { x: index * 4, y: index * 3 }
      }))
    )

    const separated = applyMeasuredNoOverlap(snapshot, input, geometry, {
      maxIterations: 32,
      maxPairChecks: 20_000
    })

    expect(separated.diagnostics).toMatchObject({
      status: 'separated',
      residualOverlaps: 0,
      workLimitReached: false
    })
    expect(separated.result.positions.map((item) => item.id)).toEqual([
      'large',
      'small',
      'tall',
      'wide'
    ])
    expectNoPositiveAreaOverlap(separated.result, geometry)

    const boxes = separated.result.positions.map((item) =>
      obstacle(item, geometry)
    )
    expect(separated.result.bounds).toEqual({
      minX: Math.min(...boxes.map((box) => box.minX)),
      minY: Math.min(...boxes.map((box) => box.minY)),
      maxX: Math.max(...boxes.map((box) => box.maxX)),
      maxY: Math.max(...boxes.map((box) => box.maxY)),
      width:
        Math.max(...boxes.map((box) => box.maxX)) -
        Math.min(...boxes.map((box) => box.minX)),
      height:
        Math.max(...boxes.map((box) => box.maxY)) -
        Math.min(...boxes.map((box) => box.minY))
    })
  })

  it('resolves coincident centers deterministically', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      a: { width: 40, height: 40 },
      b: { width: 40, height: 40 },
      c: { width: 40, height: 40 }
    })
    const input = candidate(
      snapshot.nodes.map((node) => ({
        id: node.id,
        key: node.key,
        position: { x: 0, y: 0 }
      }))
    )

    const first = applyMeasuredNoOverlap(snapshot, input, geometry, {
      maxIterations: 24
    })
    const second = applyMeasuredNoOverlap(snapshot, input, geometry, {
      maxIterations: 24
    })

    expect(first).toEqual(second)
    expect(first.diagnostics.status).toBe('separated')
    expectNoPositiveAreaOverlap(first.result, geometry)
  })

  it('uses per-side padding and accepts touching boundaries', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'left' }, { id: 'right' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      left: {
        width: 20,
        height: 100,
        padding: { left: 2, right: 30 }
      },
      right: {
        width: 20,
        height: 100,
        padding: { left: 10, right: 4 }
      }
    })
    const input = candidate([
      {
        id: snapshot.nodes[0].id,
        key: snapshot.nodes[0].key,
        position: { x: 0, y: 0 }
      },
      {
        id: snapshot.nodes[1].id,
        key: snapshot.nodes[1].key,
        position: { x: 60, y: 0 }
      }
    ])

    const output = applyMeasuredNoOverlap(snapshot, input, geometry)
    const left = obstacle(output.result.positions[0], geometry)
    const right = obstacle(output.result.positions[1], geometry)

    expect(output.diagnostics.status).toBe('separated')
    expect(left.maxX).toBe(right.minX)
    expect(output.result.positions).toEqual(input.positions)
  })

  it('leaves already separated positions unchanged', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      a: { width: 20, height: 20 },
      b: { width: 20, height: 20 }
    })
    const input = candidate([
      { id: 'a', key: snapshot.nodes[0].key, position: { x: -20, y: 0 } },
      { id: 'b', key: snapshot.nodes[1].key, position: { x: 20, y: 0 } }
    ])

    const output = applyMeasuredNoOverlap(snapshot, input, geometry)

    expect(output.result.positions).toEqual(input.positions)
    expect(output.diagnostics).toMatchObject({
      status: 'separated',
      iterations: 0,
      moves: 0,
      residualOverlaps: 0
    })
  })

  it('treats missing geometry and zero-area obstacles as non-repelling points', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'measured' }, { id: 'zero' }, { id: 'missing' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      measured: { width: 80, height: 40 },
      zero: { width: 0, height: 0 }
    })
    const input = candidate(
      snapshot.nodes.map((node) => ({
        id: node.id,
        key: node.key,
        position: { x: 0, y: 0 }
      }))
    )

    const output = applyMeasuredNoOverlap(snapshot, input, geometry)

    expect(output.result.positions).toEqual(input.positions)
    expect(output.diagnostics.status).toBe('separated')
    expect(output.result.bounds).toEqual({
      minX: -40,
      minY: -20,
      maxX: 40,
      maxY: 20,
      width: 80,
      height: 40
    })
  })

  it('does not mutate inputs and freezes provenance, output, and diagnostics', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      a: { width: 20, height: 20 },
      b: { width: 20, height: 20 }
    })
    const input = candidate(
      snapshot.nodes.map((node) => ({
        id: node.id,
        key: node.key,
        position: { x: 0, y: 0 }
      })),
      geometry.provenance
    )
    const beforeInput = structuredClone(input)
    const beforeGeometry = structuredClone(geometry)

    const output = applyMeasuredNoOverlap(snapshot, input, geometry)

    expect(input).toEqual(beforeInput)
    expect(geometry).toEqual(beforeGeometry)
    expect(output.result.provenance).toEqual(geometry.provenance)
    expect(Object.isFrozen(output)).toBe(true)
    expect(Object.isFrozen(output.result)).toBe(true)
    expect(Object.isFrozen(output.result.provenance)).toBe(true)
    expect(Object.isFrozen(output.diagnostics)).toBe(true)
  })

  it('requires geometry view provenance to match a structural layout snapshot view', () => {
    const sourceSnapshot = createGraphStore({
      nodes: [{ id: 'a' }]
    }).snapshot()
    const positions = sourceSnapshot.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      position: { x: 0, y: 0 }
    }))
    const sourceGeometry = geometryFor(sourceSnapshot, {
      a: { width: 20, height: 20 }
    })
    const viewSnapshot = {
      ...sourceSnapshot,
      view: { id: 'filtered-services', version: 7 }
    }
    const viewGeometry = {
      ...sourceGeometry,
      provenance: {
        ...sourceGeometry.provenance,
        view: viewSnapshot.view
      }
    }

    const output = applyMeasuredNoOverlap(
      viewSnapshot,
      candidate(positions, viewGeometry.provenance),
      viewGeometry
    )

    expect(output.result.provenance).toEqual(viewGeometry.provenance)
    expect(Object.isFrozen(output.result.provenance?.view)).toBe(true)
    expect(() =>
      applyMeasuredNoOverlap(sourceSnapshot, candidate(positions), viewGeometry)
    ).toThrow(/geometry view/)
    expect(() =>
      applyMeasuredNoOverlap(
        { ...viewSnapshot, view: { ...viewSnapshot.view, version: 8 } },
        candidate(positions),
        viewGeometry
      )
    ).toThrow(/geometry view/)
  })

  it('reports residual overlap at zero iterations and unknown residuals at the work limit', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      a: { width: 20, height: 20 },
      b: { width: 20, height: 20 }
    })
    const input = candidate(
      snapshot.nodes.map((node) => ({
        id: node.id,
        key: node.key,
        position: { x: 0, y: 0 }
      }))
    )

    expect(
      applyMeasuredNoOverlap(snapshot, input, geometry, {
        maxIterations: 0,
        maxPairChecks: 1
      }).diagnostics
    ).toEqual({
      status: 'residual-overlap',
      iterations: 0,
      pairChecks: 1,
      moves: 0,
      residualOverlaps: 1,
      workLimitReached: false
    })
    expect(
      applyMeasuredNoOverlap(snapshot, input, geometry, {
        maxPairChecks: 0
      }).diagnostics
    ).toEqual({
      status: 'work-limit',
      iterations: 0,
      pairChecks: 0,
      moves: 0,
      residualOverlaps: null,
      workLimitReached: true
    })
  })

  it('rejects incomplete, stale, invalid, artifact-bearing, and ill-configured inputs', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    }).snapshot()
    const geometry = geometryFor(snapshot, {
      a: { width: 20, height: 20 },
      b: { width: 20, height: 20 }
    })
    const complete = candidate(
      snapshot.nodes.map((node) => ({
        id: node.id,
        key: node.key,
        position: { x: 0, y: 0 }
      }))
    )

    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        candidate(complete.positions.slice(0, 1)),
        geometry
      )
    ).toThrow(/one candidate position/)
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        candidate([complete.positions[0], complete.positions[0]]),
        geometry
      )
    ).toThrow(/duplicate node key/)
    expect(() =>
      applyMeasuredNoOverlap(snapshot, complete, {
        ...geometry,
        provenance: { ...geometry.provenance, graphVersion: 99 }
      })
    ).toThrow(/graph version/)
    expect(() =>
      applyMeasuredNoOverlap(snapshot, complete, {
        ...geometry,
        nodes: [{ ...geometry.nodes[0], id: 'unknown' }]
      })
    ).toThrow(/unknown node/)
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        candidate([
          complete.positions[0],
          {
            ...complete.positions[1],
            position: { x: Number.NaN, y: 0 }
          }
        ]),
        geometry
      )
    ).toThrow(/must be finite/)
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        { ...complete, edgeRoutes: { mode: 'clear' } },
        geometry
      )
    ).toThrow(/artifact updates/)
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        { ...complete, labelPlacements: { mode: 'clear' } },
        geometry
      )
    ).toThrow(/artifact updates/)
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        candidate(complete.positions, {
          ...geometry.provenance,
          metricsRevision: 4
        }),
        geometry
      )
    ).toThrow(/provenance/)
    expect(() =>
      applyMeasuredNoOverlap(snapshot, complete, geometry, {
        maxIterations: -1
      })
    ).toThrow(RangeError)
    expect(() =>
      applyMeasuredNoOverlap(snapshot, complete, geometry, {
        maxPairChecks: Number.MAX_SAFE_INTEGER + 1
      })
    ).toThrow(RangeError)
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        {
          ...complete,
          bounds: {
            minX: 0,
            minY: 0,
            maxX: Number.POSITIVE_INFINITY,
            maxY: 0,
            width: Number.POSITIVE_INFINITY,
            height: 0
          }
        },
        geometry
      )
    ).toThrow(/candidate bounds maxX must be finite/)
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        {
          ...complete,
          bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 2, height: 1 }
        },
        geometry
      )
    ).toThrow(/candidate bounds are inconsistent/)
  })

  it('rejects obstacle and complete-result bounds that overflow', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    }).snapshot()
    const positions = snapshot.nodes.map((node, index) => ({
      id: node.id,
      key: node.key,
      position: { x: index === 0 ? -Number.MAX_VALUE : Number.MAX_VALUE, y: 0 }
    }))

    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        candidate(positions),
        geometryFor(snapshot, {})
      )
    ).toThrow(/result bounds width must be finite/)

    const extremePositions = snapshot.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      position: { x: Number.MAX_VALUE, y: 0 }
    }))
    expect(() =>
      applyMeasuredNoOverlap(
        snapshot,
        candidate(extremePositions),
        geometryFor(snapshot, {
          a: { width: Number.MAX_VALUE, height: 1 },
          b: { width: 1, height: 1 }
        })
      )
    ).toThrow(/obstacle bounds/)
  })

  it('keeps legacy point-distance results and types unchanged', () => {
    const legacy = applyNoOverlap(
      {
        positions: [
          { id: 'a', key: 'a', position: { x: 0, y: 0 } },
          { id: 'b', key: 'b', position: { x: 0, y: 0 } }
        ],
        bounds: null
      },
      { minimumDistance: 20, iterations: 1 }
    )

    expect(legacy).toEqual({
      positions: [
        { id: 'a', key: 'a', position: { x: -9.5, y: 0 } },
        { id: 'b', key: 'b', position: { x: 9.5, y: 0 } }
      ],
      bounds: {
        minX: -9.5,
        minY: 0,
        maxX: 9.5,
        maxY: 0,
        width: 19,
        height: 0
      }
    })
  })
})
