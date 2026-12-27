import { expect, it } from 'vitest'

import { printPlain } from '../packages/renderer/src/print-plain.js'

it('prints different plain values differently, whatever their keys contain', () => {
  const values = [
    { a: 1, b: 2 },
    { 'a=1,1:b': 2 },
    { 'a=n1b': 2 },
    { a: { b: 2 } },
    { a: [1, 2] },
    { a: '1' },
    { a: 1 },
    { a: undefined },
    {},
    []
  ]
  const prints = values.map((value) => printPlain(value))
  expect(prints).not.toContain(null)
  expect(new Set(prints).size).toBe(values.length)
  // The text a value without a length in front of its key would share.
  const [inner] = [printPlain(1)]
  expect(printPlain({ a: 1, b: 1 })).not.toBe(
    printPlain({ [`a=${inner}b`]: 1 })
  )
})
