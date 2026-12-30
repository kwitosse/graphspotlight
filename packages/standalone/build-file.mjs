// Writes dist/graphspotlight.js: all exports in one file, for a script tag.
//
// The layouts that run in a worker need a file for it. Here that is this same
// file: when a worker loads it, the name of the worker says which part to run.
import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { noticesForModules } from '../../scripts/bundle-notices.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const folder = fileURLToPath(new URL('./', import.meta.url))
const layouts = path.join(root, 'packages/layouts/dist')
const workers = {
  'graphora-force-layout': 'force-worker.js',
  'graphora-force-simulation': 'simulation-worker.js',
  'graphora-hierarchical-layout': 'hierarchical-worker.js',
  'graphora-incremental-layout': 'incremental-worker.js'
}
const found = new Set()

const result = await build({
  absWorkingDir: root,
  stdin: {
    resolveDir: folder,
    contents: `
export * from './dist/index.js'
const parts = {
${Object.entries(workers)
  .map(
    ([name, file]) =>
      `  '${name}': () => import(${JSON.stringify(path.join(layouts, file))})`
  )
  .join(',\n')}
}
if (typeof document === 'undefined' && typeof self === 'object')
  parts[self.name]?.()
`
  },
  outfile: path.join(folder, 'dist/graphspotlight.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  tsconfigRaw: { compilerOptions: { target: 'ES2022' } },
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
  plugins: [
    {
      name: 'worker-in-this-file',
      setup({ onLoad }) {
        onLoad({ filter: /layouts\/dist\/[\w-]+\.js$/ }, async (args) => {
          const code = await readFile(args.path, 'utf8')
          return {
            contents: code
              .replace(
                /new URL\('\.\/([\w-]+-worker\.js)', import\.meta\.url\)/g,
                (_match, file) => {
                  found.add(file)
                  return 'new URL(import.meta.url)'
                }
              )
              .replace('new URL(file, base)', 'new URL(base)')
          }
        })
      }
    }
  ]
})
const expected = Object.values(workers).sort().join()
if ([...found].sort().join() !== expected)
  throw new Error(
    `The layouts start the workers ${[...found].sort()}, but build-file.mjs knows ${expected}.`
  )

const [output] = Object.values(result.metafile.outputs)
const notices = await noticesForModules(
  Object.entries(output.inputs)
    .filter(([, { bytesInOutput }]) => bytesInOutput > 0)
    .map(([input]) => path.resolve(root, input))
)
const license = await readFile(path.join(folder, 'LICENSE'), 'utf8')
const texts = [
  `GraphSpotlight, https://graphspotlight.dev\n\n${license.trim()}`,
  ...notices.map(
    ({ name, version, texts }) =>
      `${name} ${version}\n\n${texts.map(({ bytes }) => bytes.toString().trim()).join('\n\n')}`
  )
]
const file = path.join(folder, 'dist/graphspotlight.js')
await writeFile(
  file,
  `/*!\n${texts.join('\n\n---\n\n').replaceAll('*/', '* /')}\n*/\n${await readFile(file, 'utf8')}`
)
