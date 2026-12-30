import { globSync, readFileSync } from 'node:fs'

import { transformSync } from 'esbuild'
import { expect, it } from 'vitest'

// One character outside of Latin-1 makes a browser store the whole file with two
// bytes per character. esbuild escapes them in strings, but not in expressions.
it('needs one byte per character for the code of the library', () => {
  const files = globSync('packages/*/src/**/*.ts')
  expect(files.length).toBeGreaterThan(100)
  const wide = files.filter((file) =>
    /[^\0-\xff]/.test(
      transformSync(readFileSync(file, 'utf8'), {
        loader: 'ts',
        minify: true
      }).code
    )
  )
  expect(wide).toEqual([])
})
