import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  captureSavedView,
  createGraphEngine,
  parseSavedView,
  restoreSavedView
} from '@graphspotlight/engine'
import {
  buildTemporalIndex,
  createTemporalFilterCodec,
  createTemporalFilters,
  createTemporalIndexCache,
  decodeTemporalState,
  encodeTemporalState,
  evaluateTemporalMembership,
  eventsInQuery,
  parseInstant,
  readLifetime,
  readTemporalFilterState,
  type TemporalFilterState
} from '../examples/shared/temporal-window.js'
import {
  events,
  infrastructureGraph
} from '../examples/vanilla/temporal-infrastructure/src/data.js'

const t = (value: string) => {
  const parsed = parseInstant(value)
  if (typeof parsed !== 'number') throw new Error(`fixture ${value}`)
  return parsed
}
const at = (value: string, undated: 'hide' | 'show' = 'hide') =>
  ({
    query: { mode: 'instant', at: t(value) },
    undated
  }) satisfies TemporalFilterState
const range = (from: string, to: string) =>
  ({
    query: { mode: 'range', from: t(from), to: t(to) },
    undated: 'hide'
  }) satisfies TemporalFilterState
const source = () => ({ version: 7, ...infrastructureGraph() })

describe('temporal window instants', () => {
  it('reads dates as UTC midnight and honours explicit offsets', () => {
    expect(parseInstant('2024-03-15')).toBe(Date.UTC(2024, 2, 15))
    expect(parseInstant('2024-03-15T06:00:00Z')).toBe(Date.UTC(2024, 2, 15, 6))
    expect(parseInstant('2020-02-01T00:00:00+01:00')).toBe(
      Date.UTC(2020, 0, 31, 23)
    )
    expect(parseInstant('2020-02-01T00:00:00.5-02:30')).toBe(
      Date.UTC(2020, 1, 1, 2, 30, 0, 500)
    )
  })

  it('rejects ambiguous local times, numbers and impossible dates', () => {
    expect(parseInstant('2021-05-01T08:00')).toBe('ambiguous-zone')
    expect(parseInstant(1_700_000_000)).toBe('invalid-time')
    expect(parseInstant('2023-02-30')).toBe('invalid-time')
    expect(parseInstant('2023-01-01T24:00:00Z')).toBe('invalid-time')
    expect(parseInstant('2023-01-01T10:00:00+25:00')).toBe('invalid-time')
    expect(parseInstant('15.03.2024')).toBe('invalid-time')
  })

  it('distinguishes missing, open and empty lifetimes', () => {
    expect(readLifetime({})).toEqual({
      ok: false,
      issue: 'missing-start',
      field: 'validFrom'
    })
    expect(readLifetime({ validFrom: null })).toEqual({
      ok: true,
      lifetime: { start: -Infinity, end: Infinity }
    })
    expect(readLifetime({ validFrom: '2020-01-01', validTo: null })).toEqual({
      ok: true,
      lifetime: { start: Date.UTC(2020, 0, 1), end: Infinity }
    })
    expect(
      readLifetime({ validFrom: '2020-01-01', validTo: '2020-01-01' })
    ).toEqual({ ok: false, issue: 'empty-interval' })
    expect(readLifetime({ validFrom: '2020-01-01', validTo: 'soon' })).toEqual({
      ok: false,
      issue: 'invalid-time',
      field: 'validTo'
    })
  })
})

describe('temporal membership', () => {
  it('uses half-open boundaries: a replacement never overlaps or leaves a gap', () => {
    const before = evaluateTemporalMembership(
      source(),
      at('2022-03-15T05:59:59.999Z')
    )
    const exact = evaluateTemporalMembership(
      source(),
      at('2022-03-15T06:00:00Z')
    )
    expect(before.visibleNodeIds).toContain('cab-a1')
    expect(before.visibleNodeIds).not.toContain('cab-a2')
    expect(exact.visibleNodeIds).not.toContain('cab-a1')
    expect(exact.visibleNodeIds).toContain('cab-a2')
    expect(exact.visibleEdgeIds).toContain('north-a2')
    expect(exact.visibleEdgeIds).not.toContain('north-a1')
  })

  it('clips edges to their endpoints and flags data issues as fixtures', () => {
    const index = buildTemporalIndex(source())
    expect(index.edges.get('north-a1')).toEqual({
      kind: 'dated',
      lifetime: {
        start: Date.UTC(2018, 3, 1),
        end: Date.UTC(2022, 2, 15, 6)
      },
      clipped: true
    })
    expect(index.issues).toEqual([
      {
        itemType: 'node',
        id: 'cab-k7',
        issue: 'missing-start',
        field: 'validFrom'
      },
      {
        itemType: 'node',
        id: 'cab-x9',
        issue: 'ambiguous-zone',
        field: 'validFrom'
      },
      { itemType: 'edge', id: 'a1-d1', issue: 'no-common-lifetime' },
      { itemType: 'edge', id: 'b1-ring', issue: 'empty-interval' },
      {
        itemType: 'edge',
        id: 'c1-a2',
        issue: 'invalid-time',
        field: 'validTo'
      },
      { itemType: 'edge', id: 'north-a1', issue: 'endpoint-clipped' }
    ])
    expect(index.domain).toEqual({
      start: Date.UTC(2018, 0, 1),
      end: Date.UTC(2025, 5, 30)
    })
  })

  it('returns the same membership and understandable counts for the same source and time', () => {
    const first = evaluateTemporalMembership(
      source(),
      at('2023-08-14T13:20:00Z')
    )
    const second = evaluateTemporalMembership(
      source(),
      at('2023-08-14T13:20:00Z')
    )
    expect(second).toEqual(first)
    expect(first.visibleNodeIds).toEqual([
      'cab-a2',
      'cab-b1',
      'cab-c1',
      'cab-d1',
      'cab-e1',
      'dc-west',
      'pop-harbour',
      'pop-north',
      'pop-south'
    ])
    expect(first.nodes).toEqual({
      total: 13,
      visible: 9,
      outsideTime: 2,
      undated: 2
    })
    expect(first.edges).toEqual({
      total: 17,
      visible: 9,
      outsideTime: 3,
      undated: 3,
      endpointHidden: 2
    })
  })

  it('keeps undated items visible only when asked, and still counts them', () => {
    const shown = evaluateTemporalMembership(
      source(),
      at('2023-08-14T13:20:00Z', 'show')
    )
    expect(shown.visibleNodeIds).toEqual(
      expect.arrayContaining(['cab-k7', 'cab-x9'])
    )
    expect(shown.visibleEdgeIds).toEqual(
      expect.arrayContaining(['harbour-k7', 'south-x9', 'c1-a2'])
    )
    // Undated edges still need both endpoints: Cabinet A1 is gone by 2023.
    expect(shown.visibleEdgeIds).not.toContain('b1-ring')
    expect(shown.visibleEdgeIds).not.toContain('a1-d1')
    expect(shown.nodes.undated).toBe(2)
  })

  it('treats a range as overlap of [from, to)', () => {
    const touching = evaluateTemporalMembership(
      source(),
      range('2024-01-01', '2024-06-01')
    )
    // C1 ends exactly at 2024-01-01, so it does not overlap [2024-01-01, …).
    expect(touching.visibleNodeIds).not.toContain('cab-c1')
    const earlier = evaluateTemporalMembership(
      source(),
      range('2023-12-31', '2024-06-01')
    )
    expect(earlier.visibleNodeIds).toContain('cab-c1')
    expect(() =>
      evaluateTemporalMembership(source(), range('2024-01-01', '2024-01-01'))
    ).toThrow(RangeError)
  })

  it('lists events on the same time base', () => {
    expect(
      eventsInQuery(events, at('2022-03-15T06:00:00Z').query).map((e) => e.id)
    ).toEqual(['ev-a2'])
    expect(
      eventsInQuery(events, range('2024-01-01', '2025-01-20').query).map(
        (e) => e.id
      )
    ).toEqual(['ev-c1', 'ev-east'])
  })
})

describe('temporal filters in the engine', () => {
  const engine = () =>
    createGraphEngine({ store: createGraphStore(infrastructureGraph()) })

  it('produces the same visible view as the pure membership', () => {
    const graph = engine()
    const cache = createTemporalIndexCache()
    for (const state of [
      at('2019-01-01'),
      at('2023-08-14T13:20:00Z'),
      at('2023-08-14T13:20:00Z', 'show'),
      range('2020-01-01', '2026-01-01')
    ]) {
      graph.setViewFilters(createTemporalFilters(state, cache))
      const view = graph.viewSnapshot()
      const pure = evaluateTemporalMembership(graph.snapshot(), state)
      expect(view.nodes.map((node) => node.id).sort()).toEqual(
        pure.visibleNodeIds
      )
      expect(view.edges.map((edge) => edge.id).sort()).toEqual(
        pure.visibleEdgeIds
      )
    }
    graph.destroy()
  })

  it('scrubbing keeps source positions, camera and hidden selection', () => {
    const graph = engine()
    const cache = createTemporalIndexCache()
    graph.setViewFilters(
      createTemporalFilters(at('2023-08-14T13:20:00Z'), cache)
    )
    graph.setInteractionState({ selectedNodeIds: ['cab-c1'] })
    const camera = graph.getViewport()
    const positions = JSON.stringify(graph.snapshot().nodes)
    const version = graph.snapshot().version
    graph.updateViewFilter(
      'time-nodes',
      createTemporalFilters(at('2025-01-01'), cache)[0]
    )
    graph.updateViewFilter(
      'time-edges',
      createTemporalFilters(at('2025-01-01'), cache)[1]
    )
    expect(graph.viewSnapshot().nodes.map((node) => node.id)).not.toContain(
      'cab-c1'
    )
    expect(graph.getInteractionState().selectedNodeIds).toEqual(['cab-c1'])
    const [nodes, edges] = createTemporalFilters(
      at('2023-08-14T13:20:00Z'),
      cache
    )
    graph.setViewFilters([nodes, edges])
    expect(graph.viewSnapshot().nodes.map((node) => node.id)).toContain(
      'cab-c1'
    )
    expect(graph.getInteractionState().selectedNodeIds).toEqual(['cab-c1'])
    expect(graph.getViewport()).toEqual(camera)
    expect(JSON.stringify(graph.snapshot().nodes)).toBe(positions)
    expect(graph.snapshot().version).toBe(version)
    graph.destroy()
  })

  it('round-trips through the saved-view codec and rejects invalid configs', () => {
    const graph = engine()
    const cache = createTemporalIndexCache()
    const { codec, filterCodecIds } = createTemporalFilterCodec(cache)
    const state = range('2021-01-01T00:00:00+01:00', '2022-03-15T06:00:00Z')
    graph.setViewFilters(createTemporalFilters(state, cache))
    graph.setInteractionState({ selectedNodeIds: ['cab-a1'] })
    const saved = captureSavedView(graph, { codecs: [codec], filterCodecIds })
    expect(saved.filters).toEqual([
      {
        id: 'time-nodes',
        codecId: 'example.temporal-window.v1',
        enabled: true,
        config: {
          version: 1,
          mode: 'range',
          from: '2020-12-31T23:00:00.000Z',
          to: '2022-03-15T06:00:00.000Z',
          undated: 'hide'
        }
      },
      expect.objectContaining({ id: 'time-edges' })
    ])
    const expected = graph.viewSnapshot().nodes.map((node) => node.id)
    graph.setViewFilters(createTemporalFilters(at('2025-01-01'), cache))
    const json = JSON.stringify(saved)
    restoreSavedView(graph, parseSavedView(json), {
      codecs: [codec],
      filterCodecIds
    })
    expect(graph.viewSnapshot().nodes.map((node) => node.id)).toEqual(expected)
    const restored = graph.getViewConfiguration().filters[0]!
    expect(readTemporalFilterState(restored)).toEqual(state)
    expect(graph.getInteractionState().selectedNodeIds).toEqual(['cab-a1'])
    graph.destroy()
  })

  it('decodes only canonical, complete time configs', () => {
    const state = at('2023-08-14T13:20:00Z')
    expect(decodeTemporalState(encodeTemporalState(state))).toEqual(state)
    for (const config of [
      { version: 1, mode: 'instant', at: '2023-08-14T13:20', undated: 'hide' },
      { version: 1, mode: 'instant', at: '2023-08-14', undated: 'maybe' },
      { version: 2, mode: 'instant', at: '2023-08-14', undated: 'hide' },
      {
        version: 1,
        mode: 'range',
        from: '2024-01-01',
        to: '2023-01-01',
        undated: 'hide'
      },
      {
        version: 1,
        mode: 'instant',
        at: '2023-08-14',
        undated: 'hide',
        extra: true
      }
    ])
      expect(() => decodeTemporalState(config)).toThrow()
  })
})
