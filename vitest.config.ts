import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [svelte()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  },
  resolve: {
    alias: {
      '@graphspotlight/engine/internal': new URL(
        './packages/engine/src/internal.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/engine/server': new URL(
        './packages/engine/src/server.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/interactions/internal': new URL(
        './packages/interactions/src/internal.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/analytics/internal': new URL(
        './packages/analytics/src/internal.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/core/internal': new URL(
        './packages/core/src/internal.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/renderer/internal': new URL(
        './packages/renderer/src/internal.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/renderer/pdf/internal': new URL(
        './packages/renderer/src/pdf-internal.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/renderer/pdf': new URL(
        './packages/renderer/src/pdf.ts',
        import.meta.url
      ).pathname,
      // Without the browser condition this is the empty server version, and
      // the client build of Svelte then cannot walk the page.
      'svelte/internal/init-operations': new URL(
        './node_modules/svelte/src/internal/init-operations.js',
        import.meta.url
      ).pathname,
      '@graphspotlight/svelte': new URL(
        './packages/svelte/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/angular': new URL(
        './packages/angular/dist/index.js',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-maplibre/map': new URL(
        './packages/adapter-maplibre/src/map.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-maplibre/leaflet': new URL(
        './packages/adapter-maplibre/src/leaflet.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-maplibre/maplibre': new URL(
        './packages/adapter-maplibre/src/maplibre.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-diagram': new URL(
        './packages/adapter-diagram/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-gexf': new URL(
        './packages/adapter-gexf/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-maplibre': new URL(
        './packages/adapter-maplibre/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-graphml': new URL(
        './packages/adapter-graphml/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/export-browser': new URL(
        './packages/export-browser/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layout-elk': new URL(
        './packages/layout-elk/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/spatial/react': new URL(
        './packages/spatial/src/react.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/spatial': new URL(
        './packages/spatial/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/editing': new URL(
        './packages/editing/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layer-density': new URL(
        './packages/layer-density/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layout-webgl': new URL(
        './packages/layout-webgl/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/renderer-webgl': new URL(
        './packages/renderer-webgl/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/standalone': new URL(
        './packages/standalone/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/event-timeline': new URL(
        './packages/event-timeline/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layer-minimap': new URL(
        './packages/layer-minimap/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-csv': new URL(
        './packages/adapter-csv/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-neo4j': new URL(
        './packages/adapter-neo4j/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/core': new URL(
        './packages/core/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/engine': new URL(
        './packages/engine/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/renderer': new URL(
        './packages/renderer/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layouts/browser': new URL(
        './packages/layouts/src/browser.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layouts/internal': new URL(
        './packages/layouts/src/internal.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layouts/runtime': new URL(
        './packages/layouts/src/runtime.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/layouts': new URL(
        './packages/layouts/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/interactions': new URL(
        './packages/interactions/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/react': new URL(
        './packages/react/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/vue': new URL(
        './packages/vue/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/adapter-graphology': new URL(
        './packages/adapter-graphology/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphspotlight/analytics': new URL(
        './packages/analytics/src/index.ts',
        import.meta.url
      ).pathname
    }
  }
})
