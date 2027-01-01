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

export default defineConfig({
  plugins: [
    bundleNotices(),
    productAppearance('explorer'),
    pruneUnreferencedLayoutWorkers(
      fileURLToPath(new URL('./basic', import.meta.url))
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
      '@graphspotlight/adapter-neo4j': packageEntry('adapter-neo4j'),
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
      '@graphspotlight/event-timeline': packageEntry('event-timeline'),
      '@graphspotlight/layer-minimap': packageEntry('layer-minimap'),
      '@graphspotlight/react': packageEntry('react'),
      '@graphspotlight/renderer': packageEntry('renderer')
    }
  }
})
