import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  },
  resolve: {
    alias: {
      '@graphora/adapter-maplibre/maplibre': new URL(
        './packages/adapter-maplibre/src/maplibre.ts',
        import.meta.url
      ).pathname,
      '@graphora/adapter-gexf': new URL(
        './packages/adapter-gexf/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/adapter-maplibre': new URL(
        './packages/adapter-maplibre/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/adapter-graphml': new URL(
        './packages/adapter-graphml/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/export-browser': new URL(
        './packages/export-browser/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/layout-elk': new URL(
        './packages/layout-elk/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/spatial/react': new URL(
        './packages/spatial/src/react.ts',
        import.meta.url
      ).pathname,
      '@graphora/spatial': new URL(
        './packages/spatial/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/editing': new URL(
        './packages/editing/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/layer-density': new URL(
        './packages/layer-density/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/layout-webgl': new URL(
        './packages/layout-webgl/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/renderer-webgl': new URL(
        './packages/renderer-webgl/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/layer-minimap': new URL(
        './packages/layer-minimap/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/adapter-csv': new URL(
        './packages/adapter-csv/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/core': new URL('./packages/core/src/index.ts', import.meta.url)
        .pathname,
      '@graphora/engine': new URL(
        './packages/engine/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/renderer': new URL(
        './packages/renderer/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/layouts/browser': new URL(
        './packages/layouts/src/browser.ts',
        import.meta.url
      ).pathname,
      '@graphora/layouts': new URL(
        './packages/layouts/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/interactions': new URL(
        './packages/interactions/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/react': new URL(
        './packages/react/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/vue': new URL('./packages/vue/src/index.ts', import.meta.url)
        .pathname,
      '@graphora/adapter-graphology': new URL(
        './packages/adapter-graphology/src/index.ts',
        import.meta.url
      ).pathname,
      '@graphora/analytics': new URL(
        './packages/analytics/src/index.ts',
        import.meta.url
      ).pathname
    }
  }
})
