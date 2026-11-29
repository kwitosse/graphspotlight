import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'

function packageEntry(packagePath: string): string {
  return fileURLToPath(
    new URL(`../../packages/${packagePath}/dist/index.js`, import.meta.url)
  )
}

export default defineConfig({
  plugins: [bundleNotices()],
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
      '@graphora/renderer': packageEntry('renderer'),
      '@graphora/renderer-webgl': packageEntry('renderer-webgl'),
      '@graphora/layout-webgl': packageEntry('layout-webgl'),
      '@graphora/layer-density': packageEntry('layer-density')
    }
  }
})
