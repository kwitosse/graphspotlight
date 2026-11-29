import { describe, expect, it } from 'vitest'
import { checkFixedFamily } from '../scripts/release-policy.mjs'

const family = () => [
  { name: '@graphspotlight/core', version: '0.0.0' },
  {
    name: '@graphspotlight/engine',
    version: '0.0.0',
    dependencies: { '@graphspotlight/core': 'workspace:*' }
  }
]
describe('fixed package release family', () => {
  it('accepts the development and a coordinated prerelease family', () => {
    expect(checkFixedFamily(family()).version).toBe('0.0.0')
    expect(
      checkFixedFamily(
        family().map((item) => ({ ...item, version: '0.1.0-alpha.0' }))
      ).version
    ).toBe('0.1.0-alpha.0')
  })
  it('rejects a partial version bump', () => {
    const items = family()
    items[1].version = '0.1.0-alpha.0'
    expect(() => checkFixedFamily(items)).toThrow('mismatch')
  })
  it('rejects missing family dependencies and independently pinned workspace ranges', () => {
    expect(() => checkFixedFamily(family().slice(1))).toThrow(
      'missing family member'
    )
    const items = family()
    items[1].dependencies!['@graphspotlight/core'] = '^0.0.0'
    expect(() => checkFixedFamily(items)).toThrow('fixed family')
  })
  it('rejects empty, duplicate and invalid-version inventories', () => {
    expect(() => checkFixedFamily([])).toThrow('empty')
    expect(() => checkFixedFamily([family()[0], family()[0]])).toThrow(
      'Duplicate'
    )
    expect(() =>
      checkFixedFamily([{ name: '@graphspotlight/core', version: 'dev' }])
    ).toThrow('SemVer')
  })
})
