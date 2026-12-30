import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { describe, expect, it } from 'vitest'

const packagesDirectory = fileURLToPath(new URL('../packages', import.meta.url))

// The compiler writes a path of this repository when a type cannot be reached by
// its name from the file that uses it. An app cannot resolve that path.
describe('the types in the built packages', () => {
  it.each(readdirSync(packagesDirectory))(
    '%s imports only packages and its own files',
    (name) => {
      const dist = path.join(packagesDirectory, name, 'dist')
      const files = readdirSync(dist, { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.d.ts'))
        .map((file) => path.join(dist, file))
      expect(files).not.toEqual([])
      const wrong = files.flatMap((file) =>
        [
          ...readFileSync(file, 'utf8').matchAll(
            /\b(?:from |import\()["'](packages\/[^"']+)["']/g
          )
        ].map(([, target]) => `${path.basename(file)}: ${target}`)
      )
      expect(wrong).toEqual([])
    }
  )
})
