import { describe, expect, it } from 'vitest'
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, URL } from 'node:url'
import * as esbuild from 'esbuild'
import { build, type Rollup } from 'vite'
import {
  checkSideEffectManifests,
  inspectImportSideEffects
} from '../scripts/package-side-effects.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const entry = (folder: string) =>
  path.join(root, 'packages', folder, 'dist/index.js')

async function bundle(code: string) {
  const directory = await mkdtemp(path.join(tmpdir(), 'graphora-side-effects-'))
  try {
    await writeFile(
      path.join(directory, 'index.html'),
      '<script type="module" src="./main.js"></script>'
    )
    await writeFile(path.join(directory, 'main.js'), code)
    const result = (await build({
      configFile: false,
      root: directory,
      logLevel: 'silent',
      build: { write: false },
      resolve: {
        alias: [
          {
            find: '@graphspotlight/core/internal',
            replacement: path.join(root, 'packages/core/dist/internal.js')
          },
          {
            find: '@graphspotlight/layouts/browser',
            replacement: path.join(root, 'packages/layouts/dist/browser.js')
          },
          {
            find: '@graphspotlight/engine/internal',
            replacement: path.join(root, 'packages/engine/dist/internal.js')
          },
          {
            find: '@graphspotlight/interactions/internal',
            replacement: path.join(
              root,
              'packages/interactions/dist/internal.js'
            )
          },
          {
            find: '@graphspotlight/renderer/internal',
            replacement: path.join(root, 'packages/renderer/dist/internal.js')
          },
          {
            find: '@graphspotlight/renderer/pdf',
            replacement: path.join(root, 'packages/renderer/dist/pdf.js')
          },
          {
            find: '@graphspotlight/layouts/internal',
            replacement: path.join(root, 'packages/layouts/dist/internal.js')
          },
          {
            find: '@graphspotlight/layouts/runtime',
            replacement: path.join(root, 'packages/layouts/dist/runtime.js')
          },
          ...[
            'core',
            'engine',
            'renderer',
            'layouts',
            'interactions',
            'vue',
            'event-timeline',
            'layer-minimap'
          ].map((folder) => ({
            find: `@graphspotlight/${folder}`,
            replacement: entry(folder)
          }))
        ]
      }
    })) as Rollup.RollupOutput
    return result.output
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

describe('on-demand engine modules', () => {
  it('keeps the force layout and the obstacle router out of the first chunk', async () => {
    const output = await bundle(
      "import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'\n" +
        'globalThis.start = () => startInitialLayout(createGraphEngine())'
    )
    const chunks = output.filter((item) => item.type === 'chunk')
    const holding = (file: string) =>
      chunks.filter((chunk) =>
        chunk.moduleIds.some((id) => id.endsWith(`/layouts/dist/${file}`))
      )
    const entry = chunks.find((chunk) => chunk.isEntry)!
    const initial = new Set([entry.fileName, ...entry.imports])
    for (const file of ['force.js', 'obstacle-router.js']) {
      expect(holding(file)).toHaveLength(1)
      expect(initial.has(holding(file)[0]!.fileName)).toBe(false)
    }
  }, 30_000)

  it('keeps them out of the first chunk of esbuild and the Angular CLI', async () => {
    const { metafile } = await esbuild.build({
      stdin: {
        contents:
          "import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'\n" +
          "import { Graph } from '@graphspotlight/react'\n" +
          'globalThis.app = [Graph, () => startInitialLayout(createGraphEngine())]',
        resolveDir: path.join(root, 'packages/react'),
        sourcefile: 'main.js'
      },
      bundle: true,
      splitting: true,
      format: 'esm',
      outdir: 'out',
      write: false,
      metafile: true,
      // Resolve the built packages, not the source paths of this workspace.
      tsconfigRaw: {},
      external: ['react']
    })
    const { outputs } = metafile
    const initial = new Set<string>()
    const visit = (file: string) => {
      if (initial.has(file) || !outputs[file]) return
      initial.add(file)
      for (const { path: next, kind } of outputs[file].imports)
        if (kind !== 'dynamic-import') visit(next)
    }
    visit(
      Object.keys(outputs).find((file) =>
        outputs[file]!.entryPoint?.endsWith('main.js')
      )!
    )
    expect(initial.size).toBeGreaterThan(0)
    for (const name of ['force.js', 'obstacle-router.js']) {
      const holding = Object.keys(outputs).filter((file) =>
        Object.keys(outputs[file]!.inputs).some((id) =>
          id.endsWith(`layouts/dist/${name}`)
        )
      )
      expect(holding).toHaveLength(1)
      expect(initial.has(holding[0]!)).toBe(false)
    }
  }, 30_000)
})

describe('React entry points', () => {
  it.each(['react/dist/index.js', 'spatial/dist/react.js'])(
    'lets a server component import %s',
    async (file) => {
      const code = await readFile(path.join(root, 'packages', file), 'utf8')
      // Only comments may stand before the directive.
      expect(code).toMatch(
        /^(?:\/\/.*\n|\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*'use client';?\n/
      )
    }
  )
})

describe('slim renderer', () => {
  it('leaves export, animation and crossing code out of the bundle', async () => {
    const optional = [
      'full-canvas-renderer.js',
      'svg-export.js',
      'image-export.js',
      'edge-flow.js',
      'style-transitions.js',
      'presentation-environment.js'
    ]
    const used = async (name: string) => {
      const output = await bundle(
        `import { ${name} } from '@graphspotlight/renderer'\n` +
          `globalThis.renderer = new ${name}()`
      )
      const code = output
        .filter((item) => item.type === 'chunk')
        .flatMap((chunk) => Object.entries(chunk.modules))
        .filter(([, module]) => module.renderedLength > 0)
        .map(([id]) => path.basename(id))
      return optional.filter((file) => code.includes(file))
    }
    expect(await used('CanvasGraphRenderer')).toEqual(optional)
    expect(await used('SlimCanvasGraphRenderer')).toEqual([])
  }, 30_000)
})

describe('PDF export', () => {
  it('is only in the bundle of an app that imports it', async () => {
    const parts = async (code: string) =>
      (await bundle(code))
        .filter((item) => item.type === 'chunk')
        .flatMap((chunk) => Object.keys(chunk.modules))
        .filter((id) => /\/renderer\/dist\/pdf/.test(id))
    expect(
      await parts(
        "import * as renderer from '@graphspotlight/renderer'\nglobalThis.all = renderer"
      )
    ).toEqual([])
    expect(
      await parts(
        "import { exportGraphPdf } from '@graphspotlight/renderer/pdf'\nglobalThis.pdf = exportGraphPdf"
      )
    ).not.toEqual([])
  }, 30_000)
})

describe('building blocks', () => {
  it('leaves optional packages out of a Vue app that does not use them', async () => {
    const has = async (name: string, folder: string) => {
      const output = await bundle(
        `import { ${name} } from '@graphspotlight/vue'\nglobalThis.part = ${name}`
      )
      return output
        .filter((item) => item.type === 'chunk')
        .flatMap((chunk) => Object.entries(chunk.modules))
        .some(
          ([id, { renderedLength }]) =>
            id.includes(`/${folder}/`) && renderedLength > 0
        )
    }
    expect(await has('Graph', 'layer-minimap')).toBe(false)
    expect(await has('GraphMinimap', 'layer-minimap')).toBe(true)
    expect(await has('Graph', 'event-timeline')).toBe(false)
    expect(await has('GraphEventTimeline', 'event-timeline')).toBe(true)
  }, 30_000)
})

describe('package import-side-effect contract', () => {
  it('declares exactly the evidenced manifest values and worker entries', async () => {
    expect(await checkSideEffectManifests(root)).toEqual([])
  })

  it('evaluates every declared-pure emitted module without observable effects', async () => {
    const { modules, findings } = await inspectImportSideEffects(root)
    expect(findings).toEqual([])
    expect(modules).toBeGreaterThan(100)
  }, 60_000)

  it('reports global writes, prototype patches, listeners, timers and logs', async () => {
    const fixture = await mkdtemp(path.join(tmpdir(), 'graphora-probe-'))
    try {
      const dist = path.join(fixture, 'packages/core/dist')
      await mkdir(dist, { recursive: true })
      const modules = {
        'a.js': 'globalThis.leak = 1',
        'b.js': 'Array.prototype.leak = function () {}',
        'c.js': "addEventListener('message', () => {})",
        'd.js': 'setTimeout(() => {}, 0)',
        'e.js': "console.log('hello')",
        'f.js': 'export const pure = Object.freeze({ ok: true })'
      }
      for (const [file, code] of Object.entries(modules))
        await writeFile(path.join(dist, file), code)
      const { modules: count, findings } =
        await inspectImportSideEffects(fixture)
      expect(count).toBe(6)
      expect(findings).toEqual([
        { file: 'packages/core/dist/a.js', effect: 'added globalThis.leak' },
        {
          file: 'packages/core/dist/b.js',
          effect: 'added Array.prototype.leak'
        },
        { file: 'packages/core/dist/c.js', effect: 'called addEventListener' },
        { file: 'packages/core/dist/d.js', effect: 'called setTimeout' },
        { file: 'packages/core/dist/e.js', effect: 'called console.log' }
      ])
    } finally {
      await rm(fixture, { recursive: true, force: true })
    }
  })

  it('drops unused hierarchical layout code and keeps used worker entries', async () => {
    const circular = await bundle(
      "import { createCircularLayout } from '@graphspotlight/layouts'; globalThis.layout = createCircularLayout()"
    )
    const chunks = circular.filter(
      (item): item is Rollup.OutputChunk => item.type === 'chunk'
    )
    const modules = chunks.flatMap((chunk) =>
      Object.entries(chunk.modules)
        .filter(([, info]) => info.renderedLength > 0)
        .map(([id]) => id)
    )
    expect(modules.some((id) => id.endsWith('/circular.js'))).toBe(true)
    expect(modules.some((id) => /dagre|hierarchical\.js$/.test(id))).toBe(false)
    // #389: a root import without worker layouts must not emit worker files.
    expect(
      circular
        .filter((item) => /-worker-.*\.js$/.test(item.fileName))
        .map((item) => item.fileName)
    ).toEqual([])

    const worker = await bundle(
      "import { createBrowserWorkerForceSimulation } from '@graphspotlight/layouts/browser'; globalThis.create = createBrowserWorkerForceSimulation"
    )
    const workerAssets = worker.filter(
      (item) =>
        item.type === 'asset' && /simulation-worker-.*\.js$/.test(item.fileName)
    ) as Rollup.OutputAsset[]
    expect(workerAssets).toHaveLength(1)
    // The worker entry still installs its message handler under the contract.
    expect(String(workerAssets[0]!.source)).toContain(
      'addEventListener("message"'
    )
  }, 60_000)

  it('keeps every published worker entry referenced from source', async () => {
    const sources = await readdir(path.join(root, 'packages/layouts/src'))
    const referenced = new Set<string>()
    for (const file of sources.filter((name) => name.endsWith('.ts'))) {
      const text = await readFile(
        path.join(root, 'packages/layouts/src', file),
        'utf8'
      )
      for (const match of text.matchAll(/new URL\('\.\/([\w-]+\.js)'/g))
        referenced.add(`./dist/${match[1]}`)
    }
    const manifest = JSON.parse(
      await readFile(path.join(root, 'packages/layouts/package.json'), 'utf8')
    )
    expect([...referenced].sort()).toEqual([...manifest.sideEffects].sort())
  })
})
