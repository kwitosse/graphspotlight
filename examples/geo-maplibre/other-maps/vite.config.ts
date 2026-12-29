import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import geoConfig from '../vite.config'

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  base: './',
  resolve: geoConfig.resolve,
  root: file('.'),
  build: {
    outDir: file('../../../dist/examples/geo-maplibre-other-maps'),
    emptyOutDir: true,
    rollupOptions: {
      input: ['leaflet', 'mapbox', 'deckgl'].map((name) =>
        file(`${name}/index.html`)
      )
    }
  },
  server: { fs: { allow: [file('../../..')] } }
})
