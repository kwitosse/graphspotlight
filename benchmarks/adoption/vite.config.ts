import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'

function packageEntry(name: string): string {
  return fileURLToPath(
    new URL(`../../packages/${name}/dist/index.js`, import.meta.url)
  )
}

export default defineConfig({
  base: './',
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
      '@graphspotlight/layouts/browser': packageEntry('layouts').replace(
        /index\.js$/,
        'browser.js'
      ),
      '@graphspotlight/analytics/internal': packageEntry('analytics').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/core/internal': packageEntry('core').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/layouts/internal': packageEntry('layouts').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/layouts/runtime': packageEntry('layouts').replace(
        /index\.js$/,
        'runtime.js'
      ),
      ...Object.fromEntries(
        [
          'core',
          'engine',
          'interactions',
          'layouts',
          'renderer-webgl',
          'renderer'
        ].map((name) => [`@graphspotlight/${name}`, packageEntry(name)])
      )
    }
  },
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        graphora: fileURLToPath(new URL('./graphora.html', import.meta.url)),
        sigma: fileURLToPath(new URL('./sigma.html', import.meta.url)),
        cytoscape: fileURLToPath(new URL('./cytoscape.html', import.meta.url)),
        control: fileURLToPath(new URL('./control.html', import.meta.url)),
        soak: fileURLToPath(new URL('./soak.html', import.meta.url))
      }
    }
  }
})
