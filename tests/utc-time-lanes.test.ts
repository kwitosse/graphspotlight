import { createGraphEngine } from '@graphspotlight/engine'
import { describe, expect, it } from 'vitest'
import { createTimeLaneGraph } from '../apps/storybook/src/recipes/utc-time-lanes.js'

describe('fixed UTC time-lane recipe', () => {
  const events = [
    { id: 'start', label: 'Start', lane: 'entry', at: '2026-04-14T00:00:00Z' },
    { id: 'z', label: 'Z', lane: 'work', at: '2026-04-14T06:00:00.000Z' },
    { id: 'a', label: 'A', lane: 'work', at: '2026-04-14T06:00:00Z' },
    {
      id: 'other-lane',
      label: 'Release',
      lane: 'release',
      at: '2026-04-14T06:00:00Z'
    },
    { id: 'next', label: 'Next', lane: 'work', at: '2026-04-14T06:30:00Z' },
    {
      id: 'next-day',
      label: 'Next day',
      lane: 'release',
      at: '2026-04-15T00:00:00Z'
    },
    { id: 'without-time', label: 'Undated', lane: 'entry' },
    {
      id: 'zone-less',
      label: 'Zone-less',
      lane: 'entry',
      at: '2026-04-14T04:00:00'
    },
    {
      id: 'offset',
      label: 'Offset',
      lane: 'entry',
      at: '2026-04-14T04:00:00+01:00'
    },
    {
      id: 'invalid-hour',
      label: 'Rollover',
      lane: 'entry',
      at: '2026-04-14T24:00:00Z'
    },
    {
      id: 'invalid-day',
      label: 'Invalid date',
      lane: 'entry',
      at: '2026-04-31T00:00:00Z'
    },
    {
      id: 'end',
      label: 'Exclusive end',
      lane: 'work',
      at: '2026-04-16T00:00:00Z'
    },
    {
      id: 'outside-lane',
      label: 'Unknown lane',
      lane: 'other',
      at: '2026-04-14T01:00:00Z'
    }
  ]
  const links = [
    { id: 'synchronous', source: 'a', target: 'z' },
    { id: 'reverse', source: 'next-day', target: 'a' },
    { id: 'not-placed', source: 'without-time', target: 'next' },
    { id: 'forward', source: 'a', target: 'next' }
  ]

  it('uses elapsed UTC time and stable ID-ordered rows at equal times', () => {
    const prepared = createTimeLaneGraph(events, links)
    expect(
      createTimeLaneGraph([...events].reverse(), [...links].reverse())
    ).toEqual(prepared)
    const positions = new Map(
      prepared.graph.nodes.map((node) => [node.id, node.position!])
    )
    expect(positions.get('start')!.x).toBe(0)
    expect(positions.get('a')!.x).toBe(216)
    expect(positions.get('z')!.x).toBe(216)
    expect(positions.get('z')!.y - positions.get('a')!.y).toBe(44)
    expect(positions.get('other-lane')!.x).toBe(216)
    expect(positions.get('other-lane')!.y).toBeGreaterThan(
      positions.get('z')!.y
    )
    expect(positions.get('next')!.x - positions.get('a')!.x).toBe(18)
    expect(positions.get('next-day')!.x).toBe(864)
  })

  it('leaves unplaceable records outside the axis and retains backward and synchronous edge IDs', () => {
    const { graph, diagnostics } = createTimeLaneGraph(events, links)
    expect(
      diagnostics.filter((item) => item.kind === 'event').map((item) => item.id)
    ).toEqual([
      'end',
      'invalid-day',
      'invalid-hour',
      'offset',
      'outside-lane',
      'without-time',
      'zone-less'
    ])
    expect(diagnostics).toContainEqual({
      kind: 'dependency',
      id: 'not-placed',
      message: 'not-placed is unplaced: an endpoint has no position.'
    })
    expect(diagnostics).toContainEqual({
      kind: 'dependency',
      id: 'reverse',
      message: 'Next day → A runs backward in UTC.'
    })
    expect(graph.edges).toEqual([
      { ...links[3], directed: true, data: { backward: false } },
      { ...links[1], directed: true, data: { backward: true } },
      { ...links[0], directed: true, data: { backward: false } }
    ])
  })

  it('refuses duplicate source identities and dependencies with unknown endpoints', () => {
    expect(() =>
      createTimeLaneGraph(
        [...events, { ...events[0]!, at: '2026-04-15T00:00:00Z' }],
        links
      )
    ).toThrow('Invalid or repeated event ID: "start".')
    expect(() => createTimeLaneGraph(events, [...links, links[0]!])).toThrow(
      'Invalid or repeated dependency ID: "synchronous".'
    )
    expect(() =>
      createTimeLaneGraph(events, [
        { id: 'missing', source: 'start', target: 'wrong' }
      ])
    ).toThrow('Dependency "missing" refers to an unknown event.')
  })

  it('filters using the Engine projection without changing source geometry or the camera', () => {
    const { graph } = createTimeLaneGraph(events, links)
    const engine = createGraphEngine({ graph })
    try {
      const source = engine.snapshot()
      const viewport = engine.getViewport()
      const nextDay = Date.UTC(2026, 3, 15)
      const dayOne = engine.setViewFilters([
        {
          kind: 'node-filter',
          id: 'first-day',
          predicate: (node) => node.data!.atMs < nextDay
        }
      ])
      expect(dayOne.ok).toBe(true)
      expect(engine.viewSnapshot().edges.map((edge) => edge.id)).toEqual([
        'forward',
        'synchronous'
      ])
      expect(engine.viewSnapshot().nodes).toEqual(
        source.nodes.filter((node) => node.id !== 'next-day')
      )
      expect(engine.getViewport()).toEqual(viewport)
      expect(engine.snapshot()).toEqual(source)
      engine.setViewFilters([])
      expect(engine.viewSnapshot().nodes).toEqual(source.nodes)
      expect(engine.viewSnapshot().edges).toEqual(source.edges)
    } finally {
      engine.destroy()
    }
  })
})
