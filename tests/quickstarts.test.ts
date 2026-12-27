import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, it } from 'vitest'
// @ts-expect-error A script without types.
import * as journey from '../scripts/first-own-graph.mjs'

const { frameworks, ownGraph, readPage, replaceGraph } = journey as {
  frameworks: Record<string, { page: string }>
  ownGraph: { nodes: { label: string }[] }
  readPage(file: string): Promise<{
    create: string
    install: string
    files: { target: string; text: string }[]
  }>
  replaceGraph(text: string): string
}

it.each(Object.keys(frameworks))(
  'the %s quickstart shows its starter and keeps the data in one file',
  async (name) => {
    const { create, install, files } = await readPage(
      path.join('docs/getting-started', frameworks[name]!.page)
    )
    expect(create).toContain('my-graph')
    expect(install).toContain('@graphspotlight/')
    for (const { target, text } of files)
      expect(
        await readFile(path.join('examples/starters', name, target), 'utf8')
      ).toBe(text)
    // Every starter draws the same services, so that the pages match.
    const data = files.find(({ target }) => target.endsWith('/graph.ts'))!
    expect(data.text).toBe(
      await readFile('examples/starters/react/src/graph.ts', 'utf8')
    )
    const changed = replaceGraph(data.text)
    for (const { label } of ownGraph.nodes) expect(changed).toContain(label)
    expect(changed).not.toContain("label: 'Gateway'")
    expect(changed).toContain('export function describe')
  }
)

it('needs two packages with every framework component', async () => {
  for (const name of ['react', 'vue', 'svelte', 'angular']) {
    const page = path.join('docs/getting-started', frameworks[name]!.page)
    expect((await readPage(page)).install).toBe(
      `npm install @graphspotlight/${name} @graphspotlight/layouts`
    )
  }
})
