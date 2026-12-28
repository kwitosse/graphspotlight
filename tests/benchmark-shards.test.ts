import { expect, it } from 'vitest'
import { createPlan, selectShard } from '../benchmarks/sota/plan.mjs'

it('puts every quick benchmark into exactly one shard', () => {
  const plan = createPlan({ quick: true })
  const shards = ['1/3', '2/3', '3/3'].map((shard) => selectShard(plan, shard))
  expect(shards.flat()).toHaveLength(plan.length)
  expect(new Set(shards.flat())).toEqual(new Set(plan))
  expect(shards.every((shard) => shard.length > 0)).toBe(true)
  expect(selectShard(plan, '1/1')).toEqual(plan)
  expect(() => selectShard(plan, '4/3')).toThrow('Expected a shard')
})
