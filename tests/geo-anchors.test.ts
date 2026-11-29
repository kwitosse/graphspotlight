import { describe, expect, it, vi } from 'vitest'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import {
  resolveGeoAnchors,
  MERCATOR_LATITUDE_LIMIT,
  GeoAnchorError,
  type GeoAnchorLimits
} from '@graphspotlight/adapter-maplibre'

const binding = {
  id: 'explicit-wgs84',
  read: (node: { data?: unknown }) => node.data
}
const source = (values: unknown[]) =>
  createGraphStore<unknown>({
    nodes: values.map((data, i) => ({
      id: String(i),
      data,
      position: { x: 1000 + i, y: -2000 - i }
    }))
  }).snapshot()

describe('explicit geographic anchors', () => {
  it.each([
    [0, 0],
    [180, 0],
    [-180, 0],
    [13.405, 52.52],
    [0, MERCATOR_LATITUDE_LIMIT],
    [0, -MERCATOR_LATITUDE_LIMIT]
  ])(
    'accepts declared valid coordinates %s/%s without guessing',
    (longitude, latitude) => {
      const snapshot = source([{ longitude, latitude }])
      const result = resolveGeoAnchors(snapshot, binding)
      expect(result.nodes).toEqual([
        { id: '0', key: '0', status: 'valid', longitude, latitude }
      ])
      expect(result.report.validNodes).toBe(1)
      expect(result.diagnostics).toEqual([])
      expect(snapshot.nodes[0].position).toEqual({ x: 1000, y: -2000 })
    }
  )

  it.each([
    [null, 'missing', 'anchor-absent'],
    [undefined, 'missing', 'anchor-absent'],
    [{ latitude: 0 }, 'missing', 'longitude-missing'],
    [{ longitude: 0 }, 'missing', 'latitude-missing'],
    [{ longitude: null, latitude: 0 }, 'missing', 'longitude-missing'],
    [{ longitude: NaN, latitude: 0 }, 'invalid', 'number'],
    [{ longitude: 0, latitude: Infinity }, 'invalid', 'number'],
    [{ longitude: '0', latitude: 0 }, 'invalid', 'number'],
    [{ longitude: 181, latitude: 0 }, 'invalid', 'wgs84-range'],
    [{ longitude: 0, latitude: -91 }, 'invalid', 'wgs84-range'],
    [[0, 0], 'invalid', 'shape'],
    [{ lng: 0, lat: 0 }, 'invalid', 'shape'],
    [{ longitude: 0, latitude: 0, altitude: 1 }, 'invalid', 'shape'],
    [new Date(), 'invalid', 'shape'],
    [Promise.resolve({ longitude: 0, latitude: 0 }), 'invalid', 'shape']
  ])(
    'diagnoses %j as %s/%s without creating a valid origin',
    (data, status, reason) => {
      const result = resolveGeoAnchors(source([data]), binding)
      expect(result.nodes[0]).toMatchObject({ status, reason })
      expect(result.report.validNodes).toBe(0)
      expect(result.diagnostics[0]).toMatchObject({
        ownerType: 'node',
        id: '0',
        status,
        reason
      })
    }
  )

  it.each([90, -90, MERCATOR_LATITUDE_LIMIT + 0.000001])(
    'distinguishes valid WGS84 latitude %s from Mercator support',
    (latitude) => {
      const result = resolveGeoAnchors(
        source([{ longitude: 0, latitude }]),
        binding
      )
      expect(result.nodes[0]).toEqual({
        id: '0',
        key: '0',
        status: 'unsupported-projection',
        longitude: 0,
        latitude,
        reason: 'mercator-latitude'
      })
      expect(result.report).toMatchObject({
        invalidNodes: 0,
        unsupportedNodes: 1
      })
    }
  )

  it('requires explicit axes and never claims to detect two swapped valid values', () => {
    const coords = { longitude: 52.52, latitude: 13.405 }
    expect(resolveGeoAnchors(source([coords]), binding).nodes[0]).toMatchObject(
      { status: 'valid', ...coords }
    )
  })

  it('does not execute coordinate accessors or read inherited values', () => {
    const getter = vi.fn(() => 0),
      data = { latitude: 0 }
    Object.defineProperty(data, 'longitude', { get: getter, enumerable: true })
    const inherited = Object.create({ longitude: 0, latitude: 0 })
    const result = resolveGeoAnchors(source([data, inherited]), binding)
    expect(getter).not.toHaveBeenCalled()
    expect(result.nodes.map((node) => node.status)).toEqual([
      'invalid',
      'invalid'
    ])
    expect(result.nodes[0]).toMatchObject({ reason: 'coordinate-accessor' })
  })

  it('reports a thrown mapping without retaining its exception or hiding other anchors', () => {
    const error = new Error('private source information')
    const result = resolveGeoAnchors(
      source([1, { longitude: 0, latitude: 0 }]),
      {
        id: 'throwing-reader',
        read(node) {
          if (node.id === '0') throw error
          return node.data
        }
      }
    )
    expect(result.nodes[0]).toMatchObject({
      status: 'invalid',
      reason: 'mapper-threw'
    })
    expect(result.report).toMatchObject({ invalidNodes: 1, validNodes: 1 })
    expect(JSON.stringify(result)).not.toContain(error.message)
  })

  it('keeps original zero/empty/prototype IDs, self-loops and parallel edges; omits only geographic eligibility', () => {
    const store = createGraphStore({
      nodes: [
        { id: 0, data: { longitude: 0, latitude: 0 } },
        { id: '', data: { longitude: 1, latitude: 1 } },
        { id: '__proto__' }
      ],
      edges: [
        { id: 'one', source: 0, target: '' },
        { id: 'two', source: 0, target: '', directed: false },
        { id: 'loop', source: '', target: '' },
        { id: 'unlocated', source: '', target: '__proto__' }
      ]
    })
    const before = store.snapshot()
    const result = resolveGeoAnchors(before, binding)
    expect(result.eligibleEdgeKeys).toEqual(['one', 'two', 'loop'])
    expect(result.nodes.map((node) => node.id)).toEqual([0, '', '__proto__'])
    expect(result.report).toMatchObject({
      validNodes: 2,
      missingNodes: 1,
      eligibleEdges: 3,
      omittedEdges: 1
    })
    expect(result.diagnostics[1]).toMatchObject({
      ownerType: 'edge',
      id: 'unlocated',
      reason: 'endpoint-anchor'
    })
    expect(store.snapshot().version).toBe(before.version)
    expect(store.snapshot().nodes).toBe(before.nodes)
    expect(store.snapshot().edges).toBe(before.edges)
  })

  it('retains only deeply immutable detached scalars, leaving opaque app data mutable', () => {
    const data = {
      location: { longitude: 2, latitude: 3 },
      opaque: new Map([['key', new Date()]])
    }
    const snapshot = source([data])
    const result = resolveGeoAnchors(snapshot, {
      id: 'nested-explicit',
      read: () => data.location
    })
    data.location.latitude = 4
    data.opaque.set('new', new Date())
    expect(result.nodes[0]).toMatchObject({ latitude: 3 })
    expect(Object.isFrozen(data)).toBe(false)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.nodes)).toBe(true)
    expect(Object.isFrozen(result.nodes[0])).toBe(true)
    expect(Object.isFrozen(result.report)).toBe(true)
    expect(Object.isFrozen(result.diagnostics)).toBe(true)
    expect(Object.isFrozen(result.eligibleEdgeKeys)).toBe(true)
    expect(snapshot.nodes[0].data).toBe(data)
  })

  it('truncates diagnostic samples explicitly while preserving total outcomes', () => {
    const result = resolveGeoAnchors(source([null, null, null]), binding, {
      limits: { maxDiagnosticItems: 1 }
    })
    expect(result.nodes).toHaveLength(3)
    expect(result.diagnostics).toHaveLength(1)
    expect(Object.isFrozen(result.diagnostics[0])).toBe(true)
    expect(result.report).toMatchObject({
      diagnosticCount: 3,
      diagnosticsTruncated: true,
      missingNodes: 3
    })
  })

  it.each([
    { maxNodes: 0 },
    { maxNodes: 100001 },
    { maxEdges: Infinity },
    { maxDiagnosticItems: 1001 },
    { maxIdentityUnits: 8388609 },
    { maxEdges: 1.5 }
  ])('rejects invalid limits %j before calling a mapper', (limits) => {
    const read = vi.fn()
    expect(() =>
      resolveGeoAnchors(source([null]), { id: 'limited', read }, { limits })
    ).toThrow(GeoAnchorError)
    expect(read).not.toHaveBeenCalled()
  })

  it('bounds source scans/identities before callbacks, without partial results', () => {
    const read = vi.fn()
    for (const [snapshot, limits] of [
      [source([null, null]), { maxNodes: 1 }],
      [source([null, null]), { maxIdentityUnits: 1 }]
    ] as const) {
      expect(() =>
        resolveGeoAnchors(
          snapshot,
          { id: 'limited', read },
          { limits: limits as GeoAnchorLimits }
        )
      ).toThrow(GeoAnchorError)
    }
    expect(read).not.toHaveBeenCalled()
  })

  it('bounds actual edges and individual identities before readers run', () => {
    const read = vi.fn()
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'one', source: 'a', target: 'b' },
        { id: 'two', source: 'b', target: 'a' }
      ]
    }).snapshot()
    expect(() =>
      resolveGeoAnchors(
        graph,
        { id: 'edge-limit', read },
        { limits: { maxEdges: 1 } }
      )
    ).toThrowError(expect.objectContaining({ kind: 'limit' }))
    const longId = createGraphStore({
      nodes: [{ id: 'a'.repeat(4097) }]
    }).snapshot()
    expect(() =>
      resolveGeoAnchors(longId, { id: 'id-limit', read })
    ).toThrowError(expect.objectContaining({ kind: 'limit' }))
    expect(read).not.toHaveBeenCalled()
  })

  it('captures binding identity before an app reader mutates its configuration', () => {
    const mutable = {
      id: 'initial',
      read() {
        mutable.id = 'changed'
        return { longitude: 0, latitude: 0 }
      }
    }
    const result = resolveGeoAnchors(source([null]), mutable)
    expect(result.bindingId).toBe('initial')
    expect(mutable.id).toBe('changed')
  })

  it('aborts stale mapping after a source mutation instead of returning a partial geographic result', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a', data: { longitude: 0, latitude: 0 } }]
    })
    const captured = store.snapshot()
    expect(() =>
      resolveGeoAnchors(
        captured,
        {
          id: 'racing',
          read(node) {
            store.addNode({ id: 'b' })
            return node.data
          }
        },
        { isCurrent: () => store.getVersion() === captured.version }
      )
    ).toThrowError(expect.objectContaining({ kind: 'stale' }))
    expect(store.snapshot().nodes.map((node) => node.id)).toEqual(['a', 'b'])
  })

  it('checks the guard before callbacks and after the final eligibility phase', () => {
    const read = vi.fn()
    expect(() =>
      resolveGeoAnchors(
        source([null]),
        { id: 'stale', read },
        {
          isCurrent: () => {
            throw Error('retired')
          }
        }
      )
    ).toThrowError(expect.objectContaining({ kind: 'stale' }))
    expect(read).not.toHaveBeenCalled()
    const guard = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
    expect(() =>
      resolveGeoAnchors(source([]), binding, { isCurrent: guard })
    ).toThrowError(expect.objectContaining({ kind: 'stale' }))
    expect(guard).toHaveBeenCalledTimes(2)
  })

  it('does not read getter configuration or accept unknown/ambiguous configuration fields', () => {
    const getter = vi.fn(() => binding.read)
    const input = { id: 'get-reader' }
    Object.defineProperty(input, 'read', { get: getter })
    expect(() =>
      resolveGeoAnchors(source([]), input as unknown as typeof binding)
    ).toThrow(GeoAnchorError)
    expect(getter).not.toHaveBeenCalled()
    expect(() =>
      resolveGeoAnchors(source([]), {
        ...binding,
        guessing: true
      } as typeof binding)
    ).toThrow(GeoAnchorError)
  })

  it('rejects noncanonical forged source identities and endpoints before mapping', () => {
    const canonical = source([null])
    const read = vi.fn()
    const forged = {
      ...canonical,
      nodes: [{ ...canonical.nodes[0], key: 'other' }]
    } as GraphSnapshot
    expect(() =>
      resolveGeoAnchors(forged, { id: 'no-forgery', read })
    ).toThrowError(expect.objectContaining({ kind: 'input' }))
    expect(read).not.toHaveBeenCalled()
  })
})
