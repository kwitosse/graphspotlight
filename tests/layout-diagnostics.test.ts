import { describe, expect, it } from 'vitest'
import {
  diagnoseLayout,
  type LayoutDiagnosticsInput,
  type LayoutNodePosition
} from '@graphspotlight/layouts'

const provenance = {
  graphVersion: 7,
  styleRevision: 'bodies-1',
  metricsRevision: 2,
  view: { id: 'visible', version: 1 }
}
const zeroPadding = { top: 0, right: 0, bottom: 0, left: 0 }
const node = (id: string | number, x: number, y = 0): LayoutNodePosition => ({
  id,
  key: `${typeof id}:${id}`,
  position: { x, y }
})
function fixture(
  positions = [node('fixed-api', 0), node('new-service', 5)]
): LayoutDiagnosticsInput {
  return {
    positions,
    expectedProvenance: provenance,
    baseline: positions,
    hardPinKeys: positions.map((p) => p.key),
    unchangedKeys: [],
    geometry: {
      units: 'world',
      provenance,
      nodes: positions.map((p) => ({
        id: p.id,
        key: p.key,
        size: { width: 10, height: 10 },
        padding: zeroPadding
      })),
      labels: []
    },
    routes: { provenance, items: [] },
    labels: { provenance, items: [] }
  }
}

describe('bounded read-only layout diagnostics', () => {
  it('explains a pinned overlap with original IDs without mutating its input or retaining opaque values', () => {
    const input = fixture()
    Object.assign(input.positions[0], { data: { secret: 'must not leave' } })
    const before = JSON.stringify(input)
    const report = diagnoseLayout(input)
    expect(report.pins).toMatchObject({
      status: 'satisfied',
      max: 0,
      median: 0
    })
    expect(report.overlaps).toMatchObject({
      status: 'conflicting',
      violations: 1,
      area: 50,
      examples: [{ ids: ['fixed-api', 'new-service'] }]
    })
    expect(report.bounds.value).toEqual({
      minX: -5,
      minY: -5,
      maxX: 10,
      maxY: 5,
      width: 15,
      height: 10
    })
    expect(JSON.stringify(input)).toBe(before)
    expect(JSON.stringify(report)).not.toContain('secret')
    expect(JSON.stringify(report)).not.toContain('position')
    expect(Object.isFrozen(report.overlaps.examples[0].ids)).toBe(true)
    provenance.view.version++
    expect(report.provenance.view?.version).toBe(1)
    provenance.view.version--
  })
  it('reports exact pin drift and unchanged displacement with typed IDs', () => {
    const input = fixture([node(1, 3, 4), node('1', 0, 10)])
    const report = diagnoseLayout({
      ...input,
      baseline: [node(1, 0), node('1', 0)],
      unchangedKeys: input.positions.map((p) => p.key)
    })
    expect(report.pins).toMatchObject({
      status: 'conflicting',
      max: 10,
      median: 7.5,
      violations: 2
    })
    expect(report.unchanged.examples.map((e) => e.ids[0])).toEqual([1, '1'])
  })
  it('never turns missing baseline, body, label or stale revision evidence into success', () => {
    const input = fixture()
    const report = diagnoseLayout({
      ...input,
      baseline: [node('fixed-api', 0)],
      geometry: {
        ...input.geometry!,
        provenance: { ...provenance, metricsRevision: 9 }
      }
    })
    for (const rule of [
      report.pins,
      report.bounds,
      report.overlaps,
      report.edgeBody,
      report.labelCoverage
    ]) {
      expect(rule.status).toBe('unsupported')
      expect(rule.violations).toBeNull()
    }
    expect(
      diagnoseLayout({
        positions: input.positions,
        expectedProvenance: provenance
      }).pins.max
    ).toBeNull()
  })
  it('compares every provenance dimension, including absent versus present views', () => {
    const input = fixture()
    for (const stale of [
      { ...provenance, graphVersion: 99 },
      { ...provenance, styleRevision: 'changed' },
      { ...provenance, metricsRevision: 99 },
      { ...provenance, view: { id: 'other', version: 1 } },
      { ...provenance, view: { id: 'visible', version: 2 } },
      { ...provenance, view: undefined }
    ]) {
      const report = diagnoseLayout({
        ...input,
        geometry: { ...input.geometry!, provenance: stale }
      })
      expect(report.overlaps.status).toBe('unsupported')
      expect(report.labelCoverage.ratio).toBeNull()
    }
  })
  it('evaluates immutable inputs and admits route point counts before inspecting them', () => {
    const input = fixture()
    const freeze = (value: unknown): void => {
      if (value !== null && typeof value === 'object') {
        Object.values(value).forEach(freeze)
        Object.freeze(value)
      }
    }
    const frozenInput = structuredClone(input)
    freeze(frozenInput)
    expect(diagnoseLayout(frozenInput).overlaps.violations).toBe(1)
    const points = new Array(10000)
    Object.defineProperty(points, 0, {
      get() {
        throw new Error('must not inspect route points')
      }
    })
    expect(() =>
      diagnoseLayout(
        {
          ...input,
          routes: {
            provenance,
            items: [
              {
                route: { id: 'e', key: 'e', kind: 'polyline', points },
                sourceKey: input.positions[0].key,
                targetKey: input.positions[1].key
              }
            ]
          }
        },
        { maxItems: 100 }
      )
    ).toThrow('maxItems')
  })
  it('keeps observed conflicts separate from unknown totals and late checks', () => {
    const input = fixture([node('a', 0), node('b', 0), node('c', 0)])
    const report = diagnoseLayout(
      { ...input, hardPinKeys: [], unchangedKeys: [] },
      { maxChecks: 4 }
    )
    expect(report.checks).toBe(4)
    expect(report.workLimitReached).toBe(true)
    expect(report.overlaps).toMatchObject({
      status: 'conflicting',
      complete: false,
      observedViolations: 1,
      violations: null,
      area: null,
      observedArea: 100
    })
    expect(report.labelCoverage.status).toBe('satisfied') // explicitly empty scope requires no checks
    const zero = diagnoseLayout(input, { maxChecks: 0 })
    expect(zero.pins).toMatchObject({
      status: 'unknown',
      max: null,
      median: null,
      observedMax: null
    })
    expect(zero.overlaps.status).toBe('unknown')
  })
  it('does not claim an exact median when pin checks truncate after proven drift', () => {
    const input = fixture([node('a', 3), node('b', 9)])
    const report = diagnoseLayout(
      { ...input, baseline: [node('a', 0), node('b', 0)] },
      { maxChecks: 1 }
    )
    expect(report.pins).toMatchObject({
      status: 'conflicting',
      complete: false,
      max: null,
      median: null,
      observedMax: 3,
      observedMedian: 3,
      violations: null
    })
  })
  it('uses asymmetric padding, excludes touching and zero-area bodies, and sums pair intersections', () => {
    const input = fixture([node('a', 0), node('b', 10), node('point', 0)])
    expect(
      diagnoseLayout({
        ...input,
        geometry: {
          ...input.geometry!,
          nodes: input.geometry!.nodes.map((n, i) =>
            i === 2 ? { ...n, size: { width: 0, height: 0 } } : n
          )
        }
      }).overlaps.violations
    ).toBe(0)
    const padded = diagnoseLayout({
      ...fixture(),
      geometry: {
        ...fixture().geometry!,
        nodes: fixture().geometry!.nodes.map((n, i) =>
          i === 0 ? { ...n, padding: { ...zeroPadding, right: 2 } } : n
        )
      }
    })
    expect(padded.overlaps.area).toBe(70)
    expect(
      diagnoseLayout(fixture([node('a', 0), node('b', 0), node('c', 0)]))
        .overlaps.area
    ).toBe(300)
  })
  it('proves supplied orthogonal edge/body conflicts with original IDs and endpoint exemptions', () => {
    const input = fixture([
      node('source', 0),
      node('obstacle', 20),
      node('target', 40)
    ])
    const routes = {
      provenance,
      items: [
        {
          route: {
            id: 'depends-on',
            key: 'e',
            kind: 'polyline' as const,
            points: [
              { x: 0, y: 0 },
              { x: 40, y: 0 }
            ]
          },
          sourceKey: 'string:source',
          targetKey: 'string:target'
        }
      ]
    }
    expect(diagnoseLayout({ ...input, routes }).edgeBody).toMatchObject({
      status: 'conflicting',
      violations: 1,
      examples: [{ ids: ['depends-on', 'obstacle'] }]
    })
    expect(
      diagnoseLayout({
        ...input,
        routes: { ...routes, provenance: { ...provenance, graphVersion: 6 } }
      }).edgeBody.status
    ).toBe('unsupported')
    const diagonal = fixture([node('source', 0), node('target', 40, 40)])
    expect(
      diagnoseLayout({
        ...diagonal,
        routes: {
          ...routes,
          items: [
            {
              ...routes.items[0],
              route: {
                ...routes.items[0].route,
                points: [
                  { x: 0, y: 0 },
                  { x: 40, y: 40 }
                ]
              }
            }
          ]
        }
      }).edgeBody.status
    ).toBe('unsupported')
  })
  it('distinguishes missing label placement, wrong owners, stale evidence and incomplete coverage', () => {
    const input = fixture()
    const label = {
      id: 'api-label',
      ownerType: 'node' as const,
      ownerId: 'fixed-api',
      ownerKey: 'string:fixed-api',
      size: { width: 30, height: 12 },
      padding: zeroPadding
    }
    const withLabel = {
      ...input,
      geometry: { ...input.geometry!, labels: [label] }
    }
    expect(diagnoseLayout(withLabel).labelCoverage.observedPlaced).toBe(0)
    expect(diagnoseLayout(withLabel).labelCoverage).toMatchObject({
      status: 'conflicting',
      ratio: 0,
      examples: [{ ids: ['fixed-api'], labelId: 'api-label' }]
    })
    const placed = {
      id: label.id,
      ownerType: label.ownerType,
      ownerId: label.ownerId,
      ownerKey: label.ownerKey,
      center: { x: 0, y: 0 }
    }
    expect(
      diagnoseLayout({ ...withLabel, labels: { provenance, items: [placed] } })
        .labelCoverage.ratio
    ).toBe(1)
    expect(
      diagnoseLayout({
        ...withLabel,
        labels: { provenance, items: [{ ...placed, ownerId: 'wrong' }] }
      }).labelCoverage.ratio
    ).toBe(0)
    expect(
      diagnoseLayout({ ...withLabel, labels: undefined }).labelCoverage.status
    ).toBe('unsupported')
    expect(
      diagnoseLayout(withLabel, { maxChecks: 5 }).labelCoverage
    ).toMatchObject({ status: 'unknown', ratio: null })
  })
  it('bounds admission before inspecting oversized entries; caps examples independently', () => {
    const input = fixture()
    const bad = new Array(10000)
    Object.defineProperty(bad, 0, {
      get() {
        throw new Error('must not inspect')
      }
    })
    expect(() =>
      diagnoseLayout({ ...input, positions: bad }, { maxItems: 10 })
    ).toThrow('maxItems')
    expect(
      diagnoseLayout(fixture([node('a', 0), node('b', 0), node('c', 0)]), {
        maxExamples: 1
      }).overlaps
    ).toMatchObject({
      violations: 3,
      examplesTruncated: true,
      examples: [{ ids: ['a', 'b'] }]
    })
    for (const value of [-1, Infinity, NaN, 0.5])
      expect(() => diagnoseLayout(input, { maxChecks: value })).toThrow()
  })
  it('rejects ambiguous identity, nonfinite positions and derived arithmetic overflow', () => {
    const input = fixture()
    expect(() =>
      diagnoseLayout({
        ...input,
        positions: [node('same', 0), node('same', 4)]
      })
    ).toThrow('unique')
    expect(() =>
      diagnoseLayout({ ...input, positions: [node('a', NaN)] })
    ).toThrow()
    expect(() =>
      diagnoseLayout({
        ...fixture([node('a', Number.MAX_VALUE), node('b', -Number.MAX_VALUE)]),
        baseline: [node('a', -Number.MAX_VALUE), node('b', 0)]
      })
    ).toThrow('overflow')
  })
})
