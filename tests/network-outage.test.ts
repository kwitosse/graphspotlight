import { describe, expect, it } from 'vitest'
import {
  analyzeNetwork,
  sourceSnapshot,
  type Outage
} from '../apps/storybook/src/recipes/network-outage-model.js'

describe('network outage example', () => {
  const scenarios = [
    {
      outage: null,
      minutes: 2,
      throughput: 7,
      route: ['sa', 'at'],
      reachesD: true
    },
    {
      outage: 'sa',
      minutes: 5,
      throughput: 3,
      route: ['sb', 'bt'],
      reachesD: false
    },
    {
      outage: 'at',
      minutes: 5,
      throughput: 3,
      route: ['sb', 'bt'],
      reachesD: true
    }
  ] satisfies Array<{
    outage: Outage
    minutes: number
    throughput: number
    route: string[]
    reachesD: boolean
  }>

  it.each(scenarios)(
    'separates reachability, time and throughput for outage $outage',
    ({ outage, minutes, throughput, route, reachesD }) => {
      const { targets } = analyzeNetwork(outage)
      expect(targets.T).toMatchObject({
        reachable: true,
        route: { totalWeight: minutes, edgeIds: route },
        throughput
      })
      if (reachesD) {
        expect(targets.D).toMatchObject({
          reachable: true,
          route: { totalWeight: 2, edgeIds: ['sa', 'ad'] },
          throughput: 1
        })
      } else {
        expect(targets.D.reachable).toBe(false)
        expect(targets.D.route).toBeNull()
        expect(targets.D.throughput).toBe(0)
      }
    }
  )

  it('leaves the canonical network unchanged when changing and resetting outages', () => {
    const original = structuredClone(sourceSnapshot())
    const baseline = analyzeNetwork(null)
    analyzeNetwork('sa')
    analyzeNetwork('at')
    expect(analyzeNetwork(null)).toEqual(baseline)
    expect(sourceSnapshot()).toEqual(original)
  })
})
