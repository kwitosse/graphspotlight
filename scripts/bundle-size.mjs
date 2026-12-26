// Measures what an app downloads before a graph can start: one component in an
// otherwise empty app, minified and gzipped, without React. Build the packages
// first.
//
//   pnpm bundle:size
//
// The limits leave little room on purpose. When a change needs more, first see
// if the new code can load on demand, as in packages/renderer/src/large-graphs.ts.
// Otherwise raise the limit and the sizes in docs/concepts/bundle-size.md
// together, so that a reviewer sees what the feature costs.
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { gzipSync } from 'node:zlib'

import * as esbuild from 'esbuild'
import { build } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const REACT = ['react', 'react-dom', 'react/jsx-runtime']

/** Largest first download in KB (1,000 bytes). */
export const LIMITS = {
  Graph: { vite: 185.5, esbuild: 189.5 },
  SlimGraph: { vite: 173.5, esbuild: 177.5 }
}

const gzipKB = (contents) => gzipSync(contents, { level: 9 }).length / 1000
const codeFor = (component) =>
  `export { ${component} } from '@graphspotlight/react'`

/** The built file behind a package import of this workspace. */
function packageFile(specifier) {
  const [, folder, subpath] =
    /^@graphspotlight\/([^/]+)(?:\/(.+))?$/.exec(specifier) ?? []
  if (!folder) return null
  const directory = path.join(root, 'packages', folder)
  const { exports } = JSON.parse(
    readFileSync(path.join(directory, 'package.json'), 'utf8')
  )
  const entry = exports[subpath ? `./${subpath}` : '.']
  return path.join(directory, entry.import ?? entry.default)
}

/** @param {'Graph' | 'SlimGraph'} component */
async function measureVite(component) {
  const id = '\0bundle-size'
  const { output } = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    plugins: [
      {
        name: 'workspace-packages',
        enforce: 'pre',
        resolveId: (source) =>
          source === 'bundle-size' ? id : packageFile(source),
        load: (source) => (source === id ? codeFor(component) : null)
      }
    ],
    build: {
      write: false,
      target: 'es2022',
      rollupOptions: {
        input: 'bundle-size',
        preserveEntrySignatures: 'strict',
        external: REACT,
        // It mentions the "use client" directive, which is meant for frameworks.
        onwarn: () => {}
      }
    }
  })
  const chunks = new Map(
    output
      .filter(({ type }) => type === 'chunk')
      .map((chunk) => [chunk.fileName, chunk])
  )
  const first = new Set(
    [...chunks.values()]
      .filter(({ isEntry }) => isEntry)
      .map(({ fileName }) => fileName)
  )
  for (const file of first)
    for (const name of chunks.get(file).imports)
      if (chunks.has(name)) first.add(name)
  return sum(chunks, first, ({ code }) => code)
}

/** @param {'Graph' | 'SlimGraph'} component */
async function measureEsbuild(component) {
  const { outputFiles, metafile } = await esbuild.build({
    stdin: { contents: codeFor(component), resolveDir: root },
    bundle: true,
    splitting: true,
    metafile: true,
    minify: true,
    write: false,
    outdir: path.join(root, 'out'),
    absWorkingDir: root,
    format: 'esm',
    target: 'es2022',
    legalComments: 'none',
    // The source paths of this workspace must not replace the built packages.
    tsconfigRaw: {},
    external: REACT,
    plugins: [
      {
        name: 'workspace-packages',
        setup: ({ onResolve }) =>
          onResolve({ filter: /^@graphspotlight\// }, ({ path: source }) => ({
            path: packageFile(source),
            sideEffects: false
          }))
      }
    ]
  })
  const files = new Map(
    outputFiles.map((file) => [path.relative(root, file.path), file])
  )
  const first = new Set(
    [...files.keys()].filter(
      (file) => metafile.outputs[file].entryPoint === '<stdin>'
    )
  )
  for (const file of first)
    for (const { path: name, kind } of metafile.outputs[file].imports)
      if (kind === 'import-statement' && files.has(name)) first.add(name)
  return sum(files, first, ({ contents }) => contents)
}

function sum(files, first, read) {
  let [start, later] = [0, 0]
  for (const [name, file] of files)
    if (first.has(name)) start += gzipKB(read(file))
    else later += gzipKB(read(file))
  return { first: start, later }
}

export async function measureBundleSizes() {
  const sizes = {}
  for (const component of Object.keys(LIMITS))
    sizes[component] = {
      vite: await measureVite(component),
      esbuild: await measureEsbuild(component)
    }
  return sizes
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const sizes = await measureBundleSizes()
  let failed = false
  for (const [component, bundlers] of Object.entries(sizes))
    for (const [bundler, { first, later }] of Object.entries(bundlers)) {
      const limit = LIMITS[component][bundler]
      failed ||= first > limit
      process.stdout.write(
        `${first > limit ? 'TOO BIG' : 'ok'}  ${component} with ${bundler}: ` +
          `${first.toFixed(1)} KB first (limit ${limit}), ` +
          `${later.toFixed(1)} KB later\n`
      )
    }
  if (failed) process.exitCode = 1
}
