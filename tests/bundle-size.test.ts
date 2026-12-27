import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it } from 'vitest'

import { LIMITS, measureBundleSizes } from '../scripts/bundle-size.mjs'

type Component = 'Graph' | 'SlimGraph'

let sizes: Awaited<ReturnType<typeof measureBundleSizes>>
beforeAll(async () => {
  sizes = await measureBundleSizes()
}, 60_000)

// See the start of scripts/bundle-size.mjs when one of these fails.
describe.each<Component>(['Graph', 'SlimGraph'])('download of %s', (name) => {
  it.each(['vite', 'esbuild'] as const)('stays small with %s', (bundler) => {
    expect(sizes[name][bundler].first).toBeLessThanOrEqual(
      LIMITS[name][bundler]
    )
  })

  it('is what the documentation says', async () => {
    const read = (file: string) =>
      readFile(new URL(`../${file}`, import.meta.url), 'utf8')
    const page = await read('docs/concepts/bundle-size.md')
    const row = /^\| First download .*?\| (\d+) KB +\| (\d+) KB/m.exec(page)!
    const stated = Number(row[name === 'Graph' ? 1 : 2])
    expect(Math.abs(stated - sizes[name].vite.first)).toBeLessThan(1.5)
    expect(
      await read('apps/storybook/src/showcase/SmallerDownload.tsx')
    ).toContain(`${stated} KB download`)
  })
})
