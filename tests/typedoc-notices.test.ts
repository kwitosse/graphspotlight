import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const typedoc = require.resolve('typedoc/package.json')
const lunr = createRequire(typedoc).resolve('lunr/package.json')
const publicNotices = 'docs/public/third-party'

it('ships the installed licenses alongside the website', async () => {
  const summary = (
    await readFile(path.join(publicNotices, 'README.txt'), 'utf8')
  ).replace(/\s+/g, ' ')

  for (const [file, label] of [
    [typedoc, 'TypeDoc'],
    [lunr, 'Lunr']
  ]) {
    const { name, version, license } = JSON.parse(await readFile(file, 'utf8'))
    const description = `${label} ${version} (${license})`
    const filename = `${name}-${version}-LICENSE.txt`
    const upstream = await readFile(path.join(path.dirname(file), 'LICENSE'))
    expect(summary).toContain(description)
    expect(summary).toContain(filename)
    expect(await readFile(path.join(publicNotices, filename))).toEqual(upstream)
  }
})
