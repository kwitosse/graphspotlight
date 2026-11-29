import { productAppearance } from '../../scripts/product-appearance-head.mjs'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { pruneUnreferencedLayoutWorkers } from '../../scripts/prune-basic-layout-workers.mjs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'

function packageEntry(packagePath: string): string {
  return fileURLToPath(
    new URL(`../../packages/${packagePath}/dist/index.js`, import.meta.url)
  )
}

// Each named demo currently emits duplicate layout workers. The plugin still
// keeps any worker referenced by the complete final output of that demo.
const workerCheckedDemos = [
  'basic',
  'batch-mutations',
  'bounded-traversal',
  'documentation-references',
  'edge-bundling',
  'exploration',
  'gexf',
  'graphml',
  'image-export',
  'integration-inspector',
  'waterpipe'
]

export default defineConfig({
  plugins: [
    bundleNotices(),
    productAppearance('csv-import'),
    pruneUnreferencedLayoutWorkers(
      ...workerCheckedDemos.map((demo) =>
        fileURLToPath(new URL(`./${demo}`, import.meta.url))
      )
    )
  ],
  worker: { plugins: () => [bundleNotices({ worker: true })] },
  resolve: {
    alias: {
      '@graphora/adapter-gexf': packageEntry('adapter-gexf'),
      '@graphora/adapter-graphml': packageEntry('adapter-graphml'),
      '@graphora/layer-minimap': packageEntry('layer-minimap'),
      '@graphora/layout-elk': packageEntry('layout-elk'),
      '@graphora/editing': packageEntry('editing'),
      '@graphora/adapter-csv': packageEntry('adapter-csv'),
      '@graphora/adapter-graphology': packageEntry('adapter-graphology'),
      '@graphora/analytics': packageEntry('analytics'),
      '@graphora/core': packageEntry('core'),
      '@graphora/engine': packageEntry('engine'),
      '@graphora/interactions': packageEntry('interactions'),
      '@graphora/layouts/browser': packageEntry('layouts').replace(
        /index\.js$/,
        'browser.js'
      ),
      '@graphora/layouts': packageEntry('layouts'),
      '@graphora/renderer': packageEntry('renderer'),
      '@graphora/spatial': packageEntry('spatial')
    }
  }
})
