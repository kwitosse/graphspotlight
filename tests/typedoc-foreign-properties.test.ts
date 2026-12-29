import { ReflectionKind } from 'typedoc'
import { describe, expect, it } from 'vitest'

import { isForeign } from '../scripts/typedoc-foreign-properties.mjs'

const check = (files: readonly string[], parent = ReflectionKind.Interface) =>
  isForeign(
    {
      getSymbolFromReflection: () => ({
        declarations: files.map((fileName) => ({
          getSourceFile: () => ({ fileName })
        }))
      })
    },
    {
      kindOf: (kinds: ReflectionKind[]) =>
        kinds.includes(ReflectionKind.Property),
      parent: { kindOf: (kind: ReflectionKind) => kind === parent }
    }
  )

describe('properties of other packages in the API reference', () => {
  const html = '/repo/node_modules/@types/react/index.d.ts'
  const own = '/repo/packages/react/src/graph-table.ts'

  it('leaves out what only another package declares', () => {
    expect(check([html])).toBe(true)
  })

  it('keeps own properties, also those that replace a foreign one', () => {
    expect(check([own])).toBe(false)
    expect(check([html, own])).toBe(false)
    expect(check([])).toBe(false)
  })

  it('keeps the members of everything but interfaces', () => {
    expect(check([html], ReflectionKind.Class)).toBe(false)
  })
})
