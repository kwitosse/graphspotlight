import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const packages = [
  'core',
  'engine',
  'renderer',
  'layouts',
  'interactions',
  'react'
]
const libraries = ['react-flow', 'cytoscape', 'vis-network']

export default defineConfig({
  base: './',
  resolve: {
    dedupe: ['react', 'react-dom'],
    // Use the packages of this checkout. Run `pnpm build` in the root first.
    alias: [
      {
        find: /^@graphspotlight\/(\w+)\/internal$/,
        replacement: local('../../packages/') + '$1/dist/internal.js'
      },
      {
        find: /^@graphspotlight\/layouts\/(\w+)$/,
        replacement: local('../../packages/layouts/dist/') + '$1.js'
      },
      ...packages.map((name) => ({
        find: `@graphspotlight/${name}`,
        replacement: local(`../../packages/${name}/dist/index.js`)
      }))
    ]
  },
  build: {
    outDir: '../../dist/examples/migrations',
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(
        libraries.flatMap((library) =>
          ['before', 'after'].map((page) => [
            `${library}-${page}`,
            local(`./${library}/${page}.html`)
          ])
        )
      )
    }
  },
  server: { fs: { allow: ['../..'] } }
})
