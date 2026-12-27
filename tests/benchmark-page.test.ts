import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

import { pageFile, writePage } from '../benchmarks/sota/page.mjs'

it('shows the numbers of its raw data', async () => {
  const page = await readFile(pageFile, 'utf8')
  const source = /benchmarks\/sota\/results\/[\w.-]+\.json/.exec(page)![0]
  const data = JSON.parse(
    await readFile(new URL(`../${source}`, import.meta.url), 'utf8')
  )
  expect(
    page,
    `Run node benchmarks/sota/page.mjs ${source} instead of editing the page.`
  ).toBe(await writePage(data, source))
})
