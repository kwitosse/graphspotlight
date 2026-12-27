import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import {
  customizations,
  type Customization
} from '../benchmarks/sota/browser/customizations'
import { countLines } from '../benchmarks/sota/count-lines.mjs'

const source = readFileSync(
  new URL('../benchmarks/sota/browser/customizations.ts', import.meta.url),
  'utf8'
)

describe('ten typical customizations', () => {
  it('use only the main entry of public packages', () => {
    const packages = [...source.matchAll(/from '([^']+)'/g)].map(
      ([, name]) => name
    )
    expect(new Set(packages)).toEqual(
      new Set([
        '@graphspotlight/core',
        '@graphspotlight/engine',
        '@graphspotlight/renderer'
      ])
    )
    expect(source).not.toMatch(/\bas any\b|@ts-|\[['"]_/)
  })

  it('stay short', () => {
    const lines = countLines(source)
    const { plain, ...ten } = customizations
    expect(plain()).toEqual({} satisfies Customization)
    expect(Object.keys(lines)).toEqual(Object.keys(ten))
    expect(Object.keys(ten)).toHaveLength(10)
    for (const count of Object.values(lines)) {
      expect(count).toBeGreaterThan(5)
      expect(count).toBeLessThanOrEqual(40)
    }
  })
})
