import { describe, expect, it } from 'vitest'
import { assertSiteBudget, SITE_LIMIT_BYTES } from '../scripts/site-budget.mjs'

describe('standalone site size limit', () => {
  it('accepts exactly 200 MiB and rejects one additional byte', () => {
    expect(SITE_LIMIT_BYTES).toBe(200 * 1024 * 1024)
    expect(() => assertSiteBudget(SITE_LIMIT_BYTES)).not.toThrow()
    expect(() => assertSiteBudget(SITE_LIMIT_BYTES + 1)).toThrow(
      'limit is 200 MiB'
    )
  })

  it('rejects invalid byte counts rather than passing an invalid archive', () => {
    for (const size of [-1, 0.5, Infinity, NaN])
      expect(() => assertSiteBudget(size)).toThrow('nonnegative safe integer')
  })
})
