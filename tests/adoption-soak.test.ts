import { describe, expect, it } from 'vitest'

import {
  evaluateSoak,
  medianSlope
} from '../benchmarks/adoption/soak-analysis.mjs'

const clean = {
  heapBytes: 4_000_000,
  domNodes: 28,
  jsEventListeners: 0,
  workers: 0,
  hostChildren: 0
}
type Sample = typeof clean & { cycle: number }

function run(
  change: (cycle: number) => Partial<typeof clean> = () => ({}),
  mode: 'lifecycle' | 'session' = 'lifecycle',
  end: Partial<typeof clean> = {}
) {
  const samples: Sample[] = Array.from({ length: 30 }, (_value, index) => ({
    cycle: index + 1,
    ...clean,
    ...change(index + 1)
  }))
  return evaluateSoak({
    baseline: clean,
    samples,
    end: { ...clean, ...end },
    mode,
    warmup: 10,
    maxHeapBytesPerCycle: 32 * 1024
  })
}

describe('long-session soak verdict', () => {
  it('passes a plateau after warm-up growth', () => {
    const result = run((cycle) => ({
      heapBytes: 4_000_000 + Math.min(cycle, 10) * 200_000
    }))
    expect(result).toEqual({ passed: true, problems: [], heapBytesPerCycle: 0 })
  })

  it('fails steady heap growth and names the rate', () => {
    const result = run((cycle) => ({ heapBytes: 4_000_000 + cycle * 50_000 }))
    expect(result.passed).toBe(false)
    expect(result.heapBytesPerCycle).toBe(50_000)
    expect(result.problems[0]).toContain('50000 bytes per cycle')
  })

  it('ignores a single late garbage-collection outlier', () => {
    expect(
      run((cycle) => (cycle === 29 ? { heapBytes: 9_000_000 } : {})).passed
    ).toBe(true)
  })

  it.each(['domNodes', 'jsEventListeners', 'workers'] as const)(
    'fails when %s accumulates in a long session',
    (counter) => {
      const result = run(
        (cycle) => ({ [counter]: clean[counter] + Math.floor(cycle / 15) }),
        'session'
      )
      expect(result.passed).toBe(false)
      expect(result.problems[0]).toContain(`${counter} grew`)
    }
  )

  it('fails a lifecycle that leaves a constant Worker or canvas behind', () => {
    expect(run(() => ({ workers: 1 })).passed).toBe(false)
    expect(run(() => ({ hostChildren: 1 })).passed).toBe(false)
    // A mounted session legitimately keeps its canvas between cycles.
    expect(run(() => ({ hostChildren: 1 }), 'session').passed).toBe(true)
  })

  it.each(['workers', 'hostChildren', 'jsEventListeners'] as const)(
    'fails when %s survive the final dispose',
    (counter) => {
      expect(run(undefined, 'session', { [counter]: 1 }).passed).toBe(false)
    }
  )

  it('refuses a verdict on too few settled cycles', () => {
    const result = evaluateSoak({
      baseline: clean,
      samples: [{ cycle: 11, ...clean }],
      end: clean,
      mode: 'session',
      warmup: 10,
      maxHeapBytesPerCycle: 1
    })
    expect(result.passed).toBe(false)
  })

  it('uses the median of pairwise slopes', () => {
    expect(
      medianSlope([
        { x: 1, y: 0 },
        { x: 2, y: 2 },
        { x: 3, y: 4 }
      ])
    ).toBe(2)
  })
})
