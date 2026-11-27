import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { pruneUnreferencedLayoutWorkers } from '../scripts/prune-basic-layout-workers.mjs'

const basicRoot = path.resolve('examples/vanilla/basic')
const waterpipeRoot = path.resolve('examples/vanilla/waterpipe')
const force = 'assets/force-worker-B6XMVhPY.js'
const simulation = 'assets/simulation-worker-DASB0C2v.js'

function asset(fileName: string, source: string | Uint8Array) {
  return { type: 'asset', fileName, source }
}

function prune(
  root: string,
  outputs: (
    { type: string; fileName: string; code: string } | ReturnType<typeof asset>
  )[]
) {
  const plugin = pruneUnreferencedLayoutWorkers(basicRoot, waterpipeRoot)
  plugin.configResolved({ root })
  const bundle = Object.fromEntries(
    outputs.map((output) => [output.fileName, output])
  )
  plugin.generateBundle.handler({}, bundle)
  return Object.keys(bundle)
}

describe('Opt-in example layout-worker output', () => {
  it('removes only the unreferenced layout worker assets', () => {
    const notice = 'third-party/worker-6339bfb0f1503d71/THIRD_PARTY_NOTICES.txt'
    const other = 'assets/renderer-worker-d8af219c.js'
    expect(
      prune(basicRoot, [
        asset(force, ''),
        asset(simulation, ''),
        asset(notice, 'Notice'),
        asset(other, '')
      ])
    ).toEqual([notice, other])
  })

  it('keeps worker filenames used by final chunks or emitted assets', () => {
    const chunk = {
      type: 'chunk',
      fileName: 'assets/lazy.js',
      code: `new Worker(new URL('./${path.posix.basename(force)}', import.meta.url))`
    }
    const document = asset(
      'index.html',
      new TextEncoder().encode(`<link href="./${simulation}">`)
    )
    expect(
      prune(basicRoot, [
        asset(force, ''),
        asset(simulation, ''),
        chunk,
        document
      ])
    ).toEqual([force, simulation, chunk.fileName, document.fileName])
  })

  it('applies independently to a second opted-in root', () => {
    expect(prune(waterpipeRoot, [asset(force, '')])).toEqual([])
  })

  it('does not prune a non-opted-in root using the same Vite configuration', () => {
    expect(
      prune(path.resolve('examples/vanilla/force-layout'), [asset(force, '')])
    ).toEqual([force])
  })
})
