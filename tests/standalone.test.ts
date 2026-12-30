import { describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'

const at = (path: string) =>
  new URL(`../packages/${path}`, import.meta.url).href
const file = at('standalone/dist/graphspotlight.js')

/** In a plain Node process, because Vitest rewrites what it imports. */
async function run(code: string): Promise<unknown> {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--input-type=module',
    '--eval',
    code
  ])
  return JSON.parse(stdout)
}

describe('the file for pages without a build step', () => {
  it('has every export of its packages', async () => {
    const packages = [
      'analytics/dist/index.js',
      'core/dist/index.js',
      'engine/dist/index.js',
      'interactions/dist/index.js',
      'layouts/dist/index.js',
      'layouts/dist/browser.js',
      'renderer/dist/index.js'
    ].map(at)
    const missing = await run(`
      const names = new Set(Object.keys(await import(${JSON.stringify(file)})))
      const missing = []
      for (const url of ${JSON.stringify(packages)})
        for (const name of Object.keys(await import(url)))
          if (!names.has(name)) missing.push(url + ' ' + name)
      console.log(JSON.stringify({ missing, some: names.size > 400 }))
    `)
    expect(missing).toEqual({ missing: [], some: true })
  })

  it('needs no other file and names the licenses inside', async () => {
    const code = await readFile(new URL(file), 'utf8')
    expect(code).not.toMatch(/(?:^|[;}\n])import[\s{*"']/)
    expect(code).not.toMatch(/import\(["'`]/)
    expect(code).toContain('Copyright (c) 2026 Graphora contributors')
    expect(code).toContain('@dagrejs/dagre')
  })

  it.each([
    'graphora-force-layout',
    'graphora-force-simulation',
    'graphora-hierarchical-layout',
    'graphora-incremental-layout'
  ])('runs the part named %s inside a worker', async (name) => {
    const types = await run(`
      const types = []
      globalThis.self = {
        name: ${JSON.stringify(name)},
        addEventListener: (type) => types.push(type),
        postMessage() {}
      }
      await import(${JSON.stringify(file)})
      await new Promise((resolve) => setTimeout(resolve))
      console.log(JSON.stringify(types))
    `)
    expect(types).toContain('message')
  })
})
