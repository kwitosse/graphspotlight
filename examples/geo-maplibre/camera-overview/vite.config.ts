import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import { bundleNotices } from '../../../scripts/bundle-notices.mjs'
import geoConfig from '../vite.config'

export default defineConfig({
  base: './',
  plugins: [bundleNotices()],
  resolve: geoConfig.resolve,
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: {
    outDir: fileURLToPath(
      new URL(
        '../../../dist/examples/geo-maplibre-camera-overview',
        import.meta.url
      )
    ),
    emptyOutDir: true
  },
  server: {
    fs: { allow: [fileURLToPath(new URL('../../..', import.meta.url))] }
  }
})
