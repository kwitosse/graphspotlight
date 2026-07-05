import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  },
  resolve: {
    alias: {
      '@graph-library/core': new URL(
        './packages/core/src/index.ts',
        import.meta.url
      ).pathname,
      '@graph-library/renderer': new URL(
        './packages/renderer/src/index.ts',
        import.meta.url
      ).pathname,
      '@graph-library/layouts': new URL(
        './packages/layouts/src/index.ts',
        import.meta.url
      ).pathname,
      '@graph-library/interactions': new URL(
        './packages/interactions/src/index.ts',
        import.meta.url
      ).pathname,
      '@graph-library/react': new URL(
        './packages/react/src/index.ts',
        import.meta.url
      ).pathname
    }
  }
})
