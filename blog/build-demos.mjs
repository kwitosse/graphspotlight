// Builds every blog/demos/<name>/index.html in one Vite run, so demos share
// their chunks and one set of third-party notices.
import { existsSync, readdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'
import { bundleNotices } from '../scripts/bundle-notices.mjs'
import { productAppearance } from '../scripts/product-appearance-head.mjs'
import { pruneUnreferencedLayoutWorkers } from '../scripts/prune-basic-layout-workers.mjs'

const root = fileURLToPath(new URL('./demos', import.meta.url))
const outDir = fileURLToPath(new URL('../dist/blog/demos', import.meta.url))
const packages = fileURLToPath(new URL('../packages', import.meta.url))

const input = existsSync(root)
  ? readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => path.join(root, name, 'index.html'))
      .filter((file) => existsSync(file))
  : []

await rm(outDir, { recursive: true, force: true })
if (input.length)
  await build({
    root,
    configFile: false,
    base: './',
    build: { outDir, emptyOutDir: true, rollupOptions: { input } },
    plugins: [
      bundleNotices(),
      productAppearance('blog'),
      pruneUnreferencedLayoutWorkers(root),
      {
        name: 'graphspotlight-blog-demo-robots',
        transformIndexHtml: () => [
          { tag: 'meta', attrs: { name: 'robots', content: 'noindex' } }
        ]
      }
    ],
    worker: { plugins: () => [bundleNotices({ worker: true })] },
    resolve: {
      alias: [
        {
          find: /^@graphspotlight\/([a-z0-9-]+)$/,
          replacement: packages + '/$1/dist/index.js'
        },
        {
          find: /^@graphspotlight\/([a-z0-9-]+)\/([a-z0-9-]+)$/,
          replacement: packages + '/$1/dist/$2.js'
        }
      ]
    }
  })
process.stdout.write(`Built ${input.length} blog demos\n`)
