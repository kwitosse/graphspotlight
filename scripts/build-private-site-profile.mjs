import { Buffer } from 'node:buffer'
import console from 'node:console'
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'
import {
  addProfilePolicy,
  assertBundleInputs,
  demo,
  inspectProfile,
  readProfile,
  verifyDemoHtml
} from './private-site-profile.mjs'

if (
  process.argv.length !== 2 ||
  (process.env.NODE_ENV && process.env.NODE_ENV !== 'production') ||
  Object.keys(process.env).some((key) => key.startsWith('VITE_'))
)
  throw new Error(
    'Use this profile without arguments, VITE_* overrides or a nonproduction NODE_ENV.'
  )

const root = fileURLToPath(new URL('../', import.meta.url))
const source = await readFile(path.join(root, demo, 'index.html'), 'utf8')
const license = await readFile(path.join(root, 'LICENSE'))
verifyDemoHtml(source)

const result = await build({
  root: path.join(root, demo),
  configFile: false,
  envDir: false,
  envFile: false,
  publicDir: false,
  mode: 'production',
  base: './',
  resolve: {
    alias: {
      '@graphspotlight/engine/internal': path.join(
        root,
        'packages/engine/dist/internal.js'
      ),
      '@graphspotlight/interactions/internal': path.join(
        root,
        'packages/interactions/dist/internal.js'
      ),
      '@graphspotlight/renderer/internal': path.join(
        root,
        'packages/renderer/dist/internal.js'
      ),
      '@graphspotlight/analytics/internal': path.join(
        root,
        'packages/analytics/dist/internal.js'
      ),
      '@graphspotlight/core/internal': path.join(
        root,
        'packages/core/dist/internal.js'
      ),
      '@graphspotlight/layouts/internal': path.join(
        root,
        'packages/layouts/dist/internal.js'
      ),
      '@graphspotlight/layouts/runtime': path.join(
        root,
        'packages/layouts/dist/runtime.js'
      ),
      ...Object.fromEntries(
        ['core', 'engine', 'interactions', 'layouts', 'renderer'].map(
          (name) => [
            `@graphspotlight/${name}`,
            path.join(root, 'packages', name, 'dist/index.js')
          ]
        )
      )
    }
  },
  plugins: [
    { name: 'private-site-profile-csp', transformIndexHtml: addProfilePolicy },
    assertBundleInputs(path.resolve(root))
  ],
  build: {
    assetsInlineLimit: 0,
    modulePreload: false,
    sourcemap: false,
    minify: 'esbuild',
    write: false
  }
})
if (Array.isArray(result) || !('output' in result))
  throw new Error('Expected exactly one site build.')
const files = new Map([['LICENSE.txt', license]])
for (const entry of result.output) {
  if (files.has(entry.fileName)) throw new Error('Duplicate private site file.')
  files.set(
    entry.fileName,
    Buffer.from(entry.type === 'asset' ? entry.source : entry.code)
  )
}
inspectProfile(files, { source, license })

const dist = path.join(root, 'dist')
await mkdir(dist, { recursive: true })
if (!(await lstat(dist)).isDirectory())
  throw new Error('Expected a regular local dist directory.')
const run = await mkdtemp(path.join(dist, 'private-site-profile-'))
try {
  const site = path.join(run, 'site')
  await mkdir(path.join(site, 'assets'), { recursive: true })
  for (const [name, bytes] of files)
    await writeFile(path.join(site, name), bytes, { flag: 'wx' })
  const inventory = inspectProfile(await readProfile(site), { source, license })
  await writeFile(
    path.join(run, 'inventory.json'),
    JSON.stringify(inventory, null, 2) + '\n',
    {
      flag: 'wx'
    }
  )
  console.log(`Private site profile: ${path.relative(root, run)}`)
} catch (error) {
  await rm(run, { recursive: true, force: true })
  throw error
}
