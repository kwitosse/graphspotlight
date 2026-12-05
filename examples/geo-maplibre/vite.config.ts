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
