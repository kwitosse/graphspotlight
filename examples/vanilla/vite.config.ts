import { productAppearance } from '../../scripts/product-appearance-head.mjs'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'

function packageEntry(packagePath: string): string {
  return fileURLToPath(
    new URL(`../../packages/${packagePath}/dist/index.js`, import.meta.url)
  )
}

export default defineConfig({
  plugins: [bundleNotices(), productAppearance('csv-import')],
  worker: { plugins: () => [bundleNotices({ worker: true })] },
  resolve: {
    alias: {
      '@graphora/adapter-gexf': packageEntry('adapter-gexf'),
      '@graphora/adapter-graphml': packageEntry('adapter-graphml'),
      '@graphora/layer-minimap': packageEntry('layer-minimap'),
      '@graphora/layout-elk': packageEntry('layout-elk'),
      '@graphora/adapter-csv': packageEntry('adapter-csv'),
      '@graphora/adapter-graphology': packageEntry('adapter-graphology'),
      '@graphora/analytics': packageEntry('analytics'),
      '@graphora/core': packageEntry('core'),
      '@graphora/engine': packageEntry('engine'),
      '@graphora/interactions': packageEntry('interactions'),
      '@graphora/layouts': packageEntry('layouts'),
      '@graphora/renderer': packageEntry('renderer')
    }
  }
})
