import { describe, expect, it } from 'vitest'
import {
  devices,
  locate,
  sceneFor
} from '../examples/vanilla/local-floor-plan/plan.js'

describe('local workshop plan', () => {
  it('maps measured metres to the two drawn controls and an independent interior point', () => {
    for (const floor of ['ground', 'upper']) {
      for (const [east, north, x, y] of [
        [0, 0, -100, 50],
        [20, 10, 100, -50],
        [7, 3, -30, 20]
      ]) {
        expect(locate({ floor, east, north })).toEqual({
          floor,
          position: { x, y }
        })
      }
    }
  })
  it('keeps missing, unknown, non-finite and out-of-footprint records unplaced', () => {
    expect(locate()).toEqual({ reason: 'Location missing' })
    expect(locate({ floor: 'roof', east: 1, north: 2 })).toEqual({
      reason: 'Unknown floor'
    })
    for (const east of [NaN, Infinity])
      expect(locate({ floor: 'ground', east, north: 0 })).toEqual({
        reason: 'Coordinates must be finite'
      })
    for (const [east, north] of [
      [-0.1, 1],
      [20.1, 1],
      [0, -0.1],
      [0, 10.1]
    ])
      expect(locate({ floor: 'upper', east, north })).toEqual({
        reason: 'Outside the 20 × 10 m plan'
      })
  })
  it('retains original endpoint identities and topology positions across floor changes', () => {
    const source = JSON.stringify(devices)
    const topology = sceneFor('topology')
    const ground = sceneFor('ground')
    const upper = sceneFor('upper')
    expect(ground.nodes.map((n) => n.id)).toEqual(['inlet', 'relay'])
    expect(upper.nodes.map((n) => n.id)).toEqual(['monitor', 'fan'])
    expect(ground.edges).toEqual([
      { id: 'inlet-relay', source: 'inlet', target: 'relay' }
    ])
    expect(upper.edges).toEqual([
      { id: 'monitor-fan', source: 'monitor', target: 'fan' }
    ])
    expect(topology.edges).toContainEqual({
      id: 'relay-monitor',
      source: 'relay',
      target: 'monitor'
    })
    expect(topology.nodes).toHaveLength(6)
    expect(topology.edges).toHaveLength(5)
    expect(ground.nodes[0].position).toEqual(upper.nodes[1].position)
    expect(sceneFor('topology')).toEqual(topology)
    expect(JSON.stringify(devices)).toBe(source)
  })
})
