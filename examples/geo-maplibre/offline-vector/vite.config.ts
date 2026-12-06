import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import geoConfig from '../vite.config'

export default defineConfig({
  ...geoConfig,
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: {
    outDir: fileURLToPath(
      new URL(
        '../../../dist/examples/geo-maplibre-offline-vector',
        import.meta.url
      )
    ),
    emptyOutDir: true
  },
  server: {
    fs: { allow: [fileURLToPath(new URL('../../..', import.meta.url))] }
  }
})
