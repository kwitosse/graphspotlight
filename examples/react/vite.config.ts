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
      '@graphora/analytics': packageEntry('analytics'),
      '@graphora/core': packageEntry('core'),
      '@graphora/engine': packageEntry('engine'),
      '@graphora/interactions': packageEntry('interactions'),
      '@graphora/layouts/browser': packageEntry('layouts').replace(
        /index\.js$/,
        'browser.js'
      ),
      '@graphora/layouts': packageEntry('layouts'),
      '@graphora/react': packageEntry('react'),
      '@graphora/renderer': packageEntry('renderer')
    }
  }
})
