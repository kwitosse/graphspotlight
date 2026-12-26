import { describe, expect, it } from 'vitest'
import {
  parseOtlp,
  readSpans,
  type OtlpSpan
} from '../examples/react/service-map/src/otlp'
import {
  assumeCapacities,
  computeLoads,
  loadHealth
} from '../examples/react/service-map/src/load'
import {
  createSampleTraces,
  incidentStart,
  sampleCapacities
} from '../examples/react/service-map/src/sample'
import { placeOutline } from '../examples/react/service-map/src/outline'
import {
  buildServiceMap,
  exampleCall,
  traceSteps,
  waitingShare,
  findOrigin,
  inWindow,
  measure,
  percentile,
  splitTime
} from '../examples/react/service-map/src/service-map'

const sample = createSampleTraces()
const map = buildServiceMap(readSpans([sample]))
const windows = splitTime(map, 6)

function span(spanId: string, more: Partial<OtlpSpan> = {}): OtlpSpan {
  return {
    traceId: 't1',
    spanId,
    name: spanId,
    kind: 2,
    startTimeUnixNano: '1772532000000000000',
    endTimeUnixNano: '1772532000250000000',
    ...more
  }
}
function document(spans: Record<string, OtlpSpan[]>) {
  return {
    resourceSpans: Object.entries(spans).map(([name, list]) => ({
      resource: {
        attributes: [{ key: 'service.name', value: { stringValue: name } }]
      },
      scopeSpans: [{ spans: list }]
    }))
  }
}

describe('reading OTLP', () => {
  it('keeps sub-millisecond precision in durations', () => {
    const [read] = parseOtlp(
      JSON.stringify(
        document({ a: [span('a', { endTimeUnixNano: '1772532000001500000' })] })
      )
    )
    expect(read?.duration).toBeCloseTo(1.5, 3)
  })
  it('reads one JSON document per line', () => {
    const lines = [document({ a: [span('a')] }), document({ b: [span('b')] })]
    const text = lines.map((line) => JSON.stringify(line)).join('\n') + '\n'
    expect(parseOtlp(text).map(({ service }) => service)).toEqual(['a', 'b'])
  })
  it('names the broken line and rejects files without spans', () => {
    expect(() => parseOtlp('{"resourceSpans":[]}\nnope')).toThrow('Line 2')
    expect(() => parseOtlp('{}')).toThrow('no OTLP trace spans')
  })
})

describe('building the map', () => {
  it('joins client and server spans and adds uninstrumented peers', () => {
    const { peers, connections } = buildServiceMap(
      readSpans([
        document({
          a: [
            span('root'),
            span('out', { parentSpanId: 'root', kind: 3 }),
            span('sql', {
              parentSpanId: 'root',
              kind: 3,
              attributes: [
                { key: 'db.system.name', value: { stringValue: 'postgresql' } },
                { key: 'db.namespace', value: { stringValue: 'main' } }
              ]
            })
          ],
          b: [span('in', { parentSpanId: 'out' })]
        })
      ])
    )
    expect(peers.map(({ id }) => id).sort()).toEqual([
      'database:main',
      'service:a',
      'service:b'
    ])
    expect(connections.map(({ id }) => id).sort()).toEqual([
      'service:a > database:main',
      'service:a > service:b'
    ])
  })
  it('follows span links to batch consumers and survives parent cycles', () => {
    const linked = buildServiceMap(
      readSpans([
        document({
          a: [span('send', { kind: 4 })],
          b: [
            span('batch', {
              traceId: 't2',
              kind: 5,
              links: [{ traceId: 't1', spanId: 'send' }]
            })
          ]
        })
      ])
    )
    expect(linked.connections).toMatchObject([
      { async: true, source: 'service:a' }
    ])
    const cyclic = readSpans([
      document({
        a: [span('x', { parentSpanId: 'y' }), span('y', { parentSpanId: 'x' })]
      })
    ])
    expect(() => buildServiceMap(cyclic)).not.toThrow()
  })
  it('ignores orphaned parents instead of inventing a caller', () => {
    const spans = readSpans([
      document({ a: [span('a', { parentSpanId: 'missing' })] })
    ])
    const { connections, traces } = buildServiceMap(spans)
    expect(connections).toEqual([])
    expect(traces).toHaveLength(1)
  })
  it('uses nearest-rank percentiles', () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2)
    expect(percentile([1, 2, 3, 4], 0.95)).toBe(4)
    expect(percentile([], 0.95)).toBe(0)
  })
})

describe('the sample incident', () => {
  const metrics = (id: string, index: number) => {
    const window = windows[index]!
    const calls = (map.calls.get(id) ?? []).filter(({ trace }) =>
      inWindow(trace, window)
    )
    return measure(calls, window)
  }
  it('is the same on every run', () => {
    expect(createSampleTraces()).toEqual(sample)
  })
  it('starts between two windows and affects only checkout', () => {
    expect(windows).toHaveLength(6)
    expect(windows[3]?.start).toBe(incidentStart)
    for (const id of [
      'service:payment',
      'service:checkout',
      'external:cards.example'
    ]) {
      expect(metrics(id, 2).health, id).toBe('healthy')
      expect(metrics(id, 5).health, id).toBe('failing')
    }
    expect(metrics('service:catalog', 5).health).toBe('healthy')
  })
  it('traces failures to the card processor', () => {
    const traces = map.traces.filter((trace) => inWindow(trace, windows[5]!))
    const origin = findOrigin(traces)
    expect(origin?.peerId).toBe('external:cards.example')
    expect(origin!.count / origin!.failed).toBeGreaterThan(0.9)
  })
  it('shows where callers wait', () => {
    const last = new Map(
      [...map.calls].map(([id, list]) => [
        id,
        list.filter(({ trace }) => inWindow(trace, windows[5]!))
      ])
    )
    const share = (id: string) =>
      waitingShare(
        map.connections.find((item) => item.id === id)!,
        last
      )
    expect(share('service:payment > external:cards.example')).toBeGreaterThan(
      0.9
    )
    expect(share('service:payment > database:payments-db')).toBeLessThan(0.05)
    expect(share('service:orders > service:shipping (async)')).toBeUndefined()
  })
  it('replays a failed trace up to the card processor', () => {
    const id = 'service:payment > external:cards.example'
    const steps = traceSteps(map, exampleCall(map.calls.get(id)!)!.trace)
    expect(steps[0]?.connection).toBe(
      'service:storefront > service:api-gateway'
    )
    expect(steps.at(-1)).toMatchObject({
      connection: id,
      path: [
        'service:storefront > service:api-gateway',
        'service:api-gateway > service:checkout',
        'service:checkout > service:payment',
        id
      ]
    })
  })
  it('fills the card processor first when traffic grows', () => {
    const window = windows[5]!
    const metrics = new Map(
      map.connections.map(({ id }) => {
        const calls = (map.calls.get(id) ?? []).filter(({ trace }) =>
          inWindow(trace, window)
        )
        return [id, measure(calls, window)]
      })
    )
    const capacities = assumeCapacities(map, windows, sampleCapacities)
    const full = (traffic: number) =>
      [...computeLoads(map.connections, metrics, capacities, traffic)]
        .filter(([, load]) => load.share > 1)
        .map(([id]) => id)
    expect(Object.keys(sampleCapacities).sort()).toEqual(
      map.connections.map(({ id }) => id).sort()
    )
    expect(full(1)).toEqual([])
    expect(full(1.35)).toEqual(['service:payment > external:cards.example'])
    expect(full(3).length).toBeGreaterThan(8)
  })
  it('assumes twice the peak when no capacity is known', () => {
    const id = 'service:storefront > service:api-gateway'
    const peak = Math.max(
      ...windows.map(
        (window) =>
          map.calls.get(id)!.filter(({ trace }) => inWindow(trace, window))
            .length / 5
      )
    )
    expect(assumeCapacities(map, windows).get(id)).toBe(Math.round(peak * 2))
    expect([0.5, 0.8, 1, 1.01].map(loadHealth)).toEqual([
      'healthy',
      'slow',
      'slow',
      'failing'
    ])
  })
})

describe('phone outline', () => {
  const place = (edges: [string, string][]) => {
    const ids = [...new Set(edges.flat())]
    return placeOutline(
      ids,
      edges.map(([source, target]) => ({ source, target }))
    )
  }

  it('gives every service of the sample its own spot', () => {
    const { places, rows } = placeOutline(
      map.peers.map(({ id }) => id),
      map.connections
    )
    const spots = [...places.values()].map(
      ({ row, beside }) => `${row} ${beside}`
    )
    expect(places.size).toBe(map.peers.length)
    expect(new Set(spots).size).toBe(spots.length)
    expect(rows).toBeLessThan(map.peers.length)
  })

  it('puts ends next to their caller and indents the rest', () => {
    const { places, rows } = place([
      ['web', 'cart'],
      ['web', 'cache'],
      ['cart', 'db'],
      ['cart', 'bank']
    ])
    expect(places.get('cache')).toEqual({ row: 0, depth: 0, beside: true })
    expect(places.get('cart')).toEqual({ row: 1, depth: 1, beside: false })
    expect(places.get('bank')).toEqual({ row: 2, depth: 0, beside: true })
    expect(rows).toBe(3)
  })

  it('places services that call each other in a circle', () => {
    expect(
      place([
        ['a', 'b'],
        ['b', 'a'],
        ['b', 'b']
      ]).places.size
    ).toBe(2)
  })

  it('reads a very long chain', () => {
    const chain = Array.from(
      { length: 20_000 },
      (_, index): [string, string] => [`s${index}`, `s${index + 1}`]
    )
    expect(place(chain).rows).toBe(20_000)
  })
})
