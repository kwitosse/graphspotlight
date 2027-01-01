// Runs on the pages that `pnpm docs:api` has just written. They are not in Git.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { Window } from 'happy-dom'

const require = createRequire(import.meta.url)
const typedoc = require.resolve('typedoc/package.json')
const lunr = createRequire(typedoc).resolve('lunr/package.json')
const reference = 'docs/api/reference'

test('ships the licenses of the generator and its search', async () => {
  const html = await readFile(path.join(reference, 'index.html'), 'utf8')
  for (const [file, label] of [
    [typedoc, 'TypeDoc'],
    [lunr, 'Lunr']
  ]) {
    const { name, version, license } = require(file)
    const notice = `third-party/${name}-${version}-LICENSE.txt`
    const link = `<a href="${notice}">${label} ${version} (${license})</a>`
    assert.ok(html.includes(link), link)
    assert.deepEqual(
      await readFile(path.join(reference, notice)),
      await readFile(path.join(path.dirname(file), 'LICENSE'))
    )
  }
})

test('has a page for every API link of an example', async () => {
  const { examples } = JSON.parse(
    await readFile('examples/manifest.json', 'utf8')
  )
  const links = examples.flatMap(({ apiLinks = [] }) => apiLinks)
  assert.ok(links.length > 0)
  for (const { path: page } of links)
    assert.ok(existsSync(page.slice(1)), 'Missing API page ' + page)
})

for (const folder of ['angular', 'svelte'])
  test(`keeps the code of the ${folder} README as it is`, async () => {
    const readme = await readFile(`packages/${folder}/README.md`, 'utf8')
    const blocks = [...readme.matchAll(/^```\w+\r?\n([\s\S]*?)^```\r?$/gm)].map(
      (match) => match[1].replaceAll('\r\n', '\n').trimEnd()
    )
    assert.equal(blocks.length, 3)
    const window = new Window()
    try {
      const template = window.document.createElement('template')
      template.innerHTML = await readFile(
        `${reference}/modules/_graphspotlight_${folder}.html`,
        'utf8'
      )
      for (const lineBreak of template.content.querySelectorAll('pre code br'))
        lineBreak.replaceWith('\n')
      const code = [...template.content.querySelectorAll('pre code')]
      assert.deepEqual(
        code.map((item) => item.textContent.trimEnd()),
        blocks
      )
    } finally {
      await window.happyDOM.close()
    }
  })
