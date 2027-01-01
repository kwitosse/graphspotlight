import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { productAppearance } from '../../scripts/product-appearance-head.mjs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { recipeMapImage } from './recipes/vite.config'

export default defineConfig({
  plugins: [
    bundleNotices(),
    productAppearance('explorer'),
    recipeMapImage([
      'recipes/vanilla/map-source.png',
      'recipes/react/map-source.png'
    ])
  ],
  worker: { plugins: () => [bundleNotices({ worker: true })] },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@graphspotlight/adapter-maplibre/map': fileURLToPath(
        new URL('../../packages/adapter-maplibre/dist/map.js', import.meta.url)
      ),
      '@graphspotlight/adapter-maplibre/leaflet': fileURLToPath(
        new URL(
          '../../packages/adapter-maplibre/dist/leaflet.js',
          import.meta.url
        )
      ),
      '@graphspotlight/adapter-maplibre/maplibre': fileURLToPath(
        new URL(
          '../../packages/adapter-maplibre/dist/maplibre.js',
          import.meta.url
        )
      ),
      '@graphspotlight/adapter-maplibre': fileURLToPath(
        new URL(
          '../../packages/adapter-maplibre/dist/index.js',
          import.meta.url
        )
      ),
      '@graphspotlight/engine/internal': fileURLToPath(
        new URL('../../packages/engine/dist/internal.js', import.meta.url)
      ),
      '@graphspotlight/interactions/internal': fileURLToPath(
        new URL('../../packages/interactions/dist/internal.js', import.meta.url)
      ),
      '@graphspotlight/renderer/internal': fileURLToPath(
        new URL('../../packages/renderer/dist/internal.js', import.meta.url)
      ),
      '@graphspotlight/renderer/pdf': fileURLToPath(
        new URL('../../packages/renderer/dist/pdf.js', import.meta.url)
      ),
      '@graphspotlight/analytics/internal': fileURLToPath(
        new URL('../../packages/analytics/dist/internal.js', import.meta.url)
      ),
      '@graphspotlight/core/internal': fileURLToPath(
        new URL('../../packages/core/dist/internal.js', import.meta.url)
      ),
      '@graphspotlight/layouts/internal': fileURLToPath(
        new URL('../../packages/layouts/dist/internal.js', import.meta.url)
      ),
      '@graphspotlight/layouts/runtime': fileURLToPath(
        new URL('../../packages/layouts/dist/runtime.js', import.meta.url)
      ),
      ...Object.fromEntries(
        [
          'core',
          'engine',
          'renderer',
          'layouts',
          'interactions',
          'react',
          'adapter-csv'
        ].map((name) => [
          `@graphspotlight/${name}`,
          fileURLToPath(
            new URL(`../../packages/${name}/dist/index.js`, import.meta.url)
          )
        ])
      )
    }
  },
  base: './',
  build: {
    outDir: '../../dist/examples/geo-maplibre',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Static previews allow browser JavaScript assets under .js.
        // MapLibre still starts this file as a module worker.
        assetFileNames: ({ name, names }) =>
          (names ?? [name]).includes('maplibre-gl-worker.mjs')
            ? 'assets/maplibre-gl-worker-[hash].js'
            : 'assets/[name]-[hash][extname]'
      },
      input: {
        recipeVanilla: fileURLToPath(
          new URL('./recipes/vanilla/index.html', import.meta.url)
        ),
        recipeReact: fileURLToPath(
          new URL('./recipes/react/index.html', import.meta.url)
        ),
        vanilla: fileURLToPath(
          new URL('./vanilla/index.html', import.meta.url)
        ),
        react: fileURLToPath(new URL('./react/index.html', import.meta.url))
      }
    }
  },
  server: { fs: { allow: ['../..'] } }
})
