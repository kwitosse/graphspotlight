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
      '@graphspotlight/engine/internal': packageEntry('engine').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/interactions/internal': packageEntry(
        'interactions'
      ).replace(/index\.js$/, 'internal.js'),
      '@graphspotlight/renderer/internal': packageEntry('renderer').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/renderer/pdf': packageEntry('renderer').replace(
        /index\.js$/,
        'pdf.js'
      ),
      '@graphspotlight/adapter-gexf': packageEntry('adapter-gexf'),
      '@graphspotlight/adapter-graphml': packageEntry('adapter-graphml'),
      '@graphspotlight/event-timeline': packageEntry('event-timeline'),
      '@graphspotlight/layer-minimap': packageEntry('layer-minimap'),
      '@graphspotlight/layout-elk': packageEntry('layout-elk'),
      '@graphspotlight/editing': packageEntry('editing'),
      '@graphspotlight/adapter-csv': packageEntry('adapter-csv'),
      '@graphspotlight/adapter-graphology': packageEntry('adapter-graphology'),
      '@graphspotlight/analytics/internal': packageEntry('analytics').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/core/internal': packageEntry('core').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/analytics': packageEntry('analytics'),
      '@graphspotlight/core': packageEntry('core'),
      '@graphspotlight/engine': packageEntry('engine'),
      '@graphspotlight/interactions': packageEntry('interactions'),
      '@graphspotlight/layouts/browser': packageEntry('layouts').replace(
        /index\.js$/,
        'browser.js'
      ),
      '@graphspotlight/layouts/internal': packageEntry('layouts').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/layouts/runtime': packageEntry('layouts').replace(
        /index\.js$/,
        'runtime.js'
      ),
      '@graphspotlight/layouts': packageEntry('layouts'),
      '@graphspotlight/renderer': packageEntry('renderer'),
      '@graphspotlight/spatial': packageEntry('spatial')
    }
  }
})
