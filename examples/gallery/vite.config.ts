import { productAppearance } from '../../scripts/product-appearance-head.mjs'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import manifest from '../manifest.json'
import { populateGalleryCatalog } from './catalog-html'

function packageEntry(packagePath: string): string {
  return fileURLToPath(
    new URL(`../../packages/${packagePath}/dist/index.js`, import.meta.url)
  )
}

export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [
    bundleNotices(),
    productAppearance('gallery'),
    {
      name: 'graphora-gallery-catalog',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          populateGalleryCatalog(html, manifest.examples, (id) =>
            existsSync(new URL(`./previews/${id}.webp`, import.meta.url))
          )
      }
    }
  ],
  worker: { plugins: () => [bundleNotices({ worker: true })] },
  resolve: {
    alias: {
      '@graphora/core': packageEntry('core'),
      '@graphora/engine': packageEntry('engine'),
      '@graphora/interactions': packageEntry('interactions'),
      '@graphora/layouts': packageEntry('layouts'),
      '@graphora/renderer': packageEntry('renderer')
    }
  }
})
